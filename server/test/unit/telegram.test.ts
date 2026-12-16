import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notificationKeyboard } from '../../src/telegram/notifier.js';
import { categoryOf, chatMessage, notificationMessage, notificationPath, tgPrefsOf } from '../../src/telegram/texts.js';

const REQ = '11111111-2222-3333-4444-555555555555';

test('a buy request reads like the site and escapes what users typed', () => {
  const html = notificationMessage('request_new', { buyer: 'anya', title: 'Куртка <b>Carhartt</b> & co', price: 1200, requestId: REQ });
  assert.match(html, /^🛍 <b>Хотят купить<\/b>/);
  assert.match(html, /@anya хочет купить «Куртка &lt;b&gt;Carhartt&lt;\/b&gt; &amp; co» за <b>1\s200 BYN<\/b>/);
  assert.match(chatMessage('x<y', 'Плащ', 'привет <script>'), /@x&lt;y.*привет &lt;script&gt;/s);
});

test('unknown types still make a message', () => {
  assert.match(notificationMessage('something_new', {}), /Новое уведомление/);
});

test('groups and preferences: everything on until switched off', () => {
  assert.equal(categoryOf('request_new'), 'deals');
  assert.equal(categoryOf('review_new'), 'deals');
  assert.equal(categoryOf('offer_likers'), 'offers');
  assert.equal(categoryOf('auction_bid'), 'auctions');
  assert.equal(categoryOf('price_drop'), 'favorites');
  assert.equal(categoryOf('brand_approved'), 'account');
  assert.deepEqual(tgPrefsOf(null), { deals: true, offers: true, auctions: true, chat: true, interest: true, digest: true, favorites: true, account: true, security: true, digestTime: '21:00', digestFreq: 'daily' });
  assert.equal(tgPrefsOf({ chat: false }).chat, false);
  assert.equal(categoryOf('telegram_linked'), 'security');
  assert.equal(tgPrefsOf({ security: false }).security, true, 'security cannot be switched off');
});

test('links match the site', () => {
  assert.equal(notificationPath('request_new', { requestId: REQ }), `/deals/${REQ}`);
  assert.equal(notificationPath('auction_won', { requestId: REQ, listingId: 'L' }), `/buy/L?request=${REQ}`);
  assert.equal(notificationPath('offer_new', { listingId: 'L' }), '/sales');
});

test('buttons: answer a request or an offer in Telegram, open the rest on the site', () => {
  process.env.APP_URL = 'https://ichiba.by';
  const request = notificationKeyboard('request_new', { requestId: REQ });
  assert.deepEqual(request[0].map((b) => b.callback_data), [`rq:a:${REQ}`, `rq:d:${REQ}`]);
  assert.equal(request[1][0].url, `https://ichiba.by/deals/${REQ}`);
  // Telegram limits callback data to 64 bytes.
  assert.ok(Buffer.byteLength(request[0][0].callback_data!) <= 64);
  assert.equal(notificationKeyboard('offer_new', { offerId: REQ, listingId: 'L' })[0][0].callback_data, `of:a:${REQ}`);
  assert.deepEqual(notificationKeyboard('price_drop', { listingId: 'L' }), [[{ text: 'Открыть на ichiba', url: 'https://ichiba.by/item/L' }]]);
  // Telegram refuses non-https link buttons (localhost): none are sent then.
  process.env.APP_URL = 'http://localhost:3000';
  assert.deepEqual(notificationKeyboard('price_drop', { listingId: 'L' }), []);
});

test('security notifications always reach a linked chat, even with every switch off', async () => {
  const { TelegramNotifier } = await import('../../src/telegram/notifier.js');
  const prisma = {
    user: {
      findUnique: async () => ({ username: 'shop', tgChatId: '700001', tgPrefs: { account: false, security: false, deals: false }, deletedAt: null, blockedAt: null, sessionVersion: 1, tgSessionVersion: 1 }),
      count: async () => 1,
    },
  };
  const notifier = new TelegramNotifier(prisma as never, { client: null } as never);
  assert.equal((await notifier.target('u1', 'security'))?.chatId, '700001');
  assert.equal(await notifier.target('u1', 'account'), null, 'other groups still follow their switch');
});

test('the user bot shows no admin panel: no admin commands and no «Админка» tile', async () => {
  const { SHOP_COMMANDS } = await import('../../src/telegram/profile.js');
  const { toView } = await import('../../src/telegram/widget-view.js');
  assert.deepEqual(SHOP_COMMANDS.map((c) => c.command), ['menu', 'start']);
  const view = toView({ s: 'h', u: 'shop', n: [0, 0, 0, 0], w: 0, k: 0, ad: 1, e: 'Магазин ichiba' });
  assert.doesNotMatch(JSON.stringify(view), /Админка|"A"/);
});

test('reply reminders read like the site asks them', () => {
  assert.match(notificationMessage('request_reminder', { title: 'Плащ', hours: 24 }), /^⏰ <b>.*<\/b>\n\nЗапрос на «Плащ» ждёт ответа — осталось 24 ч/);
  assert.match(notificationMessage('offer_reminder', { title: 'Куртка', amount: 900, hours: 6 }), /Предложение 900 BYN за «Куртка» ждёт ответа — осталось 6 ч/);
  assert.equal(categoryOf('request_reminder'), 'deals');
  assert.equal(categoryOf('offer_reminder'), 'offers');
});

test('a request card shows the buyer: completed deals, rating and registration date, no contacts', async () => {
  const { buyerCardInfo, buyerPayload } = await import('../../src/telegram/buyer-info.js');
  const prisma = {
    buyRequest: { count: async () => 3 },
    review: { aggregate: async () => ({ _avg: { rating: 4.76 }, _count: 12 }) },
    user: { findUnique: async () => ({ createdAt: new Date('2024-03-12T10:00:00Z') }) },
  };
  const info = await buyerCardInfo(prisma as never, 'u1');
  assert.deepEqual(info, { deals: 3, rating: 4.8, reviews: 12, since: new Date('2024-03-12T10:00:00Z') });
  const html = notificationMessage('request_new', { title: 'Плащ', price: 120, buyer: 'anya', ...buyerPayload(info) });
  assert.match(html, /👤 Покупатель: завершённых сделок — 3 · рейтинг 4\.8 \(отзывов: 12\) · на ichiba с 12 марта 2024/);
  assert.doesNotMatch(html, /example@|\+375|email|телефон/i);
  // A new buyer with no reviews yet still gets a line, with no rating.
  const fresh = buyerCardInfo({ buyRequest: { count: async () => 0 }, review: { aggregate: async () => ({ _avg: { rating: null }, _count: 0 }) }, user: { findUnique: async () => null } } as never, 'u2');
  assert.deepEqual(await fresh, { deals: 0, rating: null, reviews: 0, since: null });
});

test('notification categories are named for the seller', async () => {
  const { CATEGORY_LABELS } = await import('../../src/telegram/shop.js');
  assert.equal(CATEGORY_LABELS.interest, 'Активность вокруг моих вещей');
  assert.equal(CATEGORY_LABELS.favorites, 'Новости по моим избранным');
});

test('the widget offers search and opens a purchase card, and the classic screen fallback stays', async () => {
  const { parseCommand } = await import('../../src/telegram/widget.js');
  const { toView } = await import('../../src/telegram/widget-view.js');
  assert.deepEqual(parseCommand('Q'), { op: 'Q', f: '', n: 0 });
  assert.deepEqual(parseCommand('po:2'), { op: 'po', f: '', n: 2 });
  const home = toView({ s: 'h', u: 'shop', n: [0, 0, 0, 0], w: 0, k: 0 });
  assert.match(JSON.stringify(home), /Найти вещь/);
  const buys = toView({ s: 'b', u: 'shop', i: [['p', 'Кеды', 50, 'В пути', 1]] });
  assert.match(JSON.stringify(buys), /"po:1"/);
});

test('digest settings: 21:00 daily by default, 09:00 and weekly kept, junk falls back', () => {
  assert.equal(tgPrefsOf(null).digestTime, '21:00');
  assert.equal(tgPrefsOf(null).digestFreq, 'daily');
  const p = tgPrefsOf({ digestTime: '09:00', digestFreq: 'weekly', deals: false });
  assert.equal(p.digestTime, '09:00');
  assert.equal(p.digestFreq, 'weekly');
  assert.equal(p.deals, false);
  assert.equal(tgPrefsOf({ digestTime: '12:00', digestFreq: 'monthly' }).digestTime, '21:00');
  assert.equal(tgPrefsOf({ digestTime: '12:00', digestFreq: 'monthly' }).digestFreq, 'daily');
});

test('the summary runs at 09:00 and 21:00 Minsk, respects the chosen time and weekly is Mondays only', async () => {
  const { TelegramInterest } = await import('../../src/telegram/interest.js');
  const users = [
    { id: 'u1', username: 'morning', tgPrefs: { digestTime: '09:00', digestFreq: 'daily' } },
    { id: 'u2', username: 'evening', tgPrefs: { digestTime: '21:00', digestFreq: 'daily' } },
    { id: 'u3', username: 'weekly', tgPrefs: { digestTime: '21:00', digestFreq: 'weekly' } },
  ];
  const statDays: Array<{ sellerId: string; day: Date }> = [];
  const prisma = {
    user: { findMany: async () => users },
    listingStat: {
      findMany: async (q: { where: { day: Date; listing: { sellerId: string } } }) => {
        statDays.push({ sellerId: q.where.listing.sellerId, day: q.where.day });
        return [{ views: 5, favorites: 1, carts: 0, chats: 0, offers: 0, requests: 0, listing: { title: 'Плащ' } }];
      },
    },
  };
  const sent: string[] = [];
  const notifier = { enabled: true, direct: async (userId: string) => (sent.push(userId), {}) };
  const svc = new TelegramInterest(prisma as never, { client: null } as never, { onTrack: () => 0 } as never, notifier as never);

  // Monday 2026-12-14 21:00 Minsk (18:00 UTC).
  await svc.digest(Date.UTC(2026, 11, 14, 18, 0, 0));
  assert.deepEqual(sent.sort(), ['u2', 'u3'], 'evening daily and Monday weekly');

  // Tuesday 2026-12-15 21:00 Minsk: the weekly seller gets nothing.
  sent.length = 0;
  await svc.digest(Date.UTC(2026, 11, 15, 18, 0, 0));
  assert.deepEqual(sent, ['u2']);

  // Monday 2026-12-14 09:00 Minsk (06:00 UTC): only the morning seller, about yesterday (13 Dec).
  sent.length = 0;
  statDays.length = 0;
  await svc.digest(Date.UTC(2026, 11, 14, 6, 0, 0));
  assert.deepEqual(sent, ['u1']);
  assert.equal(statDays[0].day.toISOString().slice(0, 10), '2026-12-13', '09:00 summarizes yesterday');
});
