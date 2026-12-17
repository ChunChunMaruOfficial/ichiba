import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import type { RedisService } from '../../src/redis/redis.js';
import { AdminBotService } from '../../src/telegram/admin/admin-bot.js';
import type { TgUpdate } from '../../src/telegram/bot-api.js';

/**
 * The whole way through, with a stand-in Bot API and a stand-in admin API: who gets in (by Telegram id only), the
 * 6-digit PIN, the lockout, signed buttons, and that every API call carries short-lived tokens of the right account.
 */
process.env.JWT_SECRET = 'test-secret-for-admin-bot';
process.env.TELEGRAM_BOT_TOKEN = 'T';
delete process.env.TELEGRAM_ADMIN_BOT_TOKEN;
process.env.TELEGRAM_ADMIN_IDS = String(777);
process.env.APP_URL = 'http://localhost:3000';
// The text panel by default here; the widget tests switch it on.
process.env.TELEGRAM_ADMIN_WIDGETS = 'false';

const CHAT = 777;
const jwt = new JwtService({ secret: process.env.JWT_SECRET });
const tgCalls: Array<{ method: string; body: Record<string, unknown> }> = [];
const apiCalls: Array<{ path: string; cookie: string }> = [];
let tgServer: Server;
let apiServer: Server;
let msgId = 100;

const body = (req: IncomingMessage) => new Promise<string>((r) => {
  let s = '';
  req.on('data', (c) => (s += c));
  req.on('end', () => r(s));
});

before(async () => {
  tgServer = createServer(async (req, res) => {
    const method = req.url!.split('/').pop()!;
    tgCalls.push({ method, body: JSON.parse((await body(req)) || '{}') });
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: true, result: method === 'sendMessage' || method === 'sendWidget' ? { message_id: ++msgId } : true }));
  }).listen(0);
  apiServer = createServer(async (req, res) => {
    apiCalls.push({ path: req.url!, cookie: req.headers.cookie ?? '' });
    await body(req);
    res.setHeader('content-type', 'application/json');
    if (req.url!.startsWith('/admin/stats')) return res.end(JSON.stringify({ completedWeek: 2, gmvWeek: 300, users: 10, newUsers: 1, publishedWeek: 4, openReports: 1, listingsByStatus: {}, dealsByStatus: {} }));
    if (/^\/admin\/users\/[\w-]+$/.test(req.url!)) return res.end(JSON.stringify({ user: { id: 'u9', username: 'seller', role: 'USER', hasPassword: true, blockedAt: null, deletedAt: null }, stats: { listings: {}, asBuyer: 0, asSeller: 0, reportsAgainst: 0 }, recentListings: [], actions: [] }));
    if (req.url!.startsWith('/admin/users')) return res.end(JSON.stringify({ total: 1, items: [{ id: 'u9', username: 'seller', email: null, phone: null, role: 'USER', blockedAt: null, deletedAt: null, createdAt: '2026-01-01', listings: 1, via: [] }] }));
    if (req.url!.startsWith('/admin/reports')) return res.end(JSON.stringify({ items: [] }));
    if (req.url!.startsWith('/admin/journal')) return res.end(JSON.stringify({ pending: 0, items: [] }));
    res.end(JSON.stringify({ items: [] }));
  }).listen(0);
  process.env.TELEGRAM_API_URL = `http://127.0.0.1:${(tgServer.address() as AddressInfo).port}`;
  process.env.ADMIN_BOT_API_URL = `http://127.0.0.1:${(apiServer.address() as AddressInfo).port}`;
});
after(() => {
  tgServer.close();
  apiServer.close();
});

const PIN = '123456';
let account: { id: string; username: string; role: string; sessionVersion: number; tgSessionVersion: number | null; tgChatId: string; tgAdmin: unknown; blockedAt: null; deletedAt: null };
const audit: string[] = [];

const prisma = {
  user: {
    findFirst: async ({ where }: { where: { tgChatId: string; role: string } }) =>
      where.tgChatId === account.tgChatId && account.role === where.role ? { ...account } : null,
    findMany: async () => [],
    findUniqueOrThrow: async () => ({ tgAdmin: account.tgAdmin }),
    update: async ({ data }: { data: { tgAdmin: unknown } }) => {
      account.tgAdmin = data.tgAdmin;
      return account;
    },
  },
  moderationAction: { create: async ({ data }: { data: { action: string } }) => audit.push(data.action) },
  /** patchTgAdmin's in-place jsonb_set: values are [key, json, id] or, merging, [key, key, json, id]. */
  $executeRaw: async (_: TemplateStringsArray, ...v: unknown[]) => {
    const merge = v.length === 4;
    const key = v[0] as string;
    const value = JSON.parse((merge ? v[2] : v[1]) as string) as unknown;
    const s = { ...((account.tgAdmin as Record<string, unknown> | null) ?? {}) };
    s[key] = merge ? { ...((s[key] as object | undefined) ?? {}), ...(value as object) } : value;
    account.tgAdmin = s;
    return 1;
  },
} as unknown as PrismaService;

let bot: AdminBotService;
let upd = 1;
beforeEach(() => {
  account = { id: 'a1', username: 'boss', role: 'ADMIN', sessionVersion: 2, tgSessionVersion: 2, tgChatId: String(CHAT), tgAdmin: { pin: { hash: bcrypt.hashSync(PIN, 4), at: new Date().toISOString() } }, blockedAt: null, deletedAt: null };
  bot = new AdminBotService(prisma, { client: null } as unknown as RedisService, jwt);
  tgCalls.length = 0;
  apiCalls.length = 0;
  audit.length = 0;
});

const say = (text: string, chat = CHAT, from = CHAT): TgUpdate => ({ update_id: upd++, message: { message_id: ++msgId, chat: { id: chat, type: chat === from ? 'private' : 'group' }, from: { id: from }, text } });
const tap = (data: string, from = CHAT): TgUpdate => ({ update_id: upd++, callback_query: { id: `q${upd}`, from: { id: from }, data, message: { message_id: msgId, chat: { id: from, type: 'private' } } } });
const lastText = () => [...tgCalls].reverse().find((c) => c.method === 'sendMessage' || c.method === 'editMessageText')?.body.text as string;
const buttons = () => {
  const c = [...tgCalls].reverse().find((x) => x.method === 'sendMessage' || x.method === 'editMessageText');
  return ((c?.body.reply_markup as { inline_keyboard: Array<Array<{ text: string; callback_data?: string }>> })?.inline_keyboard ?? []).flat();
};
const unlock = async () => {
  await bot.handle(say('/admin'));
  await bot.handle(say(PIN));
};

test('a linked admin is asked for the PIN first, and the PIN leaves the chat', async () => {
  assert.equal(await bot.wants(say('/admin')), true);
  await bot.handle(say('/admin'));
  assert.match(lastText(), /Введите PIN/);
  assert.equal(apiCalls.length, 0, 'nothing is read before the PIN');
  await bot.handle(say(PIN));
  assert.ok(tgCalls.some((c) => c.method === 'deleteMessage'), 'the message with the PIN is deleted');
  assert.match(lastText(), /Админка открыта до/);
  assert.match(lastText(), /\(по Минску\)/);
  assert.match(lastText(), /Админка ichiba/);
  assert.deepEqual(audit, ['tg_admin_unlock']);
});

test('a Telegram id outside TELEGRAM_ADMIN_IDS gets nothing, even with the admin account linked', async () => {
  process.env.TELEGRAM_ADMIN_IDS = String(999_999);
  try {
    assert.equal(await bot.wants(say('/admin')), false, 'falls through to the shop menu');
    await bot.handle(say('/admin'));
    await bot.handle(say(PIN));
    assert.ok(!tgCalls.some((c) => /Введите PIN|Админка открыта/.test(String(c.body.text ?? ''))));
    assert.equal(apiCalls.length, 0);
    assert.deepEqual(audit, []);
  } finally {
    process.env.TELEGRAM_ADMIN_IDS = String(CHAT);
  }
});

test('an empty allowlist closes the panel for everyone', async () => {
  process.env.TELEGRAM_ADMIN_IDS = '';
  try {
    await bot.handle(say('/admin'));
    assert.equal(apiCalls.length, 0);
    assert.deepEqual(audit, []);
    assert.ok(!tgCalls.some((c) => /Админка открыта/.test(String(c.body.text ?? ''))));
  } finally {
    process.env.TELEGRAM_ADMIN_IDS = String(CHAT);
  }
});

test('without a PIN the panel sends to the site and nothing opens', async () => {
  account.tgAdmin = {};
  await bot.handle(say('/admin'));
  assert.match(lastText(), /PIN не задан\. Задайте его на сайте: Админка → Безопасность → PIN для бота\./);
  await bot.handle(say('123456'));
  assert.match(lastText(), /PIN не задан/);
  assert.equal(apiCalls.length, 0);
  assert.ok(!tgCalls.some((c) => /Админка открыта/.test(String(c.body.text ?? ''))));
});

test('API calls carry the account’s own short-lived session and admin tokens', async () => {
  await unlock();
  const cookie = apiCalls[0].cookie;
  const session = await jwt.verifyAsync<{ sub: string; sv: number; role: string; exp: number; iat: number }>(/ichiba_token=([^;]+)/.exec(cookie)![1]);
  const admin = await jwt.verifyAsync<{ sub: string; purpose: string }>(/ichiba_admin=([^;]+)/.exec(cookie)![1]);
  assert.equal(session.sub, 'a1');
  assert.equal(session.sv, 2);
  assert.ok(session.exp - session.iat <= 120);
  assert.deepEqual([admin.sub, admin.purpose], ['a1', 'admin']);
});

test('wrong PINs are counted, logged and end in a lockout; the hint never says what was wrong', async () => {
  await bot.handle(say('/admin'));
  for (let i = 1; i <= 4; i++) {
    await bot.handle(say(`nope${i}`));
    assert.match(lastText(), new RegExp(`Осталось попыток: ${5 - i}`));
    assert.doesNotMatch(lastText(), /парол|формат|символ/, 'no hint about what exactly was wrong');
  }
  await bot.handle(say('nope5'));
  assert.match(lastText(), /закрыта на 15 минут/);
  await bot.handle(say(PIN));
  assert.match(lastText(), /Слишком много неверных PIN/, 'even the right PIN waits out the lockout');
  assert.equal(audit.filter((a) => a === 'tg_admin_unlock_failed').length, 5);
});

test('guesses sent all at once still stop at five', async () => {
  await bot.handle(say('/admin'));
  await Promise.all(Array.from({ length: 12 }, (_, i) => bot.handle(say(`guess${i}`))));
  assert.ok(audit.filter((a) => a === 'tg_admin_unlock_failed').length <= 5, 'at most five PINs are ever checked');
  await bot.handle(say(PIN));
  assert.ok(!audit.includes('tg_admin_unlock'), 'the right PIN waits out the lockout too');
});

test('buttons are signed for this chat; forged or foreign ones do nothing', async () => {
  await unlock();
  const moderation = buttons().find((b) => b.text.startsWith('🛡'))!;
  assert.match(moderation.callback_data!, /^ad:[\w-]{12}:\d+\|[\w-]{11}$/);
  await bot.handle(tap(moderation.callback_data!));
  assert.ok(apiCalls.some((c) => c.path === '/admin/reports?status=OPEN'));
  // The same data unsigned, or signed for another chat.
  assert.equal(await bot.wants(tap(moderation.callback_data!.split('|')[0])), false);
  const before = apiCalls.length;
  await bot.handle(tap(moderation.callback_data!, 999));
  assert.equal(apiCalls.length, before, 'another Telegram account gets nowhere');
});

test('a PIN change elsewhere (sessionVersion bump) closes the bot, and so does losing the role', async () => {
  await unlock();
  account.sessionVersion = 3;
  account.tgSessionVersion = 3;
  await bot.handle(say('/admin'));
  assert.match(lastText(), /Введите PIN/);
  account.role = 'USER';
  assert.equal(await bot.wants(say('/admin')), false);
  await bot.handle(tap('ad:xxxxxxxxxxxx:0|zzzzzzzzzzz'));
  assert.ok(tgCalls.some((c) => c.method === 'answerCallbackQuery' && c.body.text === 'Нет доступа'));
});

test('a stale Telegram link and group chats are refused', async () => {
  account.tgSessionVersion = 1;
  assert.equal(await bot.wants(say('/admin')), false);
  account.tgSessionVersion = 2;
  const before = tgCalls.length;
  await bot.handle(say('/admin', -100, CHAT));
  assert.equal(tgCalls.length, before, 'nothing is said in a group');
});

test('a dangerous action asks for the PIN again; three wrong ones call it off', async () => {
  await unlock();
  const users = buttons().find((b) => b.text.startsWith('👥'))!;
  await bot.handle(tap(users.callback_data!));
  const row = buttons().find((b) => b.text.includes('@'))!;
  await bot.handle(tap(row.callback_data!));
  const block = buttons().find((b) => b.text.startsWith('🚫 Заблокировать'))!;
  await bot.handle(tap(block.callback_data!));
  // The PIN confirmation comes first, before the reason is even asked.
  assert.match(lastText(), /Подтвердите PIN/);
  assert.ok(!apiCalls.some((c) => c.path.includes('/block')), 'nothing runs before the PIN');
  // A wrong PIN: the ask repeats, the shared counter ticks; the third wrong one cancels the action.
  await bot.handle(say('999999'));
  assert.match(lastText(), /Неверный PIN\. Осталось попыток: 2/);
  await bot.handle(say('999999'));
  assert.match(lastText(), /Осталось попыток: 1/);
  await bot.handle(say('999999'));
  assert.match(lastText(), /Три неверных PIN — действие отменено/);
  assert.ok(!apiCalls.some((c) => c.path.includes('/block')));
  // From the start, with the right PIN: confirmation, then the reason, then the action.
  await bot.handle(tap(block.callback_data!));
  await bot.handle(say(PIN));
  assert.match(lastText(), /Причина блокировки/);
  await bot.handle(say('нарушение правил'));
  assert.ok(apiCalls.some((c) => c.path.includes('/block')), 'the right PIN lets the action run');
  const counter = (account.tgAdmin as { failed?: unknown }).failed;
  assert.ok(counter === null || counter === undefined || (counter as { n?: number }).n === 0, 'a right PIN leaves the lockout counter clean');
});

test('/lock closes the session', async () => {
  await unlock();
  await bot.handle(say('/lock'));
  assert.match(lastText(), /Админка закрыта/);
  const moderation = buttons();
  assert.equal(moderation.length, 0, 'the PIN prompt has no buttons');
  await bot.handle(say('/admin'));
  assert.match(lastText(), /Введите PIN/);
});

test('with the panel closed every message is deleted at once, even with the question state lost', async () => {
  await unlock();
  await bot.handle(say('/lock'));
  tgCalls.length = 0;
  await bot.handle(say('заметка на память'));
  assert.ok(tgCalls.some((c) => c.method === 'deleteMessage'), 'the stray note is gone');
  assert.match(lastText(), /Введите PIN|PIN не задан/, 'the PIN screen comes back');
  assert.ok(!tgCalls.some((c) => c.method === 'sendMessage' && /Админка открыта/.test(String(c.body.text))));
});

test('a stray message with an open session is deleted too, the main screen shows', async () => {
  await unlock();
  tgCalls.length = 0;
  const before = (await bot.store.state(String(CHAT))).panel!;
  await bot.handle(say('просто мысль'));
  assert.ok(tgCalls.some((c) => c.method === 'deleteMessage'));
  const after = (await bot.store.state(String(CHAT))).panel!;
  assert.equal(after, before, 'the panel message is edited in place, not spammed');
});

test('/lock wins over a concurrent write of the 🔔 settings (keys are written in place)', async () => {
  await unlock();
  const notify = buttons().find((b) => b.text.startsWith('🔔'))!;
  await bot.handle(tap(notify.callback_data!));
  const hourly = buttons().find((b) => b.text.includes('Раз в час'))!;
  await bot.handle(say('/lock'));
  // The tap was on screen before /lock; the session must stay closed after it lands.
  await bot.handle(tap(hourly.callback_data!));
  assert.equal((account.tgAdmin as { session: unknown }).session, null);
});

test('a PIN typed after a shop button still goes to the panel, never to the shop', async () => {
  await bot.handle(say('/admin'));
  await bot.forget(CHAT, { keepUnlock: true });
  assert.equal(await bot.wants(say('some text')), true, 'the PIN prompt survives other buttons');
  await bot.forget(CHAT);
  assert.equal(await bot.wants(say('some text')), false, '/cancel or a new shop input drops it');
});

test('the panel asking for text drops the shop’s pending input', async () => {
  const asked: string[] = [];
  bot.onAsk = async (c) => asked.push(c);
  await bot.handle(say('/admin'));
  assert.deepEqual(asked, [String(CHAT)]);
});

test('a one-time screen is hidden by the sweep, not by a timer in the process', async () => {
  await unlock();
  // Stand-in for the one-time screen: put an expiry on the panel as present() does.
  const panel = (await bot.store.state(String(CHAT))).panel!;
  await bot.store.addExpiry(String(CHAT), panel, Date.now() - 1);
  await bot.sweepExpired();
  assert.ok(tgCalls.some((c) => c.method === 'editMessageText' && c.body.message_id === panel && /Скрыто/.test(String(c.body.text))));
  const n = tgCalls.length;
  await bot.sweepExpired();
  assert.equal(tgCalls.length, n, 'hidden once');
  // Replaced by the next screen before its time: nothing left to hide.
  await bot.store.addExpiry(String(CHAT), panel, Date.now() + 60_000);
  await bot.handle(say('/admin'));
  assert.equal(await bot.store.takeExpiry(String(CHAT)), null);
});

test('unlock opens native admin buttons even with the legacy widgets setting', async () => {
  process.env.TELEGRAM_ADMIN_WIDGETS = 'true';
  try {
    await unlock();
    assert.ok(tgCalls.some(c => ['sendMessage', 'editMessageText'].includes(c.method) && c.body.reply_markup));
    assert.ok(!tgCalls.some(c => c.method === 'sendWidget'));
  } finally {
    process.env.TELEGRAM_ADMIN_WIDGETS = 'false';
  }
});
