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

test('journal retries a failed batch and delivers all events sharing a timestamp', async () => {
  const admin = {id: 'admin', tgUsername: 'tester', tgChatId: '42', sessionVersion: 1, tgSessionVersion: 1, tgAdmin: {log: {}}};
  process.env.TELEGRAM_ADMIN_USERNAMES = 'tester';
  delete process.env.TELEGRAM_BOT_TOKEN;
  const start = new Date('2026-01-01T00:00:00Z');
  const at = new Date(+start + 2000);
  const rows = Array.from({length: 19}, (_, i) => ({id: String(i).padStart(3, '0'), at, action: 'profile_edited', listingId: null, detail: 'event-' + String(i).padStart(2, '0'), userId: 'actor', market: null}));
  const prisma = {
    user: {findMany: async ({where}: {where: {role?: string}}) => where.role ? [admin] : []},
    listing: {findMany: async () => []},
    sellerActivity: {findMany: async ({where, take}: {where: {OR: [{at:{gt:Date}}, {id:{gt:string}}?]},take:number}) => rows.filter(r => r.at > where.OR[0].at.gt || (+r.at === +where.OR[0].at.gt && !!where.OR[1] && r.id > where.OR[1].id.gt)).slice(0,take)},
    $executeRaw: async (_: unknown, ...args: string[]) => Object.assign(admin.tgAdmin.log, JSON.parse(args.find(a => typeof a === 'string' && a.startsWith('{'))!))
  };
  const sent: string[] = [];
  let fail = true;
  const bot = { panel: { notice: async (_: string, text: string) => {
    if (fail && sent.length === 1) throw Error('temporary failure');
    sent.push(text);
  }}};
  const svc = new AdminLogNotifier(prisma as never, {} as never, bot as never);
  await svc.run(start);
  const now = new Date(+start + 60000);
  await svc.run(now);
  assert.equal(sent.length, 1);
  fail = false;
  await svc.run(now);
  await svc.run(now);
  assert.deepEqual(sent.join(' ').match(/event-\d+/g), rows.map(r => r.detail));
});
