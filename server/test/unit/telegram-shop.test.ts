import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { HttpException } from '@nestjs/common';
import { MAX_DATA, signed, verified } from '../../src/telegram/callbacks.js';
import { digestMessage, interestMessage } from '../../src/telegram/interest.js';
import { linkedAccounts, notificationKeyboard } from '../../src/telegram/notifier.js';
import { parsePrice, refusal, TelegramShopService, type Ctx } from '../../src/telegram/shop.js';
import { TelegramBotService } from '../../src/telegram/telegram.js';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const L = '11111111-2222-4333-8444-555555555555';
const CHAT = 700_000_001;

// ---------- Bot API stand-in: every call is recorded, every answer is ok ----------

let calls: Array<{ method: string; body: Record<string, unknown> }> = [];
const realFetch = globalThis.fetch;
beforeEach(() => {
  process.env.JWT_SECRET = 'test-secret-for-telegram';
  process.env.TELEGRAM_BOT_TOKEN = '123:abc';
  process.env.TELEGRAM_BOT_USERNAME = 'ichiba_test_bot';
  process.env.APP_URL = 'https://ichiba.by';
  calls = [];
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    calls.push({ method: String(url).split('/').pop()!, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const sentText = () => calls.map((c) => String(c.body.text ?? c.body.caption ?? (c.body.media as { caption?: string })?.caption ?? '')).join('\n');
const buttons = () => calls.flatMap((c) => ((c.body.reply_markup as { inline_keyboard?: Array<Array<{ callback_data?: string }>> })?.inline_keyboard ?? []).flat());

// ---------- signatures ----------

test('a button works only in the chat it was signed for, and only unchanged', () => {
  process.env.JWT_SECRET = 'test-secret-for-telegram';
  const raw = signed(CHAT, `H:${L}`);
  assert.equal(verified(CHAT, raw), `H:${L}`);
  assert.equal(verified(CHAT + 1, raw), null, 'another chat');
  assert.equal(verified(CHAT, raw.replace('H:', 'S:')), null, 'another action');
  assert.equal(verified(CHAT, `H:${L}`), null, 'unsigned');
  assert.equal(verified(CHAT, undefined), null);
  assert.equal(verified(CHAT, `${raw}x`), null);
  process.env.JWT_SECRET = 'rotated';
  assert.equal(verified(CHAT, raw), null, 'a new secret voids old buttons');
});

test('the longest button data fits in Telegram’s 64 bytes', () => {
  for (const d of [`P:${L}:100000`, `Y:${L}:14:abcdef`, `l:${A}:s:9999`, `+v:${L}`, `rq:D:${L}`, `N:${A}:7`]) {
    assert.ok(Buffer.byteLength(d) <= MAX_DATA, d);
    assert.ok(Buffer.byteLength(signed(CHAT, d)) <= 64, d);
  }
  assert.throws(() => signed(CHAT, 'x'.repeat(MAX_DATA + 1)));
  assert.throws(() => signed(CHAT, 'a|b'));
});

test('buttons under a notification are signed for the chat they go to', () => {
  const kb = notificationKeyboard('request_new', { requestId: L }, CHAT);
  assert.equal(verified(CHAT, kb[0][0].callback_data), `rq:a:${L}`);
  assert.equal(verified(CHAT + 1, kb[0][0].callback_data), null);
  // Only real ids become buttons.
  assert.deepEqual(notificationKeyboard('request_new', { requestId: 'x:y' }, CHAT).flat().filter((b) => b.callback_data), []);
});

// ---------- input ----------

test('a typed price: digits, spaces and «BYN», within limits', () => {
  assert.equal(parsePrice('95'), 95);
  assert.equal(parsePrice(' 1 200 BYN '), 1200);
  assert.equal(parsePrice('80 р.'), 80);
  assert.equal(parsePrice('1' + String.fromCharCode(160) + '200'), 1200, 'a no-break space inside a number');
  assert.equal(parsePrice('100000'), 100000);
  for (const bad of ['0', '-5', '12.5', '100001', 'abc', '', '95 евро', '1e3', '９５']) assert.equal(parsePrice(bad), null, bad);
});

test('a refusal reads as the site shows it; other errors are not swallowed', () => {
  assert.equal(refusal(new HttpException({ message: 'Идёт сделка' }, 409)), 'Идёт сделка');
  assert.equal(refusal(new HttpException({ message: 'Заполните обязательные поля', fields: { price: 'Укажите цену' } }, 400)), 'Заполните обязательные поля: Укажите цену');
  assert.equal(refusal(new Error('db down')), null);
});

test('interest and the evening summary never name the buyer and escape titles', () => {
  const fav = interestMessage('favorites', 'Куртка <b>x</b>', 7);
  assert.match(fav, /Куртка &lt;b&gt;x&lt;\/b&gt;/);
  assert.match(fav, /у 7/);
  assert.equal(digestMessage('shop', { views: 0, favorites: 0, carts: 0, chats: 0, offers: 0, requests: 0 }, []), null);
  assert.match(digestMessage('sh<op', { views: 12, favorites: 2, carts: 0, chats: 1, offers: 0, requests: 0 }, [{ title: 'Плащ', views: 9 }])!, /@sh&lt;op[\s\S]*👁 12 · ♡ 2 · ✉️ 1[\s\S]*«Плащ» — 👁 9/);
});

// ---------- the shop service: who may do what ----------

function shopWith(listing: Record<string, unknown> | null, data: { counters?: unknown[]; purchases?: unknown[]; offer?: Record<string, unknown> } = {}) {
  const done: string[] = [];
  const row = listing && {
    id: L,
    title: 'Плащ',
    status: 'PUBLISHED',
    price: 120,
    previousPrice: null,
    priceNegotiable: false,
    sizeValue: 'M',
    sizes: [] as string[],
    acceptsOffers: true,
    viewsCount: 3,
    favoritesCount: 1,
    publishedAt: new Date(Date.now() - 3 * 86400_000),
    lastBumpAt: null,
    hiddenByAdmin: false,
    blockedReason: null,
    saleType: 'FIXED',
    ...listing,
  };
  const prisma = {
    listing: { findUnique: async () => row, findUniqueOrThrow: async () => row, groupBy: async () => [] },
    auction: { findFirst: async () => null },
    buyRequest: { count: async () => 0, findMany: async () => data.purchases ?? [] },
    offer: { count: async () => 0, findMany: async () => data.counters ?? [], findUnique: async () => data.offer ?? null },
  };
  const record = (name: string) => async (sellerId: string, id: string, input?: unknown) => {
    done.push(`${name} ${sellerId} ${id}${input ? ` ${JSON.stringify(input)}` : ''}`);
    return { ok: true };
  };
  const listings = { hide: record('hide'), markSold: record('sold'), update: record('update'), publish: record('publish'), bump: record('bump') };
  const notifier = {
    send: async (chatId: string, text: string, keyboard: unknown) => calls.push({ method: 'sendMessage', body: { chat_id: chatId, text, reply_markup: { inline_keyboard: keyboard } } }),
    coverOf: async () => null,
  };
  const shop = new TelegramShopService(prisma as never, { client: null } as never, listings as never, notifier as never);
  return { shop, done };
}

const ctxOf = (accounts: string[]): Ctx => ({
  chatId: CHAT,
  messageId: 5,
  accounts: accounts.map((id) => ({ id, username: `u${id.slice(0, 2)}`, tgPrefs: null, sessionVersion: 0, tgSessionVersion: 0 })),
});

test('an item of another account is never touched, whatever the button says', async () => {
  const { shop, done } = shopWith({ sellerId: B });
  for (const op of ['H', 'S', 'u', 'b', 'o', 'v', 'p']) assert.equal(await shop.button(ctxOf([A]), `${op}:${L}`), true);
  assert.deepEqual(done, []);
  assert.match(sentText(), /не из ваших магазинов/);
  assert.ok(!sentText().includes('Плащ'), 'the foreign item is not shown either');
});

test('a deleted item is gone for its owner too', async () => {
  const { shop, done } = shopWith({ sellerId: A, status: 'DELETED' });
  await shop.button(ctxOf([A]), `S:${L}`);
  assert.deepEqual(done, []);
});

test('irreversible actions ask first, then go through ListingsService as the seller', async () => {
  const { shop, done } = shopWith({ sellerId: A });
  await shop.button(ctxOf([A]), `s:${L}`);
  assert.deepEqual(done, [], 'the first tap only asks');
  assert.match(sentText(), /Это нельзя отменить/);
  assert.ok(buttons().some((b) => verified(CHAT, b.callback_data) === `S:${L}`), 'the yes button is signed for this chat');
  await shop.button(ctxOf([B, A]), `S:${L}`);
  assert.deepEqual(done, [`sold ${A} ${L}`], 'acts as the item seller among several linked shops');
});

test('a price: typed once, confirmed, applied; out-of-range never reaches the service', async () => {
  const { shop, done } = shopWith({ sellerId: A });
  const ctx = ctxOf([A]);
  assert.equal(await shop.typed(ctx, '95'), false, 'nothing awaited yet');
  await shop.button(ctx, `p:${L}`);
  assert.equal(calls.at(-1)?.method, 'sendMessage');
  assert.equal((calls.at(-1)?.body.reply_markup as { force_reply?: boolean }).force_reply, true);
  calls = [];
  assert.equal(await shop.typed(ctx, '95 BYN'), true);
  const yes = buttons().find((b) => verified(CHAT, b.callback_data)?.startsWith('P:'));
  assert.equal(verified(CHAT, yes?.callback_data), `P:${L}:95`);
  assert.equal(await shop.typed(ctx, '90'), false, 'the slot is used up');
  assert.deepEqual(done, [], 'not applied before the confirmation');
  await shop.button(ctx, `P:${L}:95`);
  assert.deepEqual(done, [`update ${A} ${L} {"price":95}`]);
  await shop.button(ctx, `P:${L}:999999`);
  assert.equal(done.length, 1, 'over the limit');
  assert.equal(await shop.button(ctx, `P:${L}:-5`), false, 'not a shape the bot ever sends');
});

test('a refusal from the service is shown, not thrown', async () => {
  const { shop } = shopWith({ sellerId: A });
  (shop as unknown as { listings: { hide: () => Promise<never> } }).listings.hide = async () => {
    throw new HttpException({ message: 'Скрыть можно только вещь в продаже' }, 409);
  };
  await shop.button(ctxOf([A]), `H:${L}`);
  assert.match(sentText(), /⚠️ Скрыть можно только вещь в продаже/);
});

test('«Покупки»: a counter-offer is answered from its card, a purchase opens its deal on the site', async () => {
  const OFFER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const REQ = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const { shop } = shopWith(null, {
    counters: [{ id: OFFER, amount: 90, listing: { title: 'Плащ' } }],
    purchases: [{ id: REQ, status: 'IN_TRANSIT', priceTotal: 120, items: [{ listing: { title: 'Кеды' } }] }],
    offer: { id: OFFER, sellerId: B, buyerId: A, status: 'PENDING', from: 'SELLER', amount: 90, listingId: L, buyer: { username: 'uaa' }, seller: { username: 'ubb' }, listing: { title: 'Плащ', price: 120 } },
  });
  await shop.button(ctxOf([A]), `B:${A}`);
  assert.match(sentText(), /Покупки<\/b> · @uaa/);
  const labels = buttons().map((b) => (b as { text?: string }).text ?? '').join('\n');
  assert.match(labels, /↔️ Плащ · 90 BYN/, 'the counter-offer is a button');
  assert.match(labels, /Кеды · 120 BYN · В пути/, 'the purchase is listed with its status');
  assert.ok(buttons().some((b) => verified(CHAT, b.callback_data) === `pu:${REQ}`), 'a purchase opens its card');
  await shop.button(ctxOf([A]), `w:${OFFER}`);
  assert.match(sentText(), /Встречное предложение[\s\S]*@ubb/, 'the buyer sees the seller’s counter-offer');
  assert.ok(buttons().some((b) => verified(CHAT, b.callback_data) === `of:a:${OFFER}`), 'answered in one tap');
  calls = [];
  await shop.button(ctxOf([A]), 'm');
  assert.ok(buttons().some((b) => verified(CHAT, b.callback_data) === `B:${A}`), '«Мои покупки» is on the menu');
  assert.ok(!buttons().some((b) => verified(CHAT, b.callback_data) === 'W'), 'the widget button is gone from the menu');
});

test('account screens only for the chat own accounts', async () => {
  const { shop } = shopWith(null);
  await shop.button(ctxOf([A]), `K:${B}`);
  assert.ok(!sentText().includes('отключён'));
  assert.match(sentText(), /Магазин @uaa/, 'a foreign account id leads to the chat own shop menu');
  assert.equal(await shop.button(ctxOf([A]), 'drop table'), false);
});

// ---------- the bot: replay, flood, chats, signatures ----------

function botWith() {
  const handled: string[] = [];
  const prisma = {
    user: {
      findMany: async () => [{ id: A, username: 'shop', tgPrefs: null, sessionVersion: 2, tgSessionVersion: 2 }],
      updateMany: async () => ({ count: 0 }),
    },
  };
  const shop = {
    button: async (_ctx: Ctx, data: string) => (handled.push(data), true),
    clearSlot: async () => undefined,
    typed: async () => false,
    accounts: async () => handled.push('menu'),
  };
  const notifier = { unlinkChat: async () => ({ count: 0 }) };
  const bot = new TelegramBotService(prisma as never, notifier as never, {} as never, {} as never, {} as never, shop as never, { client: null } as never, {} as never);
  const tap = (update_id: number, data: string, chat = CHAT, from = CHAT, type = 'private') =>
    bot.handle({ update_id, callback_query: { id: `q${update_id}`, from: { id: from }, data, message: { message_id: 9, chat: { id: chat, type } } } });
  return { bot, handled, tap };
}

test('only signed buttons from the private chat itself are acted on', async () => {
  const { handled, tap } = botWith();
  await tap(1, signed(CHAT, `H:${L}`));
  await tap(2, `H:${L}`);
  await tap(3, signed(CHAT + 1, `H:${L}`));
  await tap(4, signed(CHAT, `H:${L}`), CHAT, CHAT + 1);
  await tap(5, signed(-CHAT, `H:${L}`), -CHAT, CHAT, 'group');
  assert.deepEqual(handled, [`H:${L}`]);
  assert.ok(calls.some((c) => c.method === 'answerCallbackQuery' && /Кнопка устарела/.test(String(c.body.text))));
});

test('a re-delivered update is handled once', async () => {
  const { handled, tap } = botWith();
  await tap(10, signed(CHAT, `v:${L}`));
  await tap(10, signed(CHAT, `v:${L}`));
  assert.equal(handled.length, 1);
});

test('a flood from one user is cut off', async () => {
  const { handled, tap } = botWith();
  for (let i = 0; i < 60; i++) await tap(100 + i, signed(CHAT, `v:${L}`), CHAT + 7, CHAT + 7);
  assert.equal(handled.length, 0, 'signed for another chat: nothing');
  const second = botWith();
  for (let i = 0; i < 60; i++) await second.tap(1000 + i, signed(CHAT, `v:${L}`));
  assert.equal(second.handled.length, 40);
});

test('a link made before the password was reset is void', async () => {
  const unlinked: unknown[] = [];
  const prisma = {
    user: {
      findMany: async () => [
        { id: A, username: 'ok', sessionVersion: 3, tgSessionVersion: 3 },
        { id: B, username: 'reset', sessionVersion: 4, tgSessionVersion: 3 },
      ],
      updateMany: async (q: unknown) => (unlinked.push(q), { count: 1 }),
    },
  };
  const accounts = await linkedAccounts(prisma as never, String(CHAT));
  assert.deepEqual(accounts.map((a) => a.id), [A]);
  assert.deepEqual((unlinked[0] as { where: { id: { in: string[] } } }).where.id.in, [B]);
});

// ---------- the owner gate on /admin, the shared command lists ----------

test('/admin opens only for the owner’s Telegram username, and only narrows access', async () => {
  const { ownerUsername } = await import('../../src/telegram/admin/access.js');
  delete process.env.TELEGRAM_ADMIN_USERNAMES;
  assert.equal(ownerUsername('ChunChunMaruOn'), true);
  assert.equal(ownerUsername('chunchunmaruon'), true, 'Telegram usernames are case-insensitive');
  assert.equal(ownerUsername('ChunChunMaruOff'), false);
  assert.equal(ownerUsername(undefined), false, 'no username: refused');
  assert.equal(ownerUsername(''), false);
  process.env.TELEGRAM_ADMIN_USERNAMES = '@someone, other';
  assert.equal(ownerUsername('someone'), true);
  assert.equal(ownerUsername('ChunChunMaruOn'), false, 'the env list replaces the default');
  delete process.env.TELEGRAM_ADMIN_USERNAMES;
});

test('an admin chat keeps every shop command next to /admin', async () => {
  const { adminChatCommands, SHOP_COMMANDS, BOT_DESCRIPTION, BOT_SHORT_DESCRIPTION } = await import('../../src/telegram/profile.js');
  const names = adminChatCommands().map((c) => c.command);
  for (const c of SHOP_COMMANDS) assert.ok(names.includes(c.command), c.command);
  assert.equal(names[0], 'admin');
  assert.equal(new Set(names).size, names.length, 'no duplicates');
  for (const c of adminChatCommands()) assert.match(c.command, /^[a-z0-9_]{1,32}$/);
  assert.ok(BOT_DESCRIPTION.length <= 512 && BOT_SHORT_DESCRIPTION.length <= 120, 'Telegram limits');
});

test('a link made before a password reset is refused, even within its 15 minutes', async () => {
  const writes: unknown[] = [];
  const prisma = {
    user: {
      findFirst: async () => ({ id: A, username: 'shop', sessionVersion: 3, tgChatId: null }),
      findMany: async () => [],
      updateMany: async (q: unknown) => (writes.push(q), { count: 1 }),
    },
  };
  const notifications = { notify: async () => undefined };
  const events = { emit: async () => undefined };
  const bot = new TelegramBotService(prisma as never, { send: async (_chat: string, text: string) => void calls.push({ method: 'sendMessage', body: { text } }) } as never, events as never, {} as never, {} as never, {} as never, { client: null } as never, notifications as never);
  const start = (update_id: number, token: string) => bot.handle({ update_id, message: { message_id: update_id, chat: { id: CHAT, type: 'private' }, from: { id: CHAT }, text: `/start ${token}` } });
  await start(1, `2_${'x'.repeat(24)}`);
  assert.equal(writes.length, 0, 'issued under sessionVersion 2, the account is at 3 now');
  assert.match(sentText(), /устарела/);
  await start(2, 'x'.repeat(24));
  assert.equal(writes.length, 0, 'a token without the version (old format) is refused');
  await start(3, `3_${'x'.repeat(24)}`);
  assert.equal(writes.length, 1, 'the current version links');
});

test('/stop asks first, then unlinks all or just one shop', async () => {
  const A2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  let unlinkedAll = 0;
  const unlinkedOne: string[] = [];
  const rows = [
    { id: A, username: 'uaa', tgPrefs: null, sessionVersion: 1, tgSessionVersion: 1 },
    { id: B, username: 'ubb', tgPrefs: null, sessionVersion: 1, tgSessionVersion: 1 },
  ];
  const prisma = {
    user: {
      findMany: async () => rows,
      updateMany: async () => ({ count: 1 }),
    },
  };
  const shop = {
    clearSlot: async () => undefined,
    accounts: async () => void calls.push({ method: 'accounts', body: {} }),
    unlink: async (_ctx: Ctx, id: string) => void unlinkedOne.push(id),
    button: async () => true,
    typed: async () => false,
  };
  const notifier = {
    send: async (chatId: string, text: string, keyboard: unknown) =>
      calls.push({ method: 'sendMessage', body: { chat_id: chatId, text, reply_markup: { inline_keyboard: keyboard } } }),
    unlinkChat: async () => (unlinkedAll++, { count: 1 }),
  };
  const bot = new TelegramBotService(prisma as never, notifier as never, {} as never, {} as never, {} as never, shop as never, { client: null } as never, {} as never);
  const stop = (update_id: number) =>
    bot.handle({ update_id, message: { message_id: update_id, chat: { id: CHAT, type: 'private' }, from: { id: CHAT }, text: '/stop' } });
  const tap = (update_id: number, data: string) =>
    bot.handle({ update_id, callback_query: { id: `q${update_id}`, from: { id: CHAT }, data: signed(CHAT, data), message: { message_id: 9, chat: { id: CHAT, type: 'private' } } } });

  calls = [];
  await stop(1);
  assert.equal(unlinkedAll, 0, 'nothing is unlinked before the confirmation');
  assert.match(sentText(), /Отключить все магазины от этого Telegram\?/);
  const cbs = buttons().flatMap((b) => {
    const v = verified(CHAT, b.callback_data);
    return v ? [v] : [];
  });
  assert.deepEqual(cbs, ['stop:y', 'stop:l', 'stop:n'], 'all + one shop + no');

  calls = [];
  await tap(2, 'stop:n');
  assert.equal(unlinkedAll, 0);
  assert.ok(calls.some((c) => c.method === 'accounts'), '«Нет» returns to the menu');

  calls = [];
  await tap(3, 'stop:l');
  assert.match(sentText(), /Выберите магазин/);
  assert.ok(buttons().some((b) => verified(CHAT, b.callback_data) === `stop:o:${B}`));
  await tap(4, `stop:o:${B}`);
  assert.deepEqual(unlinkedOne, [B], 'only the chosen shop is unlinked');

  calls = [];
  await tap(5, 'stop:y');
  assert.equal(unlinkedAll, 1);
  assert.match(sentText(), /Бот отключён от всех аккаунтов/);
  assert.ok(!buttons().some((b) => verified(CHAT, b.callback_data) === `stop:o:${A2}`), 'no stale buttons');
});

test('a request notification in Telegram carries the buyer line', async () => {
  const { TelegramNotifier } = await import('../../src/telegram/notifier.js');
  const prisma = {
    user: {
      findUnique: async () => ({ username: 'shop', tgChatId: String(CHAT), tgPrefs: null, deletedAt: null, blockedAt: null, sessionVersion: 1, tgSessionVersion: 1 }),
      count: async () => 1,
    },
    buyRequest: { findUnique: async () => ({ buyerId: A }), count: async () => 2, findFirst: async () => null },
    buyRequestItem: { findFirst: async () => null },
    review: { aggregate: async () => ({ _avg: { rating: 5 }, _count: 4 }) },
    photo: { findFirst: async () => null },
  };
  const notifier = new TelegramNotifier(prisma as never, { client: null } as never);
  calls = [];
  await notifier.notification(B, 'request_new', { requestId: L, title: 'Плащ', price: 120, buyer: 'uaa' });
  assert.match(sentText(), /👤 Покупатель: завершённых сделок — 2 · рейтинг 5 \(отзывов: 4\)/);
});

test('accepting a request or an offer from 50 BYN (or below the listing price) asks once more', async () => {
  const REQ = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const OFF = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const calls: string[] = [];
  let reqPrice = 100;
  let reqListing = 120;
  let offerAmount = 70;
  let offerListing = 100;
  const prisma = {
    user: { findMany: async () => [{ id: A, username: 'usell', tgPrefs: null, sessionVersion: 1, tgSessionVersion: 1 }], findUnique: async () => null },
    buyRequest: {
      findUnique: async () => ({ sellerId: A, priceTotal: reqPrice, buyerId: B, buyer: { id: B, username: 'ubuyer' }, items: [{ listingId: L, listing: { title: 'Плащ', price: reqListing } }] }),
      count: async () => 0,
    },
    offer: {
      findUnique: async () => ({ sellerId: A, buyerId: B, listingId: L, from: 'BUYER', amount: offerAmount, listing: { title: 'Куртка', price: offerListing }, buyer: { username: 'ubuyer' }, seller: { username: 'usell' } }),
    },
    review: { aggregate: async () => ({ _avg: { rating: 5 }, _count: 2 }) },
  };
  const requests = { accept: async (_u: string, id: string) => void calls.push(`accept request ${id}`) };
  const offers = { accept: async (_u: string, id: string) => (calls.push(`accept offer ${id}`), { requestId: 'deal-1' }) };
  const shop = { sellerRequestCard: async (_ctx: Ctx, id: string) => void calls.push(`card ${id}`) };
  const bot = new TelegramBotService(prisma as never, {} as never, {} as never, requests as never, offers as never, shop as never, { client: null } as never, {} as never);
  const tap = (update_id: number, data: string) =>
    bot.handle({ update_id, callback_query: { id: `q${update_id}`, from: { id: CHAT }, data: signed(CHAT, data), message: { message_id: 9, chat: { id: CHAT, type: 'private' } } } });

  calls.length = 0;
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    calls.push(`${String(url).split('/').pop()} ${body.text ?? body.caption ?? ''} ${JSON.stringify(body.reply_markup?.inline_keyboard ?? [])}`);
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    await tap(1, `rq:a:${REQ}`);
    assert.equal(calls.filter((c) => c.startsWith('accept')).length, 0, 'nothing accepted yet');
    const edit = calls.find((c) => c.startsWith('editMessageText'))!;
    assert.match(edit, /Принять запрос @ubuyer на «Плащ» за 100 BYN\?/);
    assert.ok(edit.includes(`rq:A:${REQ}`), 'a confirm button');
    assert.ok(edit.includes(`rq:b:${REQ}`), 'a back button');
    calls.length = 0;
    await tap(2, `rq:A:${REQ}`);
    assert.deepEqual(calls.filter((c) => c.startsWith('accept')), [`accept request ${REQ}`]);
    assert.ok(calls.includes(`card ${REQ}`), 'the accepted card opens');

    // «← Назад» restores the original request buttons.
    calls.length = 0;
    await tap(3, `rq:b:${REQ}`);
    const back = calls.find((c) => c.startsWith('editMessageText'))!;
    assert.ok(back.includes(`rq:a:${REQ}`) && back.includes(`rq:d:${REQ}`));
    assert.match(back, /Хотят купить/);

    // A small request at its listing price is accepted in one tap, as before.
    reqPrice = 30;
    reqListing = 30;
    calls.length = 0;
    await tap(4, `rq:a:${REQ}`);
    assert.ok(calls.some((c) => c.startsWith('accept request')), 'small sum: one tap');
    assert.ok(!calls.some((c) => c.startsWith('editMessageText')));

    // Offer: 70 BYN from 100 → confirm; the yes accepts.
    calls.length = 0;
    await tap(5, `of:a:${OFF}`);
    assert.equal(calls.filter((c) => c.startsWith('accept')).length, 0);
    const offerEdit = calls.find((c) => c.startsWith('editMessageText'))!;
    assert.match(offerEdit, /Принять предложение @ubuyer на «Куртка» за 70 BYN\?/);
    assert.ok(offerEdit.includes(`of:A:${OFF}`));
    calls.length = 0;
    await tap(6, `of:A:${OFF}`);
    assert.deepEqual(calls.filter((c) => c.startsWith('accept')), [`accept offer ${OFF}`]);

    // Offer below its listing price even under 50 BYN → also asks.
    offerAmount = 20;
    offerListing = 30;
    calls.length = 0;
    await tap(7, `of:a:${OFF}`);
    assert.ok(calls.some((c) => c.startsWith('editMessageText') && c.includes('20 BYN')));
    assert.equal(calls.filter((c) => c.startsWith('accept')).length, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('an accepted request card: «Передал» asks once, «Указать трек» takes typed text and shows service errors', async () => {
  const REQ = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const row = { sellerId: A, status: 'WAITING_HANDOVER', priceTotal: 120, trackingNumber: null as string | null, buyer: { username: 'uaa' }, items: [{ listing: { title: 'Плащ' } }] };
  const tracked: string[] = [];
  const prisma = { buyRequest: { findUnique: async () => row } };
  const notifier = {
    send: async (chatId: string, text: string, keyboard: unknown) =>
      calls.push({ method: 'sendMessage', body: { chat_id: chatId, text, reply_markup: { inline_keyboard: keyboard } } }),
    coverOf: async () => null,
  };
  const requests = {
    setTracking: async (sellerId: string, id: string, trackingNumber: string) => {
      tracked.push(`${sellerId} ${id} ${trackingNumber}`);
      if (trackingNumber === 'BAD') throw new HttpException({ message: 'Трек-номер нужен только для доставки' }, 400);
      row.status = 'IN_TRANSIT';
      row.trackingNumber = trackingNumber;
    },
  };
  const shop = new TelegramShopService(prisma as never, { client: null } as never, {} as never, notifier as never, requests as never);
  const ctx = ctxOf([A]);

  calls = [];
  await shop.sellerRequestCard(ctx, REQ);
  assert.match(sentText(), /Запрос принят[\s\S]*Плащ[\s\S]*120 BYN[\s\S]*@uaa[\s\S]*Договоритесь о передаче/);
  const cardCbs = buttons().map((b) => verified(CHAT, b.callback_data)).filter(Boolean);
  assert.ok(cardCbs.includes(`rq:h:${REQ}`) && cardCbs.includes(`rq:t:${REQ}`), '«Передал» and «Указать трек»');

  calls = [];
  await shop.sellerConfirmHandover(ctx, REQ);
  assert.match(sentText(), /Отметить как переданную\?/);
  const cbs = buttons().map((b) => verified(CHAT, b.callback_data));
  assert.ok(cbs.includes(`rq:H:${REQ}`) && cbs.includes(`rq:c:${REQ}`));

  calls = [];
  await shop.askTracking(ctx, REQ);
  assert.equal((calls.at(-1)?.body.reply_markup as { force_reply?: boolean }).force_reply, true);

  calls = [];
  assert.equal(await shop.typed(ctx, 'AB 123'), true);
  assert.deepEqual(tracked, [`${A} ${REQ} AB 123`]);
  assert.match(sentText(), /В пути[\s\S]*AB 123/, 'the card shows the new status and the tracking number');

  row.status = 'WAITING_HANDOVER';
  row.trackingNumber = null;
  await shop.askTracking(ctx, REQ);
  calls = [];
  await shop.typed(ctx, 'BAD');
  assert.match(sentText(), /⚠️ Трек-номер нужен только для доставки/);
  assert.ok(!buttons().some((b) => verified(CHAT, b.callback_data) === 'done'));
});

test('the bot routes handover and tracking buttons and refuses with «⚠️ …»', async () => {
  const REQ = '12121212-1212-4121-8121-121212121212';
  const seen: string[] = [];
  const prisma = {
    user: { findMany: async () => [{ id: A, username: 'usell', tgPrefs: null, sessionVersion: 1, tgSessionVersion: 1 }], findUnique: async () => null },
    buyRequest: { findUnique: async () => ({ sellerId: A }), count: async () => 0 },
  };
  const shop = {
    sellerConfirmHandover: async (_c: Ctx, id: string) => void seen.push(`confirm ${id}`),
    askTracking: async (_c: Ctx, id: string) => void seen.push(`track ${id}`),
    sellerRequestCard: async (_c: Ctx, id: string) => void seen.push(`card ${id}`),
  };
  const requests = {
    handedOver: async (_u: string, id: string) => {
      seen.push(`handed ${id}`);
      if (id === REQ && (globalThis as unknown as { fail?: boolean }).fail) throw new HttpException({ message: 'Сделка уже завершена' }, 409);
    },
  };
  const bot = new TelegramBotService(prisma as never, {} as never, {} as never, requests as never, {} as never, shop as never, { client: null } as never, {} as never);
  const tap = (update_id: number, data: string) =>
    bot.handle({ update_id, callback_query: { id: `q${update_id}`, from: { id: CHAT }, data: signed(CHAT, data), message: { message_id: 9, chat: { id: CHAT, type: 'private' } } } });

  calls = [];
  await tap(1, `rq:h:${REQ}`);
  await tap(2, `rq:t:${REQ}`);
  await tap(3, `rq:c:${REQ}`);
  await tap(4, `rq:H:${REQ}`);
  assert.deepEqual(seen, [`confirm ${REQ}`, `track ${REQ}`, `card ${REQ}`, `handed ${REQ}`, `card ${REQ}`]);

  (globalThis as unknown as { fail?: boolean }).fail = true;
  calls = [];
  await tap(5, `rq:H:${REQ}`);
  assert.ok(calls.some((c) => c.method === 'answerCallbackQuery' && /⚠️ Сделка уже завершена/.test(String(c.body.text))));
  delete (globalThis as unknown as { fail?: boolean }).fail;
});

test('a chat notification has «Ответить здесь»; the bot sends the typed reply and explains refusals', async () => {
  const THREAD = '34343434-3434-4343-8343-343434343434';
  const sent: Array<{ user: string; body: string }> = [];
  const refused: string[] = [];
  const { TelegramNotifier } = await import('../../src/telegram/notifier.js');
  const prisma = {
    user: {
      findUnique: async () => ({ username: 'shop', tgChatId: String(CHAT), tgPrefs: null, deletedAt: null, blockedAt: null, sessionVersion: 1, tgSessionVersion: 1 }),
      count: async () => 1,
      findMany: async () => [{ id: A, username: 'usell', tgPrefs: null, sessionVersion: 1, tgSessionVersion: 1 }],
    },
    thread: { findUnique: async () => ({ buyerId: B, sellerId: A, listing: { title: 'Плащ' } }) },
  };
  const notifier = new TelegramNotifier(prisma as never, { client: null } as never);
  calls = [];
  await notifier.chat(B, { threadId: THREAD, from: 'uaa', title: 'Плащ', preview: 'Ещё в продаже?' });
  const kb = buttons().map((b) => ({ text: (b as { text?: string }).text, data: verified(CHAT, b.callback_data) }));
  assert.ok(kb.some((b) => b.text === 'Ответить здесь' && b.data === `cr:${THREAD}`), 'the reply-here button is signed for this chat');
  assert.ok(!calls.some((c) => /Ответить здесь/.test(String(c.body.text))), 'the message text is unchanged');

  const chat = {
    send: async (userId: string, id: string, input: { body: string }) => {
      if (input.body === 'closed') throw new HttpException({ message: 'Диалог закрыт' }, 409);
      sent.push({ user: userId, body: `${id} ${input.body}` });
    },
  };
  const shop = new TelegramShopService(prisma as never, { client: null } as never, {} as never, notifier as never, undefined, chat as never);
  const ctx = ctxOf([A]);
  calls = [];
  await shop.askChatReply(ctx, THREAD);
  assert.equal((calls.at(-1)?.body.reply_markup as { force_reply?: boolean }).force_reply, true);
  assert.equal(await shop.typed(ctx, 'Да, в продаже'), true);
  assert.deepEqual(sent, [{ user: A, body: `${THREAD} Да, в продаже` }]);
  assert.match(sentText(), /✅ Отправлено/);

  await shop.askChatReply(ctx, THREAD);
  calls = [];
  await shop.typed(ctx, 'closed');
  assert.match(sentText(), /⚠️ Диалог закрыт/);
  assert.ok(buttons().some((b) => (b as { text?: string }).text === 'Открыть чат на сайте'), 'a link to the chat on the site');
  refused.push('ok');
  assert.equal(refused.length, 1);
});

test('a purchase card shows status, sum, tracking and chat link; «Получил» and dispute go through the services', async () => {
  const REQ = '56565656-5656-4565-8565-565656565656';
  const THREAD = '78787878-7878-4787-8787-787878787878';
  const row = {
    buyerId: A,
    status: 'HANDED_OVER',
    priceTotal: 120,
    trackingNumber: 'TRK-777' as string | null,
    items: [{ listing: { title: 'Плащ' } }],
    threads: [{ id: THREAD }],
  };
  const done: string[] = [];
  const prisma = { buyRequest: { findUnique: async () => row } };
  const notifier = {
    send: async (chatId: string, text: string, keyboard: unknown) =>
      calls.push({ method: 'sendMessage', body: { chat_id: chatId, text, reply_markup: { inline_keyboard: keyboard } } }),
    coverOf: async () => null,
  };
  const requests = {
    received: async (userId: string, id: string) => {
      done.push(`received ${userId} ${id}`);
      row.status = 'COMPLETED';
    },
    dispute: async (userId: string, id: string, reason: string) => {
      if (reason === 'закрыто') throw new HttpException({ message: 'Спор уже нельзя открыть' }, 409);
      done.push(`dispute ${userId} ${id} ${reason}`);
      row.status = 'DISPUTED';
    },
  };
  const shop = new TelegramShopService(prisma as never, { client: null } as never, {} as never, notifier as never, requests as never);
  const ctx = ctxOf([A]);

  calls = [];
  await shop.button(ctx, `pu:${REQ}`);
  assert.match(sentText(), /Покупка[\s\S]*Плащ[\s\S]*120 BYN[\s\S]*Передано — подтвердите получение[\s\S]*TRK-777/);
  assert.ok(buttons().some((b) => (b as { url?: string }).url === `https://ichiba.by/messages/${THREAD}`), 'the chat link goes to the thread on the site');
  assert.ok(buttons().some((b) => /Чат с продавцом/.test((b as { text?: string }).text ?? '')));
  const cbs = buttons().map((b) => verified(CHAT, b.callback_data)).filter(Boolean);
  assert.ok(cbs.includes(`pu:g:${REQ}`) && cbs.includes(`pu:d:${REQ}`), '«Получил» and «Открыть спор»');

  calls = [];
  await shop.button(ctx, `pu:g:${REQ}`);
  assert.match(sentText(), /Подтвердить, что вещь получена\?/);
  calls = [];
  await shop.button(ctx, `pu:G:${REQ}`);
  assert.deepEqual(done, [`received ${A} ${REQ}`]);
  assert.match(sentText(), /Получено! Сделка завершена/);

  row.status = 'HANDED_OVER';
  calls = [];
  await shop.button(ctx, `pu:d:${REQ}`);
  assert.equal((calls.at(-1)?.body.reply_markup as { force_reply?: boolean }).force_reply, true);
  calls = [];
  assert.equal(await shop.typed(ctx, 'да'), true);
  assert.deepEqual(done, [`received ${A} ${REQ}`], 'too short: nothing sent');
  calls = [];
  await shop.typed(ctx, 'Не тот размер');
  assert.deepEqual(done, [`received ${A} ${REQ}`, `dispute ${A} ${REQ} Не тот размер`]);
  assert.match(sentText(), /Спор открыт/);

  row.status = 'HANDED_OVER';
  await shop.button(ctx, `pu:d:${REQ}`);
  calls = [];
  await shop.typed(ctx, 'закрыто');
  assert.match(sentText(), /⚠️ Спор уже нельзя открыть/);
});

test('search results page through pages keeping the query out of button data', async () => {
  const skips: number[] = [];
  const queries: string[] = [];
  const prisma = {
    listing: {
      count: async () => 10,
      findMany: async (q: { skip: number; where: { title?: { contains: string } } }) => {
        skips.push(q.skip);
        if (q.where.title) queries.push(q.where.title.contains);
        return Array.from({ length: 2 }, (_, i) => ({ id: i === 0 ? A : B, title: `Плащ ${q.skip + i}`, price: 100, status: 'PUBLISHED' }));
      },
    },
  };
  const notifier = {
    send: async (chatId: string, text: string, keyboard: unknown) =>
      calls.push({ method: 'sendMessage', body: { chat_id: chatId, text, reply_markup: { inline_keyboard: keyboard } } }),
    coverOf: async () => null,
  };
  const shop = new TelegramShopService(prisma as never, { client: null } as never, {} as never, notifier as never);
  const ctx = ctxOf([A]);
  await shop.askSearch(ctx, A);
  calls = [];
  assert.equal(await shop.typed(ctx, 'плащ'), true);
  assert.deepEqual(skips, [0]);
  assert.deepEqual(queries, ['плащ']);
  assert.match(sentText(), /Нашлось: 10\. Страница 1 из 2/);
  const next = buttons().find((b) => (b as { text?: string }).text === 'Дальше ›');
  assert.ok(next, 'a next page button');
  assert.equal(verified(CHAT, next!.callback_data), `ls:${A}:1`);
  assert.ok(!String(next!.callback_data).includes('плащ'), 'the query stays out of callback data');

  calls = [];
  await shop.button(ctx, `ls:${A}:1`);
  assert.deepEqual(skips, [0, 8]);
  assert.deepEqual(queries, ['плащ', 'плащ']);
  assert.match(sentText(), /Страница 2 из 2/);
  const back = buttons().find((b) => (b as { text?: string }).text === '‹ Назад');
  assert.equal(verified(CHAT, back!.callback_data), `ls:${A}:0`);
});

test('/status lists linked shops without the welcome; /list opens the same menu as /menu', async () => {
  const seen: string[] = [];
  const prisma = {
    user: { findMany: async () => [{ id: A, username: 'ushop', tgPrefs: null, sessionVersion: 1, tgSessionVersion: 1 }], updateMany: async () => ({ count: 0 }) },
  };
  const shop = {
    clearSlot: async () => undefined,
    accounts: async () => void seen.push('menu'),
    typed: async () => false,
    button: async () => false,
  };
  const notifier = {
    send: async (chatId: string, text: string, keyboard: unknown) =>
      calls.push({ method: 'sendMessage', body: { chat_id: chatId, text, reply_markup: { inline_keyboard: keyboard } } }),
    unlinkChat: async () => ({ count: 0 }),
  };
  const bot = new TelegramBotService(prisma as never, notifier as never, {} as never, {} as never, {} as never, shop as never, { client: null } as never, {} as never);
  const say = (update_id: number, text: string) =>
    bot.handle({ update_id, message: { message_id: update_id, chat: { id: CHAT, type: 'private' }, from: { id: CHAT }, text } });

  calls = [];
  await say(1, '/status');
  assert.match(sentText(), /Подключено:<\/b> @ushop/);
  assert.doesNotMatch(sentText(), /Сюда придут запросы/, 'no WELCOME text');

  seen.length = 0;
  await say(2, '/menu');
  await say(3, '/list');
  assert.deepEqual(seen, ['menu', 'menu'], '/list is an alias of /menu');
});

test('settings screen has digest time and frequency buttons; tapping saves the choice', async () => {
  const saved: Array<Record<string, unknown>> = [];
  let prefs: Record<string, unknown> = {};
  const prisma = {
    user: {
      findUniqueOrThrow: async () => ({ tgPrefs: prefs }),
      update: async (q: { data: { tgPrefs: Record<string, unknown> } }) => {
        prefs = q.data.tgPrefs;
        saved.push(prefs);
      },
    },
  };
  const notifier = {
    send: async (chatId: string, text: string, keyboard: unknown) =>
      calls.push({ method: 'sendMessage', body: { chat_id: chatId, text, reply_markup: { inline_keyboard: keyboard } } }),
  };
  const shop = new TelegramShopService(prisma as never, { client: null } as never, {} as never, notifier as never);
  const ctx = ctxOf([A]);
  calls = [];
  await shop.prefs(ctx, A);
  const labels = buttons().map((b) => (b as { text?: string }).text ?? '').join('\n');
  assert.match(labels, /Сводка в 09:00/);
  assert.match(labels, /Сводка в 21:00/);
  assert.match(labels, /Ежедневно/);
  assert.match(labels, /Раз в неделю/);
  assert.ok(buttons().some((b) => verified(CHAT, b.callback_data) === `dt:${A}:0`));
  assert.ok(buttons().some((b) => verified(CHAT, b.callback_data) === `df:${A}:1`));

  await shop.button(ctx, `dt:${A}:0`);
  assert.equal(saved.at(-1)?.digestTime, '09:00');
  await shop.button(ctx, `df:${A}:1`);
  assert.equal(saved.at(-1)?.digestFreq, 'weekly');
  assert.equal(saved.at(-1)?.digestTime, '09:00', 'the other choice is kept');
});
