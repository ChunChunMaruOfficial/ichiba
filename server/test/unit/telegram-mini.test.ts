import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { miniAppIdentity } from '../../src/auth/mini-app.js';
import { AdminLogNotifier } from '../../src/telegram/admin/log-notifier.js';

test('Mini App authenticates a fresh signed identity and rejects tampering, duplicate keys and stale launches', () => {
  const now = 1800000000000;
  const token = 'fixture';
  const user = JSON.stringify({id: 42, first_name: 'Даша & К.'});
  const auth_date = String(now / 1000);
  const fields = new URLSearchParams({user, auth_date});
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  fields.set('hash', createHmac('sha256', key).update('auth_date=' + auth_date + '\nuser=' + user).digest('hex'));
  assert.equal(miniAppIdentity(fields.toString(), token, now), '42');
  assert.equal(miniAppIdentity(fields.toString(), 'different', now), null);
  assert.equal(miniAppIdentity(fields.toString() + '&auth_date=' + auth_date, token, now), null);
  assert.equal(miniAppIdentity(fields.toString(), token, now + 601000), null);
  assert.equal(miniAppIdentity(fields.toString(), token, now - 32000), null);
  fields.set('user', '{"id":7}');
  assert.equal(miniAppIdentity(fields.toString(), token, now), null);
});

test('journal retries a failed batch and delivers all events sharing a timestamp', async (t) => {
  t.mock.method(Date, 'now', () => Date.UTC(2026, 0, 1, 12));
  const previousChat = process.env.ADMIN_TELEGRAM_CHAT_ID;
  process.env.ADMIN_TELEGRAM_CHAT_ID = '42';
  const previousIds = process.env.TELEGRAM_ADMIN_IDS;
  process.env.TELEGRAM_ADMIN_IDS = '42';
  t.after(() => {
    if (previousChat === undefined) delete process.env.ADMIN_TELEGRAM_CHAT_ID;
    else process.env.ADMIN_TELEGRAM_CHAT_ID = previousChat;
    if (previousIds === undefined) delete process.env.TELEGRAM_ADMIN_IDS;
    else process.env.TELEGRAM_ADMIN_IDS = previousIds;
  });
  const at = new Date(Date.now() - 60000);
  const rows = Array.from({ length: 19 }, (_, i) => ({
    id: String(i), at, kind: 'PRICE_CHANGED', action: 'price_changed', source: 'web',
    userId: 'seller-' + i, sellerDisplayName: 'seller-' + i, entityId: String(i), entityTitle: 'item-' + i,
    changes: { price: { old: 12, new: 10 } }, metadata: {}, pending: true,
  }));
  const db = {
    user: { findMany: async () => [{ id: 'owner', tgChatId: '42', tgUsername: 'owner', sessionVersion: 1, tgSessionVersion: 1, tgAdmin: null }] },
    // Настройки уведомлений админа (🔔 в боте): в тесте их нет — фильтров нет, доставляется всё.
    activitySettings: { findUnique: async () => null },
    sellerActivity: {
      // Новая рассылка берёт всё отложенное пачками (take 8), фильтр по userId больше не нужен.
      findMany: async ({ where }: { where?: { pending?: boolean } }) => rows.filter((r) => r.pending && (where?.pending === undefined || r.pending === where.pending)),
      updateMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        for (const r of rows) if (where.id.in.includes(r.id)) r.pending = false;
      },
    },
  };
  const sent: string[] = [];
  let fail = true;
  const bot = { enabled: true, call: async (_: string, payload: { chat_id: string; text: string }) => {
    assert.equal(payload.chat_id, '42');
    if (fail && sent.length === 0) throw Error('temporary failure');
    sent.push(payload.text);
  }};
  const worker = () => new AdminLogNotifier(db as never, { client: null } as never, bot as never);
  // Первый запуск падает на отправке: записи остаются отложенными, ничего не теряется.
  const first = worker();
  await first.tick().catch(() => {});
  assert.equal(sent.length, 0);
  assert.equal(rows.filter((r) => r.pending).length, 19);
  fail = false;
  const restarted = worker();
  for (let i = 0; i < 20; i++) await restarted.tick();
  assert.equal(rows.some((r) => r.pending), false);
  // Порядок сохраняется: склеиваем строки всех сообщений и сверяем с исходным порядком вещей.
  assert.deepEqual(sent.flatMap((text) => [...text.matchAll(/«(item-\d+)»/g)].map((m) => m[1])), rows.map((r) => r.entityTitle));
});

test('Pocket journal respects hourly window, muted events and silent mode', async t => {
  const old = [process.env.ADMIN_TELEGRAM_CHAT_ID,process.env.TELEGRAM_ADMIN_IDS];
  t.after(()=>['ADMIN_TELEGRAM_CHAT_ID','TELEGRAM_ADMIN_IDS'].forEach((k,i)=>{
    if (old[i] === undefined) delete process.env[k]; else process.env[k]=old[i];
  }));
  process.env.ADMIN_TELEGRAM_CHAT_ID=process.env.TELEGRAM_ADMIN_IDS='42';
  const log = {mode:'hourly',digestAt:new Date().toISOString(),muted:['listing_created'],off:['sales']};
  let cleared=0;
  const sent:string[]=[];
  const db={
    user:{findMany:async()=>[{id:'admin',tgChatId:'42',sessionVersion:1,tgSessionVersion:1,tgAdmin:{log}}]},
    activitySettings:{findUnique:async()=>null},
    sellerActivity:{
      groupBy:async()=>[{action:'listing_created',_count:9},{action:'price_changed',_count:4},{action:'deal_completed',_count:7}],
      updateMany:async()=>{cleared++},
    },
    $executeRaw:async()=>1,
  };
  const bot={enabled:true,call:async(_:string,p:{text:string})=>{sent.push(p.text)}};
  const tick=()=>new AdminLogNotifier(db as never,{client:null} as never,bot as never).tick();
  await tick();
  assert.equal(cleared,0);
  log.digestAt=new Date(Date.now()-3700000).toISOString();
  await tick();
  assert.equal(sent.length,1);
  assert.match(sent[0],/Цены и скидки · 4/);
  assert.doesNotMatch(sent[0],/Вещи|Продажи/);
  log.mode='off';
  await tick();
  assert.equal(cleared,2);
  assert.equal(sent.length,1);
});
