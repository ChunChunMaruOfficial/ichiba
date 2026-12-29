import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import type { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { JwtService } from '@nestjs/jwt';
import { resetAndMigrate, useTestDatabaseForApp } from './helpers/testdb.js';

/**
 * Business rules against a real database (the isolated test one): the app's own services and controllers, with
 * stubs only for what talks to the outside world (notifications, AI moderation, statistics, media, chat).
 */

useTestDatabaseForApp();
const { PrismaService } = await import('../../src/prisma/prisma.service.js');
const { LandingService } = await import('../../src/seo/landing.service.js');
const { LooksService } = await import('../../src/looks/looks.js');
const { SearchQuery, ListingInput } = await import('../../src/listings/listings.dto.js');
const { ListingsService } = await import('../../src/listings/listings.service.js');
const { RequestsService } = await import('../../src/requests/requests.service.js');
const { DisputesService, AdminDisputesController } = await import('../../src/requests/disputes.js');
const { BrandApplicationsService, AdminBrandApplicationsController } = await import('../../src/brands/brand-applications.js');
const { AdminController, AdminGuard } = await import('../../src/moderation/moderation.js');
const { AdminDataController } = await import('../../src/moderation/admin-data.js');
const { CartController } = await import('../../src/cart/cart.js');
const { FavoritesController } = await import('../../src/favorites/favorites.controller.js');
const { SwipeController } = await import('../../src/swipe/swipe.js');

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const prisma = new PrismaService();
const sent: Array<{ to: string | string[]; type: string; payload: unknown }> = [];
const notifications: Any = {
  notify: async (to: string, type: string, payload: unknown) => void sent.push({ to, type, payload }),
  notifyMany: async (to: string[], type: string, payload: unknown) => void sent.push({ to, type, payload }),
};
const recs: Any = { record: async () => {}, hasProfile: async () => false, rankForUser: async () => [], rankPopular: async (p: { id: string }[]) => p.map((x) => x.id), lookVectors: async () => new Map<string, Float32Array>() };
const stats: Any = { track: () => {} };
const moderator: Any = { check: async () => ({ decision: 'pass', status: 'passed', reasons: [], fields: {} }), record: async () => {} };
const media: Any = { dhash: async (p: { dhash?: string | null }) => p.dhash ?? null };
const chat: Any = { open: async () => ({ id: 'x' }), send: async () => {} };

const listings = new ListingsService(prisma, recs, notifications, moderator, stats, media);
const requests = new RequestsService(prisma, listings, notifications, recs, stats, chat);
const disputes = new DisputesService(prisma, listings, notifications);
const filesMap = new Map<string, Buffer>();
const privateFiles: Any = {
  put: async (key: string, body: Buffer) => void filesMap.set(key, body),
  get: async (key: string) => {
    const body = filesMap.get(key);
    if (!body) throw new Error('missing');
    return body;
  },
  delete: async (key: string) => void filesMap.delete(key),
};
const outbox: Any = { enqueue: async () => {} };
const telegram: Any = { adminChats: async () => [], send: async () => {} };
const brands = new BrandApplicationsService(prisma, notifications, outbox, telegram, privateFiles);
const admin = new AdminController(prisma, notifications, listings);
const adminData = new AdminDataController(prisma, { deleteAccount: async () => {} } as Any, listings);
const cart = new CartController(prisma, recs, stats);
const favorites = new FavoritesController(prisma, recs, stats);
const swipe = new SwipeController(prisma, recs, stats);

// ---------- fixtures ----------

let n = 0;
async function user(over: Record<string, unknown> = {}) {
  n += 1;
  const u = await prisma.user.create({ data: { username: `u${n}_${Date.now() % 100000}`, ...over } });
  return { ...u, auth: { id: u.id, username: u.username, role: u.role } as Any };
}
async function listing(sellerId: string, over: Record<string, unknown> = {}) {
  return prisma.listing.create({
    data: {
      sellerId,
      status: 'PUBLISHED',
      title: `Вещь ${randomUUID().slice(0, 6)}`,
      category: 'tshirts',
      sizeValue: 'M',
      condition: 'NEW_WITH_TAGS',
      hasTags: true,
      price: 100,
      defectsPresent: false,
      deliveryOptions: ['IN_PERSON'],
      publishedAt: new Date(),
      liftedAt: new Date(),
      ...over,
    },
  });
}
const statusOf = async (id: string) => (await prisma.listing.findUniqueOrThrow({ where: { id } })).status;
const marketOfRow = async (id: string) => (await prisma.listing.findUniqueOrThrow({ where: { id } })).market;
const rejects = (p: Promise<unknown>, status: number) => assert.rejects(p, (e: Any) => e?.getStatus?.() === status);

before(async () => {
  await resetAndMigrate();
  await prisma.$connect();
});
after(async () => {
  await prisma.$disconnect();
});
beforeEach(() => {
  sent.length = 0;
});

test('order chat without messages follows acceptance, tracking and receipt; deletion stays local', async () => {
  const { ChatService } = await import('../../src/chat/chat.js');
  const chats = new ChatService(prisma, { emit: async () => {} } as Any, {} as Any, stats, {} as Any, recs);
  const buyer = await user();
  const seller = await user();
  const item = await listing(seller.id, { deliveryOptions: ['DELIVERY'] });
  const order = await requests.create(buyer.id, { listingIds: [item.id], source: 'BUY', deliveryMethod: 'DELIVERY',
    recipient: { carrier: 'BELPOST', kind: 'POINT', name: 'Тест', city: 'Минск', phone: '+375291234567', address: 'Отделение 4', postalCode: '220004' } });
  const id = order.threadId!;
  assert.ok(id);
  assert.equal((await chats.list(seller.id)).items[0].unread, true);
  assert.equal((await chats.list(buyer.id)).items[0].unread, false);
  assert.equal((await chats.open(buyer.id, { requestId: order.id })).id, id);
  await requests.accept(seller.id, order.id);
  const accepted = await chats.get(buyer.id, id);
  assert.equal(accepted.messages.length, 2);
  assert.ok(accepted.messages.every(m => m.orderEvent));
  await rejects(chats.edit(seller.id, id, accepted.messages[1].id, 'Оплачено'), 403);
  await rejects(chats.remove(seller.id, id, [accepted.messages[1].id], true), 403);
  await chats.removeThread(buyer.id, id);
  assert.equal((await chats.list(buyer.id)).items.length, 0);
  await requests.setTracking(seller.id, order.id, 'AB123456BY');
  const tracked = await chats.get(buyer.id, id);
  assert.equal(tracked.messages.length, 1);
  assert.match(tracked.messages[0].body, /AB123456BY/);
  await requests.received(buyer.id, order.id);
  const finished = await chats.get(seller.id, id);
  assert.equal(finished.messages.length, 4);
  assert.equal(finished.thread.request?.status, 'COMPLETED');
  assert.match(finished.messages[3].body, /подтвердил получение/);
});

test('chat decision only changes a seller note, never the reservation or order', async () => {
  const { ChatDecisionController } = await import('../../src/requests/chat-decision.js');
  const seller = await user();
  const buyer = await user();
  const item = await listing(seller.id);
  const order = await requests.create(buyer.id, { listingIds: [item.id], deliveryMethod: 'IN_PERSON', source: 'BUY' });
  const thread = await prisma.thread.findUniqueOrThrow({ where: { id: order.threadId! } });
  let calls = 0;
  const ai = { available: true, first: async () => { calls++; return { value: { stage: 'AGREED', certain: true, turn: 2 } }; } };
  const service = new ChatDecisionController(prisma, ai as Any);
  await prisma.message.create({ data: { threadId: thread.id, senderId: buyer.id, body: 'Хочу купить' } });
  assert.equal((await service.read(seller.auth, order.id)).stage, null);
  await prisma.message.create({ data: { threadId: thread.id, senderId: seller.id, body: 'Принимаю заказ' } });
  assert.equal((await service.read(seller.auth, order.id)).stage, 'AGREED');
  assert.equal((await service.read(seller.auth, order.id)).source, 'ai');
  assert.equal(calls, 1);
  await rejects(service.set(buyer.auth, order.id, { stage: 'SENT' }), 404);
  await service.set(seller.auth, order.id, { stage: 'REFUSED' });
  assert.equal((await service.read(seller.auth, order.id)).stage, 'REFUSED');
  assert.equal((await requests.get(order.id, seller.id)).status, 'PENDING_SELLER');
  assert.equal(await statusOf(item.id), 'PUBLISHED');
  await service.set(seller.auth, order.id, { stage: null });
  assert.equal((await service.read(seller.auth, order.id)).stage, 'AGREED');
});

test('shop assistant protects settings, pauses on handoff and restricts automatic reservations', async () => {
  const { ShopAssistant, ShopAssistantController } = await import('../../src/chat/shop-assistant.js');
  const { settings } = await import('../../src/ai/shop-assistant.js');
  const seller = await user({ brandVerifiedAt: new Date() });
  const buyer = await user();
  const cfg = settings.parse({ enabled: true, autoAccept: true, ceiling: 100 });
  const controller = new ShopAssistantController(prisma);
  await rejects(controller.save(buyer.auth, cfg), 403);
  await controller.save(seller.auth, cfg);
  const create = async (price: number) => {
    const l = await listing(seller.id, { price });
    return requests.create(buyer.id, { listingIds: [l.id], deliveryMethod: 'IN_PERSON', source: 'BUY' });
  };
  assert.equal((await create(101)).status, 'PENDING_SELLER');
  const order = await create(100);
  assert.equal(order.status, 'WAITING_HANDOVER');
  assert.equal(order.role, 'buyer');
  const item = await listing(seller.id);
  const t = await prisma.thread.create({ data: { listingId: item.id, buyerId: buyer.id, sellerId: seller.id } });
  const ai = { available: true, first: async () => ({ value: { certain: true, topics: ['PRICE'] } }) };
  const bot = new ShopAssistant(prisma, ai as Any, { prepare: (body: string) => ({ body, signals: { score: 0 } }) } as Any);
  const send = (body: string) => prisma.message.create({ data: { senderId: buyer.id, threadId: t.id, body } });
  const m = await send('Сколько стоит?');
  const ids = await Promise.all([bot.answer(t.id, m.id), bot.answer(t.id, m.id)]);
  assert.equal(ids.filter(Boolean).length, 1);
  const auto = await prisma.message.findFirstOrThrow({ where: { threadId: t.id, assistantReply: true } });
  assert.match(auto.body, /100 BYN/);
  assert.equal(auto.senderId, seller.id);
  const ask = await send('Позовите менеджера');
  await bot.answer(t.id, ask.id);
  assert.equal((await controller.get(seller.auth)).paused[0].id, t.id);
  await controller.resume(seller.auth, t.id);
  assert.equal((await controller.get(seller.auth)).paused.length, 0);
  await prisma.user.update({ where: { id: seller.id }, data: { brandVerifiedAt: null } });
  assert.equal((await create(90)).status, 'PENDING_SELLER');
  await rejects(controller.get(seller.auth), 403);
});

test('shipping snapshots stay private and manual drafts never mark orders in transit', async () => {
  const { ShippingController } = await import('../../src/shipping/shipping.controller.js');
  const shipping = new ShippingController(prisma);
  const seller = await user({ brandVerifiedAt: new Date() });
  const buyer = await user();
  const item = await listing(seller.id, { deliveryOptions: ['DELIVERY'] });
  const origin = { name: 'Магазин', phone: '+375291234567', city: 'Минск', address: 'ул. Ленина 5' };
  const address = { ...origin, name: 'Получатель', address: 'Отделение 4', carrier: 'BELPOST' as const, kind: 'POINT' as const, postalCode: '220004' };
  const parcel = { name: 'Худи', weight: 800, length: 30, width: 20, height: 10 };
  const dispatch = { origin, carriers: ['BELPOST' as const], templates: [parcel] };
  const preset = await shipping.save(buyer.auth, {revision:0,addresses:[],dispatch:null,payer:'SELLER'});
  assert.equal(preset.payer, 'SELLER');
  assert.equal((await shipping.checkout({ids:[buyer.id]}))[buyer.id].payer, 'SELLER');
  const resale=await listing(buyer.id,{deliveryOptions:['DELIVERY']});
  const orderInput={listingIds:[resale.id],source:'BUY' as const,deliveryMethod:'DELIVERY' as const};
  await rejects(requests.create(seller.id,{...orderInput,recipient:{...address,payer:'BUYER'}}),400);
  const sale=await requests.create(seller.id,{...orderInput,recipient:{...address,payer:'SELLER'}});
  assert.equal((await requests.get(sale.id,buyer.id)).deliveryPayer,'SELLER');
  await requests.accept(buyer.id,sale.id);
  await shipping.save(buyer.auth, {revision:1,addresses:[],dispatch});
  assert.equal((await shipping.get(buyer.auth)).payer, 'SELLER');
  await shipping.draft(buyer.auth,sale.id,parcel);
  const remembered = await shipping.get(seller.auth);
  assert.deepEqual(remembered.addresses, [address]);
  await shipping.save(seller.auth, { revision: remembered.revision, addresses: [address], dispatch });
  await shipping.save(buyer.auth, { revision: 2, addresses: [address], dispatch: null, payer: 'BUYER' });
  assert.deepEqual(await shipping.options({ ids: [seller.id] }), { [seller.id]: ['BELPOST'] });
  const input = { listingIds: [item.id], source: 'BUY' as const, deliveryMethod: 'DELIVERY' as const };
  await rejects(requests.create(buyer.id, { ...input, recipient: { ...address, carrier: 'CDEK' } }), 400);
  const order = await requests.create(buyer.id, { ...input, recipient: address });
  await shipping.save(buyer.auth, { revision: 3, addresses: [], dispatch: null, payer: 'CHOICE' });
  assert.equal((await shipping.checkout({ids:[buyer.id]}))[buyer.id], undefined);
  assert.equal((await requests.get(order.id, seller.id)).recipient, null);
  await rejects(shipping.draft(seller.auth, order.id, parcel), 409);
  await requests.accept(seller.id, order.id);
  assert.deepEqual((await requests.get(order.id, seller.id)).recipient, {...address,payer:'BUYER'});
  assert.equal((await requests.get(sale.id,seller.id)).deliveryPayer,'SELLER');
  await shipping.draft(seller.auth, order.id, parcel);
  const view = await requests.get(order.id, buyer.id);
  assert.equal(view.shipment, null);
  assert.equal(view.status, 'WAITING_HANDOVER');
  await requests.setTracking(seller.id, order.id, 'BY1234567');
  assert.equal((await requests.get(order.id, buyer.id)).status, 'IN_TRANSIT');
  await rejects(shipping.draft(seller.auth, order.id, parcel), 409);
});

test('shipping CDEK registration uses one saved draft, isolates sellers and waits for physical handover', async (t) => {
  const { ShippingController } = await import('../../src/shipping/shipping.controller.js');
  const { CarriersController } = await import('../../src/shipping/carriers.controller.js');
  const shipping = new ShippingController(prisma);
  const api = new CarriersController(prisma);
  const seller = await user({ brandVerifiedAt: new Date() });
  const buyer = await user();
  const item = await listing(seller.id, { deliveryOptions: ['DELIVERY'] });
  const origin = { name: 'Магазин', phone: '+375291234567', city: 'Минск', address: 'ул. Ленина 5' };
  const recipient = { ...origin,payer:'SELLER' as const, city:'Москва', name:'Получатель', address:'MOS1, Тест 1', pointCode:'MOS1', carrier:'CDEK' as const, kind:'POINT' as const, postalCode:'' };
  const parcel = { name:'Худи', weight:800, length:30, width:20, height:10 };
  const prev=process.env.CDEK_ACCOUNTS_JSON;
  t.after(()=>{if(prev===undefined) delete process.env.CDEK_ACCOUNTS_JSON;else process.env.CDEK_ACCOUNTS_JSON=prev});
  const externalId=randomUUID(),invoiceId=randomUUID();
  let orders=0;
  t.mock.method(globalThis,'fetch',async (url:string,init:RequestInit)=>{
    const path=new URL(url).pathname;
    if(path==='/v2/oauth/token')return Response.json({access_token:'test'});
    if(path==='/v2/location/cities')return Response.json([{code:44,city:'Москва'}]);
    if(path==='/v2/deliverypoints')return Response.json([{code:'MOS1',location:{city:'Москва',city_code:44,address:'Тест 1',latitude:55,longitude:37}}]);
    if(path==='/v2/calculator/tariff')return Response.json({total_sum:57});
    if(path==='/v2/orders'){
      orders++;
      const data=JSON.parse(String(init.body));
      assert.equal(data.delivery_point,'MOS1');
      assert.equal(data.packages[0].items[0].ware_key,item.id);
      assert.equal(data.packages[0].items[0].payment.value,0);
      return Response.json({entity:{uuid:externalId}});
    }
    if(path==='/v2/orders/'+externalId)return Response.json({entity:{cdek_number:'1234567'}});
    if(path==='/v2/print/orders')return Response.json({entity:{uuid:invoiceId}});
    if(path==='/v2/print/orders/'+invoiceId+'.pdf')return new Response('%PDF-test');
    throw Error(path);
  });
  process.env.CDEK_ACCOUNTS_JSON=JSON.stringify({[seller.id]:{clientId:'mock',secret:'mock',fromCity:1,shipmentPoint:'MSQ1',pointTariff:4,doorTariff:5,tariffCurrency:'BYN',live:true,allowOrders:true}});
  await shipping.save(seller.auth,{revision:0,addresses:[],dispatch:{origin,carriers:['CDEK'],templates:[parcel]}});
  const order=await requests.create(buyer.id,{listingIds:[item.id],source:'BUY',deliveryMethod:'DELIVERY',recipient});
  await requests.accept(seller.id,order.id);
  const {preparedAt}=await shipping.draft(seller.auth,order.id,parcel);
  assert.equal((await api.quote(seller.auth,order.id)).amount,57);
  await rejects(api.register(buyer.auth,order.id,{preparedAt,paid:true}),404);
  const results=await Promise.allSettled([1,2].map(()=>api.register(seller.auth,order.id,{preparedAt,paid:true})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1,JSON.stringify(results));
  assert.equal(orders,1);
  await rejects(shipping.draft(seller.auth,order.id,parcel),409);
  assert.equal((await api.status(seller.auth,order.id)).trackingNumber,'1234567');
  await api.invoice(seller.auth,order.id);
  assert.equal((await api.pdf(seller.auth,order.id)).getHeaders().type,'application/pdf');
  assert.equal((await requests.get(order.id,buyer.id)).status,'WAITING_HANDOVER');
});

test('one article across markets, legacy links, seasons and featured looks', async () => {
  const seller = await user({ brandVerifiedAt: new Date() });
  const first = await listing(seller.id, { market: 'CATALOG' });
  const second = await listing(seller.id, { market: 'CATALOG', sizes: ['S', 'M'] });
  const resale = await listing(seller.id, { market: 'RESALE', condition: 'GOOD' });
  const legacyId = randomUUID();
  await prisma.listingRedirect.create({ data: { legacyId, article: first.id } });
  const saved = await listings.update(seller.id, first.id, ListingInput.parse({ season: 'Зима' }));
  assert.equal(saved.id, first.id);
  const detail = await listings.get(legacyId, undefined, { trackView: false });
  assert.ok(!('unavailable' in detail));
  assert.equal(detail.article, first.id);
  assert.equal(detail.season, 'Зима');
  for (const [market, item] of [['brands', first], ['resale', resale]] as const) {
    const result = await listings.search(SearchQuery.parse({ market, q: item.id }));
    assert.deepEqual(result.items.map(c => c.article), [item.id]);
  }
  const looks = new LooksService(prisma, listings);
  const look = await looks.create(seller.id, { title: 'Две вещи', listingIds: [first.id, second.id] });
  const featured = (await looks.featured()).items.find(l => l.id === look.id);
  assert.deepEqual(featured?.items[1].stockSizes, ['S', 'M']);
  await prisma.listing.update({ where: { id: second.id }, data: { status: 'SOLD' } });
  assert.ok(!(await looks.featured()).items.some(l => l.id === look.id));
});

test('ERIP tree alone supports delivery and keeps accepted order details private and stable', async () => {
  const { UsersService, UpdateMeDto } = await import('../../src/users/users.service.js');
  const users = new UsersService(prisma, { unreadCount: async () => 0 } as Any);
  const brand = await user({ brandVerifiedAt: new Date() });
  const buyer = await user();
  const eripTree = { bank: 'Сбер Банк', service: 'Пополнение счета с картой', account: '+375 (29) 123-45-67' };
  const settings = UpdateMeDto.parse({ eripTree });
  await rejects(users.updateMe(buyer.id, settings), 403);
  await users.updateMe(brand.id, settings);
  const item = await listing(brand.id, { price: 90, deliveryOptions: ['DELIVERY'] });
  const recipient = { carrier: 'BELPOST' as const, kind: 'POINT' as const, name: 'Тест', city: 'Минск', phone: '+375291234567', address: 'Отделение 4', postalCode: '220004' };
  const order = await requests.create(buyer.id, { source: 'BUY', listingIds: [item.id], deliveryMethod: 'DELIVERY', erip: true, recipient });
  assert.equal(order.erip?.status, 'pending');
  assert.equal(order.erip?.tree, null);
  await users.updateMe(brand.id, UpdateMeDto.parse({ eripTree: null }));
  await requests.accept(brand.id, order.id);
  assert.deepEqual((await requests.get(order.id, buyer.id)).erip?.tree, eripTree);
  assert.equal((await requests.get(order.id, brand.id)).erip?.tree, null);
});

test('brand terms use discounted total, persist shipping payer and count one checkout per shop', async () => {
  const { StatsService } = await import('../../src/stats/stats.js');
  const { UsersService, UpdateMeDto } = await import('../../src/users/users.service.js');
  const users = new UsersService(prisma, { unreadCount: async () => 0 } as Any);
  const analytics = new StatsService(prisma);
  const brand = await user({ brandVerifiedAt: new Date() });
  const buyer = await user();
  const terms = UpdateMeDto.parse({ freeShippingFrom: 180, deliveryNote: 'Два дня', bundleDiscounts: [{ minItems: 2, percent: 10 }] });
  await rejects(users.updateMe(buyer.id, terms), 403);
  await rejects(analytics.journey(buyer.id, 7), 403);
  await users.updateMe(brand.id, terms);
  const recipient = { carrier: 'BELPOST' as const, kind: 'POINT' as const, name: 'Тест', city: 'Минск', phone: '+375291234567', address: 'Отделение 4', postalCode: '220004' };
  for (const price of [99, 100]) {
    const items = await Promise.all([price,100].map(p => listing(brand.id, { price: p, deliveryOptions: ['DELIVERY'] })));
    const listingIds = items.map(i => i.id);
    await analytics.checkout(buyer.id, listingIds);
    const input = { source: 'CART' as const, listingIds, deliveryMethod: 'DELIVERY' as const };
    if (price === 99) await rejects(requests.create(buyer.id, { ...input, recipient: { ...recipient, payer: 'SELLER' } }), 400);
    const order = await requests.create(buyer.id, { ...input, recipient: { ...recipient, payer: 'BUYER' } });
    assert.equal(order.deliveryPayer, price === 99 ? 'BUYER' : 'SELLER');
    assert.equal(order.priceTotal, price === 99 ? 179 : 180);
  }
  const report = await analytics.journey(brand.id, 7);
  assert.equal(report.checkouts, 2);
  assert.equal(report.requests, 2);
});

test('partial cart checkout keeps other items, prices two sizes and allows one seller rating', async () => {
  const { ReviewsService } = await import('../../src/reviews/reviews.js');
  const reviews = new ReviewsService(prisma, notifications, { client: null } as Any, {} as Any);
  const seller = await user({ brandVerifiedAt: new Date(), bundleDiscounts: [{ minItems: 2, percent: 10 }] });
  const buyer = await user();
  const shirt = await listing(seller.id, { price: 101, sizes: ['S', 'M', 'L'] });
  const other = await listing(seller.id, { price: 40 });
  await cart.add(buyer.auth, other.id, {});
  await rejects(cart.add(buyer.auth, shirt.id, { size: 'S', extraSizes: ['S'] }), 400);
  await cart.add(buyer.auth, shirt.id, { size: 'M', extraSizes: ['L'] });
  const order = await requests.create(buyer.id, { listingIds: [shirt.id], source: 'CART', deliveryMethod: 'IN_PERSON', expectedTotal: 181 });
  assert.deepEqual(order.items.map(i => i.size).sort(), ['L', 'M']);
  assert.equal(order.priceTotal, 181);
  assert.equal((await cart.list(buyer.auth)).groups[0].items[0].id, other.id);
  await rejects(reviews.rateSeller(buyer.id, order.id, { rating: 5 }), 409);
  await requests.accept(seller.id, order.id);
  await requests.handedOver(seller.id, order.id);
  await requests.received(buyer.id, order.id);
  await rejects(reviews.rateSeller(seller.id, order.id, { rating: 5 }), 403);
  await reviews.rateSeller(buyer.id, order.id, { rating: 5 });
  await rejects(reviews.rateSeller(buyer.id, order.id, { rating: 4 }), 409);
  const completed = (await requests.purchases(buyer.id, 'completed')).items[0];
  assert.equal(completed.sellerRating, 5);
  assert.ok(completed.items.every(i => i.canReview));
});

test('niche clothing search matches inventory, respects location and seller handle', async () => {
  const seller = await user({ catalogApprovedAt: new Date() });
  const match = await listing(seller.id, { market:'CATALOG', title:'Архивная куртка', city:'Минск' });
  await listing(seller.id, { market:'CATALOG', title:'Нишевая одежда', city:'Брест' });
  await listing(seller.id, { market:'CATALOG', title:'Базовая футболка', city:'Минск' });
  const search = (q:string) => listings.search(SearchQuery.parse({ q }));
  assert.equal((await search('нишевая одежда в Беларуси')).total,2);
  assert.equal((await search('Где купить редкие вещи в Минске')).items[0]?.id, match.id);
  assert.equal((await search('@'+seller.username)).total,3);
});

test('public name, protected shop settings, resale search and vintage catalogue', async () => {
  const { UsersService, UpdateMeDto } = await import('../../src/users/users.service.js');
  const users = new UsersService(prisma, { unreadCount: async () => 0 } as Any);
  const owner = await user();
  const adminUser = await user();
  const renamed = await users.updateMe(owner.id, UpdateMeDto.parse({ displayName: '  Анна-Мария  ', onboarded: true }));
  assert.equal(renamed.username, owner.username);
  assert.equal(renamed.displayName, 'Анна-Мария');
  assert.equal(UpdateMeDto.safeParse({displayName: '<script>'}).success, false);
  assert.equal(UpdateMeDto.safeParse({shopSpecialization: 'UNKNOWN'}).success, false);
  await rejects(users.updateMe(owner.id, {shopSpecialization:'VINTAGE'}),403);
  const item = await listing(owner.id, { market: 'RESALE', condition:'GOOD', hasTags:false });
  assert.equal((await listings.wardrobes(0, 12, 'Анна-Мария')).items[0]?.username, owner.username);
  const app = await brands.apply(owner.id, { kind:'CATALOG', shopSpecialization:'VINTAGE', brandName:'Archive Store', legalForm:'IP', contactName:'Секрет', email:'store@example.org', links:[], description:'Винтажная одежда и обувь в Минске' } as Any);
  await brands.review(adminUser.id, app.id, true, null);
  const shop = await listings.sellerSummary(owner.id);
  assert.equal(shop?.brand, null);
  assert.equal(shop?.displayName, 'Archive Store');
  assert.equal(shop?.shopSpecialization, 'VINTAGE');
  assert.equal(await marketOfRow(item.id), 'CATALOG');
  assert.ok((await listings.publicShops()).some(x=>x.username===owner.username));
  assert.doesNotMatch(JSON.stringify(shop),/Анна-Мария|Секрет|store@example/);
  await users.updateMe(owner.id, UpdateMeDto.parse({shopSpecialization:'MIXED'}));
  assert.equal((await listings.sellerSummary(owner.id))?.shopSpecialization,'MIXED');
  await users.updateMe(owner.id, UpdateMeDto.parse({shopDisplayName:'Archive BY'}));
  assert.equal((await listings.sellerSummary(owner.id))?.displayName,'Archive Store');
  await rejects(brands.reviewShopName(owner.id,'Outdated',true),409);
  await brands.reviewShopName(owner.id,'Archive BY',true);
  assert.equal((await listings.sellerSummary(owner.id))?.displayName,'Archive BY');
  await brands.revoke(adminUser.id, owner.id, null, 'CATALOG');
  assert.equal((await listings.sellerSummary(owner.id))?.displayName,'Анна-Мария');
  assert.equal((await users.updateMe(owner.id,UpdateMeDto.parse({displayName:''}))).displayName,null);
});

test('brand approval, profile changes and collections of own items', async () => {
  const { UsersService, UpdateMeDto } = await import('../../src/users/users.service.js');
  const users = new UsersService(prisma, { unreadCount: async () => 0 } as Any);
  const looks = new LooksService(prisma, listings);
  const owner = await user();
  const other = await user();
  const a = await listing(owner.id);
  const b = await listing(owner.id);
  const c = await listing(other.id);
  const dto = { isCollection: true, title: 'Весна', listingIds: [a.id, b.id] };
  await rejects(users.updateMe(owner.id, { brandName: 'Тест' }), 403);
  await rejects(looks.create(owner.id, dto), 403);
  const logo = await prisma.photo.create({ data: { ownerId: owner.id, key: 'logo', width: 400, height: 400 } });
  const app = await brands.apply(owner.id, { kind: 'BRAND', brandName: 'Тест', legalForm: 'PERSON', contactName: 'Имя', email: 'a@b.by', links: [], description: 'Шьём одежду в Минске с 2020 года', logoMediaId: logo.id } as Any);
  await brands.review(other.id, app.id, true, null);
  const updated = await users.updateMe(owner.id, UpdateMeDto.parse({ brandName: ' Весна ', username: 'spring_brand' }));
  assert.equal(updated.brandName, 'Весна');
  assert.equal(updated.username, 'spring_brand');
  assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).avatarId, logo.id);
  await rejects(looks.create(owner.id, { ...dto, listingIds: [a.id, c.id] }), 400);
  const created = await looks.create(owner.id, dto);
  assert.equal(created.isCollection, true);
  assert.equal((await looks.byUser(updated.username)).items[0].id, created.id);
  assert.equal((await looks.mine(owner.id)).items.length, 0);
  await rejects(looks.addItem(owner.id, created.id, c.id), 400);
  await rejects(looks.update(owner.id, created.id, { ...dto, listingIds: [a.id, c.id] }), 400);
  await looks.update(owner.id, created.id, { ...dto, listingIds: [b.id, a.id] });
  assert.equal((await looks.one(created.id)).items[0].id, b.id);
  await looks.remove(owner.id, created.id);
  await rejects(looks.one(created.id), 404);
});

test('home serves a compact brand row and consistent pages', async () => {
  const seller = await user({ brandVerifiedAt: new Date(), brandName: 'Showcase' });
  for (let i = 0; i < 6; i++) await listing(seller.id, { market: 'CATALOG', liftedAt: new Date(1900000000000 + i * 1000) });
  const compact = await listings.home(undefined, true);
  assert.ok(compact.brands.some(b => b.username === seller.username));
  assert.deepEqual(compact.categories, []);
  const first = await listings.feed('new', 0, 3, undefined, 'brands');
  const next = await listings.feed('new', 3, 3, undefined, 'brands');
  const together = await listings.feed('new', 0, 6, undefined, 'brands');
  assert.equal(first.total, together.total);
  assert.equal(next.items.length, 3);
  assert.deepEqual([...first.items, ...next.items].map(c => c.id), together.items.map(c => c.id));
});

test('resale wardrobes and related cards preserve visibility and per-viewer flags', async () => {
  const seller = await user();
  const buyer = await user();
  const other = await user();
  const source = await listing(seller.id, { market: 'RESALE', category: 'coats' });
  const sibling = await listing(seller.id, { market: 'RESALE', category: 'coats' });
  const match = await listing(other.id, { market: 'RESALE', category: 'coats' });
  const hidden = await listing(other.id, { market: 'RESALE', category: 'coats', status: 'HIDDEN' });
  await prisma.follow.create({ data: { followerId: buyer.id, sellerId: seller.id } });
  await prisma.favorite.create({ data: { userId: buyer.id, listingId: match.id } });
  await prisma.cartItem.create({ data: { userId: buyer.id, listingId: source.id } });
  const wardrobes = await listings.wardrobes(0, 12, undefined, buyer.id);
  const wardrobe = wardrobes.items.find(w => w.id === seller.id);
  assert.equal(wardrobe?.followers, 1);
  assert.equal(wardrobe?.isFollowing, true);
  assert.equal(wardrobe?.collage.length, 2);
  const detail = await listings.get(source.id, buyer.id, { trackView: false });
  assert.ok(!('unavailable' in detail) && detail.inCart);
  const guest = await listings.get(source.id, undefined, { trackView: false });
  assert.ok(!('unavailable' in guest) && !guest.inCart && !guest.seller.isFollowing);
  const related = await listings.related(source.id, buyer.id);
  assert.ok(related.similar.some(c => c.id === match.id && c.isFavorite));
  assert.ok(!related.similar.some(c => c.id === hidden.id));
  assert.deepEqual(related.fromSeller.map(c => c.id), [sibling.id]);
  const page = await listings.similar(source.id, 0, 1);
  assert.equal(page.total, 2);
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].isFavorite, false);
});

// ---------- classification ----------

describe('catalogue and «Вторичка»', () => {
  test('new listings follow the account regardless of condition', async () => {
    const brand = await user({ brandVerifiedAt: new Date(), brandName: 'B' });
    const person = await user();
    const reseller = await user({ catalogApprovedAt: new Date() });
    const make = async (u: { id: string }, condition: Any) => (await prisma.listing.findUniqueOrThrow({ where: { id: (await listings.create(u.id, { title: 'x', condition }) as Any).id } })).market;
    assert.equal(await make(brand, 'NEW_WITH_TAGS'), 'CATALOG');
    assert.equal(await make(brand, 'GOOD'), 'CATALOG');
    assert.equal(await make(reseller, 'NEW_WITH_TAGS'), 'CATALOG');
    assert.equal(await make(reseller, 'LIKE_NEW'), 'CATALOG');
    assert.equal(await make(person, 'NEW_WITH_TAGS'), 'RESALE');
  });

  test("«Новое» needs the tags answered to be published; tags do not change the section", async () => {
    const reseller = await user({ catalogApprovedAt: new Date() });
    const draft = await listing(reseller.id, { status: 'DRAFT', publishedAt: null, hasTags: null, market: 'CATALOG' });
    await prisma.photo.create({ data: { ownerId: reseller.id, listingId: draft.id, key: 'k2', width: 800, height: 1000, isCover: true, dhash: '1' } });
    await assert.rejects(listings.publish(reseller.id, draft.id), (e: Any) => e?.getResponse?.().fields?.hasTags === 'Укажите, есть ли бирка');
    await listings.update(reseller.id, draft.id, { hasTags: false });
    await listings.publish(reseller.id, draft.id);
    assert.equal(await marketOfRow(draft.id), 'CATALOG');
    await listings.update(reseller.id, draft.id, { hasTags: true });
    assert.equal(await marketOfRow(draft.id), 'CATALOG');
    // Worn: the tags answer is dropped.
    await listings.update(reseller.id, draft.id, { condition: 'GOOD' });
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: draft.id } });
    assert.equal(row.hasTags, null);
    assert.equal(row.market, 'CATALOG');
  });

  test('a draft is classified again when published; a re-shown hidden item keeps its section', async () => {
    const brand = await user({ brandVerifiedAt: new Date() });
    const draft = await listing(brand.id, { status: 'DRAFT', condition: 'GOOD', market: 'CATALOG', publishedAt: null });
    await prisma.photo.create({ data: { ownerId: brand.id, listingId: draft.id, key: 'k', width: 800, height: 1000, isCover: true, dhash: '0' } });
    await listings.publish(brand.id, draft.id);
    assert.equal(await marketOfRow(draft.id), 'CATALOG');
    await listings.hide(brand.id, draft.id);
    await prisma.listing.update({ where: { id: draft.id }, data: { market: 'CATALOG' } });
    await listings.publish(brand.id, draft.id);
    assert.equal(await marketOfRow(draft.id), 'CATALOG');
  });

  test('editing condition keeps brand items in the catalogue', async () => {
    const brand = await user({ brandVerifiedAt: new Date() });
    const a = await listing(brand.id, { market: 'CATALOG' });
    const b = await listing(brand.id, { market: 'CATALOG', marketByAdmin: true });
    await listings.update(brand.id, a.id, { condition: 'GOOD' });
    await listings.update(brand.id, b.id, { condition: 'GOOD' });
    assert.equal(await marketOfRow(a.id), 'CATALOG');
    assert.equal(await marketOfRow(b.id), 'CATALOG');
  });

  test('the category and its full search include a reserved catalogue item', async () => {
    const seller = await user();
    const item = await listing(seller.id, { category: 'outerwear', status: 'RESERVED', condition: 'GOOD', market: 'CATALOG', marketByAdmin: true });
    const category = await new LandingService(prisma).page('c/outerwear');
    const catalogue = category.sections.find((section) => section.market === 'brands')!;
    assert.ok(catalogue.items.some((card) => card.id === item.id && card.condition === 'GOOD'));

    const query = { category: ['outerwear'], market: 'brands', sort: 'new', offset: 0, limit: 48 };
    const full = await listings.search({ ...query, available: '0' } as Any);
    assert.equal(full.total, catalogue.total);
    assert.ok(full.items.some((card) => card.id === item.id));
    const available = await listings.search({ ...query, available: '1' } as Any);
    assert.ok(!available.items.some((card) => card.id === item.id));
  });

  test('search, feed, similar and the item page use the section of the item', async () => {
    const brand = await user({ brandVerifiedAt: new Date() });
    const person = await user();
    const c = await listing(brand.id, { market: 'CATALOG', category: 'jeans' });
    const r = await listing(person.id, { market: 'RESALE', category: 'jeans' });
    const ids = (x: { items: { id: string }[] }) => x.items.map((i) => i.id);
    const q = (market: Any) => ({ category: ['jeans'], available: '1', sort: 'new', offset: 0, limit: 48, market }) as Any;
    assert.ok(ids(await listings.search(q('brands'))).includes(c.id));
    assert.ok(!ids(await listings.search(q('brands'))).includes(r.id));
    assert.ok(ids(await listings.search(q('resale'))).includes(r.id));
    assert.ok(!ids(await listings.search(q('resale'))).includes(c.id));
    assert.ok(!ids(await listings.feed('new', 0, 48, undefined, 'brands')).includes(r.id));
    const similar = await listings.similar(c.id, 0, 48);
    assert.ok(!ids(similar).includes(r.id));
    assert.equal(((await listings.get(r.id, undefined, { trackView: false })) as Any).market, 'resale');
  });
});

describe('admin placement and seller status', () => {
  test('the admin move endpoint is behind AdminGuard and marks the item as the admin choice', async () => {
    assert.ok((Reflect.getMetadata(GUARDS_METADATA, AdminController) as unknown[]).includes(AdminGuard));
    const adminUser = await user({ role: 'ADMIN' });
    const person = await user();
    const item = await listing(person.id);
    await admin.setMarket(adminUser.auth, item.id, { market: 'brands' });
    const row = await prisma.listing.findUniqueOrThrow({ where: { id: item.id } });
    assert.equal(row.market, 'CATALOG');
    assert.equal(row.marketByAdmin, true);
    assert.equal(await prisma.moderationAction.count({ where: { targetId: item.id, action: 'market_brands' } }), 1);
  });

  test('granting and taking away the brand status re-sorts items by the rules but keeps the admin choices', async () => {
    const adminUser = await user({ role: 'ADMIN' });
    const seller = await user();
    const fresh = await listing(seller.id);
    const worn = await listing(seller.id, { condition: 'GOOD' });
    const pinned = await listing(seller.id, { market: 'RESALE', marketByAdmin: true });
    const gone = await listing(seller.id, { status: 'DELETED' });
    const app = await brands.apply(seller.id, { kind: 'BRAND', brandName: 'S', legalForm: 'PERSON', contactName: 'Имя', email: 'a@b.by', links: [], description: 'Шьём одежду в Минске с 2020 года' } as Any);
    await brands.review(adminUser.id, app.id, true, null);
    assert.equal(await marketOfRow(fresh.id), 'CATALOG');
    assert.equal(await marketOfRow(worn.id), 'CATALOG');
    assert.equal(await marketOfRow(pinned.id), 'RESALE');
    assert.equal(await marketOfRow(gone.id), 'RESALE');
    // Reviewing the same application twice is refused.
    await rejects(brands.review(adminUser.id, app.id, true, null), 409);
    await prisma.listing.update({ where: { id: pinned.id }, data: { market: 'CATALOG' } });
    await brands.revoke(adminUser.id, seller.id, null);
    assert.equal(await marketOfRow(fresh.id), 'RESALE');
    assert.equal(await marketOfRow(pinned.id), 'CATALOG');
  });

  test('a reseller asks for the catalogue; after approval all their items go there', async () => {
    const adminUser = await user({ role: 'ADMIN' });
    const reseller = await user();
    const fresh = await listing(reseller.id);
    const worn = await listing(reseller.id, { condition: 'LIKE_NEW' });
    const app = await brands.apply(reseller.id, { kind: 'CATALOG', brandName: 'Shop', legalForm: 'IP', unp: '123456789', contactName: 'Имя', email: 'a@b.by', links: [], description: 'Оригиналы из официальных магазинов, чеки есть' } as Any);
    await rejects(brands.apply(reseller.id, { kind: 'CATALOG', brandName: 'Shop', legalForm: 'PERSON', contactName: 'Имя', email: 'a@b.by', links: [], description: 'ещё одна заявка подряд' } as Any), 409);
    await brands.review(adminUser.id, app.id, true, null);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: reseller.id } });
    assert.ok(u.catalogApprovedAt);
    assert.equal(u.brandVerifiedAt, null);
    assert.equal(await marketOfRow(fresh.id), 'CATALOG');
    assert.equal(await marketOfRow(worn.id), 'CATALOG');
    assert.equal(sent.at(-1)?.type, 'catalog_approved');
  });

  test('a brand application takes only the applicant\'s logo and keeps its documents private', async () => {
    const owner = await user();
    const stranger = await user();
    const otherPhoto = await prisma.photo.create({ data: { ownerId: stranger.id, key: 'k1', width: 400, height: 400 } });
    const ownPhoto = await prisma.photo.create({ data: { ownerId: owner.id, key: 'k2', width: 400, height: 400 } });
    const base = { kind: 'BRAND', brandName: 'S', legalForm: 'PERSON', contactName: 'Имя', email: 'a@b.by', links: [], description: 'Шьём одежду в Минске с 2020 года' };
    await rejects(brands.apply(owner.id, { ...base, logoMediaId: otherPhoto.id } as Any), 400);
    const app = await brands.apply(owner.id, { ...base, logoMediaId: ownPhoto.id } as Any);
    assert.equal(app.logoMediaId, ownPhoto.id);
    // A second application while this one is pending is refused.
    await rejects(brands.apply(owner.id, base as Any), 409);
    const file = (name: string, buffer: Buffer, mimetype = 'application/pdf') => ({ buffer, mimetype, originalname: name, size: buffer.length }) as Any;
    const pdf = Buffer.from('%PDF-1.4\n...');
    // The stored name is the base name only; the key is random and the file is in the private storage.
    const doc = await brands.uploadDocument(owner.id, file('../../свидетельство.pdf', pdf));
    assert.equal(doc.originalName, 'свидетельство.pdf');
    assert.equal(doc.mime, 'application/pdf');
    const stored = await prisma.brandApplicationDocument.findUniqueOrThrow({ where: { id: doc.id } });
    assert.notEqual(stored.storageKey, doc.originalName);
    assert.ok(filesMap.has(stored.storageKey));
    // Content decides the type: a text file called .pdf is refused.
    await rejects(brands.uploadDocument(owner.id, file('fake.pdf', Buffer.from('not a pdf'), 'application/pdf')), 400);
    await rejects(brands.uploadDocument(owner.id, { ...file('large.pdf', pdf), size: 10 * 1024 * 1024 + 1 }), 400);
    await rejects(brands.uploadDocument(owner.id, file('another.pdf', pdf), randomUUID()), 409);
    await rejects(brands.uploadDocument(owner.id, file(doc.originalName, pdf)), 409);
    // The admin download is bound to the application it belongs to.
    assert.equal((await brands.documentForAdmin(app.id, doc.id)).mime, 'application/pdf');
    await rejects(brands.documentForAdmin(randomUUID(), doc.id), 404);
    // No documents without an application that is being reviewed.
    await rejects(brands.uploadDocument((await user()).id, file('a.pdf', pdf)), 409);
    // At most 3 documents per application (PNG and JPG are recognised by their first bytes).
    await brands.uploadDocument(owner.id, file('a.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'image/png'));
    const last = await Promise.allSettled(['a.jpg', 'b.jpg'].map((name) =>
      brands.uploadDocument(owner.id, file(name, Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg'))));
    assert.equal(last.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(await prisma.brandApplicationDocument.count({ where: { applicationId: app.id } }), 3);
    await rejects(brands.uploadDocument(owner.id, file('b.pdf', pdf)), 409);
    await rejects(brands.review(stranger.id, app.id, false, null), 400);
    await brands.review(stranger.id, app.id, false, 'Уточните данные');
    assert.equal(filesMap.has(stored.storageKey), false);
    await rejects(brands.documentForAdmin(app.id, doc.id), 404);
    await rejects(brands.uploadDocument(owner.id, file('c.pdf', pdf)), 409);
  });
});

// ---------- admin rights ----------

describe('admin rights come from the database', () => {
  const jwt = new JwtService({ secret: process.env.JWT_SECRET });
  const ctx = (req: unknown) => ({ switchToHttp: () => ({ getRequest: () => req }) }) as unknown as ExecutionContext;
  const guard = new AdminGuard(jwt, prisma);

  test('an admin with a valid admin session passes', async () => {
    const a = await user({ role: 'ADMIN' });
    const cookie = await jwt.signAsync({ sub: a.id, purpose: 'admin' });
    assert.equal(await guard.canActivate(ctx({ user: { id: a.id, username: a.username, role: 'ADMIN' }, cookies: { ichiba_admin: cookie } })), true);
  });

  test('after the role is taken away, a token that still says ADMIN is refused', async () => {
    const a = await user({ role: 'ADMIN' });
    const cookie = await jwt.signAsync({ sub: a.id, purpose: 'admin' });
    const stale = { user: { id: a.id, username: a.username, role: 'ADMIN' }, cookies: { ichiba_admin: cookie } };
    await adminData.editUser({ id: randomUUID(), username: 'root', role: 'ADMIN' }, a.id, { role: 'USER' });
    await rejects(guard.canActivate(ctx(stale)), 403);
  });

  test('a blocked admin is refused too; no admin session cookie is refused', async () => {
    const a = await user({ role: 'ADMIN', blockedAt: new Date() });
    const cookie = await jwt.signAsync({ sub: a.id, purpose: 'admin' });
    await rejects(guard.canActivate(ctx({ user: { id: a.id, role: 'ADMIN' }, cookies: { ichiba_admin: cookie } })), 403);
    const b = await user({ role: 'ADMIN' });
    await rejects(guard.canActivate(ctx({ user: { id: b.id, role: 'ADMIN' }, cookies: {} })), 401);
  });

  test('disputes and the database tools are admin-only', () => {
    for (const c of [AdminDisputesController, AdminDataController, AdminBrandApplicationsController]) assert.ok((Reflect.getMetadata(GUARDS_METADATA, c) as unknown[]).includes(AdminGuard));
  });
});

// ---------- blocking ----------

describe('blocking and unblocking a user', () => {
  test('unblock brings back only what the block hid; individual decisions stay', async () => {
    const adminUser = await user({ role: 'ADMIN' });
    const buyer = await user();
    const seller = await user();
    const onSale = await listing(seller.id);
    const later = await listing(seller.id);
    const selfHidden = await listing(seller.id, { status: 'HIDDEN' });
    const deleted = await listing(seller.id, { status: 'DELETED' });
    const sold = await listing(seller.id, { status: 'SOLD' });
    const auctioned = await listing(seller.id, { saleType: 'AUCTION', auctionHours: 24 });
    const auction = await prisma.auction.create({ data: { listingId: auctioned.id, startPrice: 100, step: 5, endsAt: new Date(Date.now() + 3600_000) } });
    await prisma.bid.create({ data: { auctionId: auction.id, bidderId: buyer.id, amount: 110 } });
    const offer = await prisma.offer.create({ data: { listingId: onSale.id, buyerId: buyer.id, sellerId: seller.id, round: 1, amount: 80, from: 'BUYER', expiresAt: new Date(Date.now() + 3600_000) } });

    await adminData.blockUser(adminUser.auth, seller.id, { reason: 'тест' });
    for (const l of [onSale, later, auctioned]) {
      const row = await prisma.listing.findUniqueOrThrow({ where: { id: l.id } });
      assert.equal(row.status, 'HIDDEN');
      assert.equal(row.hiddenByBlock, true);
    }
    assert.equal((await prisma.offer.findUniqueOrThrow({ where: { id: offer.id } })).status, 'CANCELLED');
    assert.equal((await prisma.auction.findUniqueOrThrow({ where: { id: auction.id } })).status, 'CANCELLED');
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: auctioned.id } })).saleType, 'FIXED');
    assert.equal((await prisma.listing.findUniqueOrThrow({ where: { id: selfHidden.id } })).hiddenByBlock, false);

    // While blocked, a moderator blocks one of the hidden items for its own reason.
    await prisma.listing.update({ where: { id: later.id }, data: { status: 'BLOCKED', blockedReason: 'подделка' } });

    const res = await adminData.unblockUser(adminUser.auth, seller.id);
    assert.equal(res.restored, 2);
    assert.equal(await statusOf(onSale.id), 'PUBLISHED');
    assert.equal(await statusOf(auctioned.id), 'PUBLISHED');
    assert.equal(await statusOf(later.id), 'BLOCKED');
    assert.equal(await statusOf(selfHidden.id), 'HIDDEN');
    assert.equal(await statusOf(deleted.id), 'DELETED');
    assert.equal(await statusOf(sold.id), 'SOLD');
    assert.equal(await prisma.listing.count({ where: { sellerId: seller.id, hiddenByBlock: true } }), 0);
  });

  test('items of an account an admin also hid wait for «Показать объявления»', async () => {
    const adminUser = await user({ role: 'ADMIN' });
    const seller = await user();
    const item = await listing(seller.id);
    await adminData.blockUser(adminUser.auth, seller.id, { reason: 'тест' });
    await adminData.hideListings(adminUser.auth, seller.id);
    // Shown while still blocked: nothing goes on sale yet.
    await adminData.showListings(adminUser.auth, seller.id);
    assert.equal(await statusOf(item.id), 'HIDDEN');
    await adminData.hideListings(adminUser.auth, seller.id);
    await adminData.unblockUser(adminUser.auth, seller.id);
    assert.equal(await statusOf(item.id), 'HIDDEN');
    await adminData.showListings(adminUser.auth, seller.id);
    assert.equal(await statusOf(item.id), 'PUBLISHED');
  });

  test('blocking one item cancels its pending offers and running auction', async () => {
    const adminUser = await user({ role: 'ADMIN' });
    const buyer = await user();
    const seller = await user();
    const item = await listing(seller.id, { saleType: 'AUCTION', auctionHours: 24 });
    const auction = await prisma.auction.create({ data: { listingId: item.id, startPrice: 100, step: 5, endsAt: new Date(Date.now() + 3600_000) } });
    const offer = await prisma.offer.create({ data: { listingId: item.id, buyerId: buyer.id, sellerId: seller.id, round: 1, amount: 80, from: 'BUYER', expiresAt: new Date(Date.now() + 3600_000) } });
    await admin.block(adminUser.auth, item.id, { reason: 'тестовая причина' });
    assert.equal(await statusOf(item.id), 'BLOCKED');
    assert.equal((await prisma.auction.findUniqueOrThrow({ where: { id: auction.id } })).status, 'CANCELLED');
    assert.equal((await prisma.offer.findUniqueOrThrow({ where: { id: offer.id } })).status, 'CANCELLED');
  });
});

// ---------- deals ----------

describe('deals with a picked size', () => {
  test('a request for a size the seller took off can no longer be accepted', async () => {
    const buyer = await user();
    const seller = await user();
    const item = await listing(seller.id, { sizes: ['S', 'M'], sizeValue: 'S' });
    const forM = await requests.create(buyer.id, { listingIds: [item.id], source: 'BUY', sizes: { [item.id]: 'M' }, deliveryMethod: 'IN_PERSON' });
    await prisma.listing.update({ where: { id: item.id }, data: { sizes: ['S'] } });
    await rejects(requests.accept(seller.id, forM.id), 409);
    assert.equal((await prisma.buyRequest.findUniqueOrThrow({ where: { id: forM.id } })).status, 'PENDING_SELLER');
  });

  test('a size still in stock is accepted and the listing stays on sale for the other sizes', async () => {
    const buyer = await user();
    const seller = await user();
    const item = await listing(seller.id, { sizes: ['S', 'M'], sizeValue: 'S' });
    const forS = await requests.create(buyer.id, { listingIds: [item.id], source: 'BUY', sizes: { [item.id]: 'S' }, deliveryMethod: 'IN_PERSON' });
    const res = (await requests.accept(seller.id, forS.id)) as Any;
    assert.equal(res.status, 'WAITING_HANDOVER');
    assert.equal(await statusOf(item.id), 'PUBLISHED');
  });

  test('an accepted offer for a removed size does not become a deal; for a size in stock it does', async () => {
    const buyer = await user();
    const seller = await user();
    const item = await listing(seller.id, { sizes: ['S', 'M'], sizeValue: 'S' });
    const offer = { listingId: item.id, buyerId: buyer.id, sellerId: seller.id, amount: 80, acceptedBy: seller.id };
    await rejects(prisma.$transaction((tx) => requests.createFromOffer(tx, { ...offer, size: 'L' })), 409);
    const deal = await prisma.$transaction((tx) => requests.createFromOffer(tx, { ...offer, size: 'M' }));
    assert.equal(deal.status, 'ACCEPTED');
  });

  test('owner stock controls handle stale clicks, zero and unlimited items', async () => {
    const seller = await user();
    const item = await listing(seller.id, {multipleItems:true, stockQuantity:1});
    await listings.update(seller.id, item.id, {stockQuantity:2, expectedStock:1});
    await rejects(listings.update(seller.id, item.id, {stockQuantity:3, expectedStock:1}),409);
    await listings.update(seller.id, item.id, {stockQuantity:0, expectedStock:2});
    assert.equal(await statusOf(item.id), 'SOLD');
    const unlimited = await listing(seller.id, {multipleItems:true});
    const buyer = await user();
    const r = await requests.create(buyer.id, {listingIds:[unlimited.id], source:'BUY', deliveryMethod:'IN_PERSON'});
    await requests.accept(seller.id, r.id);
    await requests.handedOver(seller.id, r.id);
    await requests.received(buyer.id, r.id);
    assert.equal(await statusOf(unlimited.id), 'PUBLISHED');
  });

  test('finite stock changes only on successful completion and never oversells', async () => {
    const seller = await user();
    const item = await listing(seller.id, { multipleItems: true, stockQuantity: 2 });
    const order = async () => {
      const buyer = await user();
      const r = await requests.create(buyer.id, { listingIds: [item.id], source: 'BUY', deliveryMethod: 'IN_PERSON' });
      return { buyer, id: r.id };
    };
    const left = async () => (await prisma.listing.findUniqueOrThrow({where:{id:item.id}})).stockQuantity;
    const a = await order(), b = await order(), c = await order();
    await requests.accept(seller.id, a.id);
    await requests.accept(seller.id, b.id);
    await rejects(requests.accept(seller.id, c.id), 409);
    assert.equal(await left(), 2);
    await requests.cancel(a.buyer.id, a.id);
    assert.equal(await left(), 2);
    await requests.accept(seller.id, c.id);
    await requests.handedOver(seller.id, b.id);
    await requests.received(b.buyer.id, b.id);
    assert.equal(await left(), 1);
    assert.equal(await statusOf(item.id), 'PUBLISHED');
    await requests.handedOver(seller.id, c.id);
    await requests.received(c.buyer.id, c.id);
    assert.equal(await left(), 0);
    assert.equal(await statusOf(item.id), 'SOLD');
  });

  test('one ready piece accepts competing requests but only one confirmed buyer', async () => {
    const buyer = await user();
    const seller = await user();
    const item = await listing(seller.id);
    const r = await requests.create(buyer.id, { listingIds: [item.id], source: 'BUY', deliveryMethod: 'IN_PERSON' });
    await requests.accept(seller.id, r.id);
    assert.equal(await statusOf(item.id), 'PUBLISHED');
    const other = await requests.create((await user()).id, { listingIds: [item.id], source: 'BUY', deliveryMethod: 'IN_PERSON' });
    await rejects(requests.accept(seller.id, other.id), 409);
    await requests.cancel(buyer.id, r.id);
    await requests.accept(seller.id, other.id);
    const negotiable = await listing(seller.id, { price: null, priceNegotiable: true });
    await rejects(requests.create(buyer.id, { listingIds: [negotiable.id], source: 'BUY', deliveryMethod: 'IN_PERSON' }), 400);
  });
});

describe('made to measure', () => {
  const BODY = { height: 172, chest: 90, waist: 72, hips: 98, footLength: 25 };
  async function brandWith(over: Record<string, unknown> = {}) {
    const seller = await user({ brandVerifiedAt: new Date(), brandName: 'Ателье' });
    return { seller, item: await listing(seller.id, { madeToMeasure: true, madeToMeasureDays: 14, market: 'CATALOG', ...over }) };
  }
  const sew = (buyerId: string, listingId: string) => requests.create(buyerId, { listingIds: [listingId], source: 'BUY', deliveryMethod: 'IN_PERSON', madeToMeasure: true });

  test('only a brand can mark a model as sewn to measure', async () => {
    const brand = await user({ brandVerifiedAt: new Date() });
    const person = await user();
    const a = (await listings.create(brand.id, { title: 'Пальто', madeToMeasure: true, madeToMeasureDays: 10 })) as Any;
    const b = (await listings.create(person.id, { title: 'Пальто', madeToMeasure: true, madeToMeasureDays: 10 })) as Any;
    const row = (id: string) => prisma.listing.findUniqueOrThrow({ where: { id } });
    assert.deepEqual([(await row(a.id)).madeToMeasure, (await row(a.id)).madeToMeasureDays], [true, 10]);
    assert.deepEqual([(await row(b.id)).madeToMeasure, (await row(b.id)).madeToMeasureDays], [false, null]);
  });

  test('the order carries the buyer’s measurements, and needs them', async () => {
    const { seller, item } = await brandWith();
    const bare = await user();
    await assert.rejects(sew(bare.id, item.id), (e: Any) => e?.getResponse?.().code === 'NO_MEASUREMENTS');
    const buyer = await user({ bodyMeasurements: BODY });
    const deal = (await sew(buyer.id, item.id)) as Any;
    assert.deepEqual(deal.items[0].sewnTo, { height: 172, chest: 90, waist: 72, hips: 98 });
    assert.equal(deal.items[0].size, null);
    assert.ok(sent.some((s) => s.to === seller.id && s.type === 'request_new' && (s.payload as Any).sewn === true));
  });

  test('a model that isn’t sewn to measure, or a seller who lost the brand status, refuses it', async () => {
    const buyer = await user({ bodyMeasurements: BODY });
    const plain = await listing((await user({ brandVerifiedAt: new Date() })).id);
    await assert.rejects(sew(buyer.id, plain.id), (e: Any) => e?.getResponse?.().code === 'NOT_SEWN');
    const { seller, item } = await brandWith();
    await prisma.user.update({ where: { id: seller.id }, data: { brandVerifiedAt: null } });
    await assert.rejects(sew(buyer.id, item.id), (e: Any) => e?.getResponse?.().code === 'NOT_SEWN');
  });

  test('sewing never reserves or sells the model; a reserved ready piece can still be ordered sewn', async () => {
    const { seller, item } = await brandWith();
    const ready = await requests.create((await user()).id, { listingIds: [item.id], source: 'BUY', deliveryMethod: 'IN_PERSON' });
    await requests.accept(seller.id, ready.id);
    assert.equal(await statusOf(item.id), 'PUBLISHED');
    const buyer = await user({ bodyMeasurements: BODY });
    const order = (await sew(buyer.id, item.id)) as Any;
    await requests.accept(seller.id, order.id);
    await requests.handedOver(seller.id, order.id);
    await requests.received(buyer.id, order.id);
    assert.equal((await prisma.buyRequest.findUniqueOrThrow({ where: { id: order.id } })).status, 'COMPLETED');
    // Still the ready piece's reservation, not sold by the sewn order.
    assert.equal(await statusOf(item.id), 'PUBLISHED');
    // Cancelling the ready deal frees the piece; the sewn order had no say in it.
    await requests.cancel(seller.id, ready.id, 'передумали');
    assert.equal(await statusOf(item.id), 'PUBLISHED');
  });

  test('a multi-size model sewn to measure needs no size', async () => {
    const { item } = await brandWith({ sizes: ['S', 'M'], sizeValue: 'S' });
    const deal = (await sew((await user({ bodyMeasurements: { chest: 88 } })).id, item.id)) as Any;
    assert.deepEqual(deal.items[0].sewnTo, { chest: 88 });
  });
});

// ---------- disputes ----------

describe('dispute resolution', () => {
  async function disputed(opts: { shipped?: boolean } = {}) {
    const buyer = await user();
    const seller = await user();
    const item = await listing(seller.id);
    const r = await requests.create(buyer.id, { listingIds: [item.id], source: 'BUY', deliveryMethod: 'IN_PERSON' });
    await requests.accept(seller.id, r.id);
    if (opts.shipped) await requests.handedOver(seller.id, r.id);
    await requests.dispute(buyer.id, r.id, 'Вещь не соответствует описанию');
    return { buyer, seller, item, r };
  }
  const adminP = () => user({ role: 'ADMIN' });

  test('complete: the deal is done once, the item sold; a repeat changes nothing', async () => {
    const a = await adminP();
    const { r, item, buyer, seller } = await disputed({ shipped: true });
    await disputes.resolve(a.id, r.id, 'complete', 'Покупатель получил вещь');
    const deal = await prisma.buyRequest.findUniqueOrThrow({ where: { id: r.id }, include: { events: true } });
    assert.equal(deal.status, 'COMPLETED');
    assert.equal(await statusOf(item.id), 'SOLD');
    const events = deal.events.length;
    await rejects(disputes.resolve(a.id, r.id, 'complete', 'ещё раз'), 409);
    await rejects(disputes.resolve(a.id, r.id, 'cancel', 'передумали'), 409);
    assert.equal(await prisma.buyRequestEvent.count({ where: { requestId: r.id } }), events);
    assert.equal(await prisma.moderationAction.count({ where: { targetId: r.id } }), 1);
    const told = sent.find((s) => s.type === 'dispute_resolved');
    assert.deepEqual([...(told!.to as string[])].sort(), [buyer.id, seller.id].sort());
  });

  test('cancel before handover: the item goes back on sale', async () => {
    const a = await adminP();
    const { r, item } = await disputed();
    const res = await disputes.resolve(a.id, r.id, 'cancel', 'Продавец не передал вещь');
    assert.equal((await prisma.buyRequest.findUniqueOrThrow({ where: { id: r.id } })).status, 'CANCELLED');
    assert.equal(await statusOf(item.id), 'PUBLISHED');
    assert.deepEqual(res.released, []);
  });

  test('cancel after handover: the item is with the buyer, so it is hidden, not put on sale', async () => {
    const a = await adminP();
    const { r, item } = await disputed({ shipped: true });
    await disputes.resolve(a.id, r.id, 'cancel', 'Возврат вещи продавцу');
    assert.equal(await statusOf(item.id), 'HIDDEN');
  });

  test('cancel never frees an item another live deal holds', async () => {
    const a = await adminP();
    const { r, item, seller } = await disputed();
    const other = await prisma.buyRequest.create({
      data: { buyerId: (await user()).id, sellerId: seller.id, priceTotal: 100, deliveryMethod: 'IN_PERSON', status: 'WAITING_HANDOVER', items: { create: [{ listingId: item.id, price: 100 }] } },
    });
    await disputes.resolve(a.id, r.id, 'cancel', 'Отмена');
    assert.equal(await statusOf(item.id), 'PUBLISHED');
    assert.ok(other.id);
  });

  test('keep: nothing changes but the note is in the history and the log', async () => {
    const a = await adminP();
    const { r, item } = await disputed();
    await disputes.resolve(a.id, r.id, 'keep', 'Ждём фото от покупателя');
    assert.equal((await prisma.buyRequest.findUniqueOrThrow({ where: { id: r.id } })).status, 'DISPUTED');
    assert.equal(await statusOf(item.id), 'PUBLISHED');
    assert.equal(await prisma.buyRequestEvent.count({ where: { requestId: r.id, reason: { contains: 'Ждём фото' } } }), 1);
    assert.equal(await prisma.moderationAction.count({ where: { targetId: r.id, action: 'dispute_keep' } }), 1);
    const list = await disputes.list('open');
    const row = list.items.find((x) => x.id === r.id)!;
    assert.equal(row.dispute?.by, 'buyer');
    assert.equal(row.decisions[0].action, 'keep');
  });
});

// ---------- what buyers see ----------

describe('unavailable items are not offered as available', () => {
  test('cart preview, favorites and swipe skip drafts and blocked items', async () => {
    const buyer = await user();
    const seller = await user();
    const ok = await listing(seller.id);
    const draft = await listing(seller.id, { status: 'DRAFT' });
    const blocked = await listing(seller.id, { status: 'BLOCKED' });
    const hidden = await listing(seller.id, { status: 'HIDDEN' });
    const preview = await cart.preview({ items: [ok, draft, blocked].map((l) => ({ listingId: l.id })) });
    const inCart = preview.groups.flatMap((g) => g.items.map((i) => i.id));
    assert.deepEqual(inCart, [ok.id]);
    await prisma.favorite.createMany({ data: [ok, blocked].map((l) => ({ userId: buyer.id, listingId: l.id })) });
    const favs = await favorites.list(buyer.auth, 'recent');
    assert.deepEqual(favs.items.map((i) => i.id), [ok.id]);
    await rejects(swipe.swipe(buyer.auth, { listingId: hidden.id, direction: 'right', context: 'swipe_mode' }), 404);
    await rejects(swipe.swipe(buyer.auth, { listingId: randomUUID(), direction: 'right', context: 'swipe_mode' }), 404);
    assert.equal(await prisma.favorite.count({ where: { userId: buyer.id, listingId: hidden.id } }), 0);
  });
});

test('seller catalog — preview, rollback, repeat and own draft updates', async () => {
  const { SellerCatalogController } = await import('../../src/listings/seller-catalog.controller.js');
  const c = new SellerCatalogController(prisma);
  const a = await user(), b = await user({brandVerifiedAt:new Date()});
  const rows = [{line:2,title:'Футболка из хлопка',sku:'007',category:'Футболки',price:'65',size:'S|M',condition:'Хорошее',color:'Чёрный',material:'Хлопок'}, {line:3,title:'Пальто'}, {line:4,title:'Сумка',price:'-5'}];
  const run = (data:Any, who=a): Promise<Any> => c.run(who.auth,JSON.stringify(data));
  const {token,preview}=await run({rows});
  assert.equal(preview[0].action,'create',JSON.stringify(preview));
  assert.ok(preview[2].problem);
  assert.equal((await c.export(a.auth)).rows.length,0);
  await rejects(run({rows,confirm:token,covers:{3:randomUUID()}}),409);
  assert.equal((await c.export(a.auth)).rows.length,0);
  const {saved}=await run({rows,confirm:token});
  assert.equal(saved.length,2);
  assert.match(saved[0].id,/^\d+$/);
  await rejects(run({rows,confirm:token}),409);
  const {status,cover,...item}=(await c.export(a.auth)).rows.find(x=>x.article===saved[0].id)!;
  assert.equal(status,'DRAFT');
  const full = {line:2,...Object.fromEntries(Object.entries(item).map(([k,v])=>[k,String(v??'')]))};
  assert.equal((await run({rows:[full]})).preview[0].skip,'Без изменений');
  assert.ok((await run({rows:[{...full,article:''}]})).preview[0].problem);
  const changes=[{line:2,article:item.article,version:item.version,sku:item.sku,price:'78'}];
  assert.ok((await run({rows:changes},b)).preview[0].problem);
  const update=await run({rows:changes});
  assert.equal(update.preview[0].action,'update');
  await run({rows:changes,confirm:update.token});
  assert.equal((await prisma.listing.findUniqueOrThrow({where:{id:item.article}})).price,78);
  assert.ok((await run({rows:changes})).preview[0].problem);
  await prisma.listing.update({where:{id:item.article},data:{status:'PUBLISHED'}});
  assert.equal((await run({rows:changes})).preview[0].skip,'Защищено от изменений');
  assert.equal((await run({rows},b)).market,'CATALOG');
});

test('owner wardrobe filters combine status, search and attributes without exposing private items', async () => {
  const seller = await user();
  const visitor = await user();
  await listing(seller.id);
  const reserved = await listing(seller.id,{status:'RESERVED',brand:'Nike',price:72,sizes:['M','XL']});
  await listing(seller.id,{status:'DRAFT',sellerSku:'ABC-12'});
  await listing(seller.id,{status:'HIDDEN'});
  const own = await listings.wardrobe(seller.username,seller.id,'all','new',0,{state:'RESERVED',brand:'nike',min:70,max:80,size:'XL',term:reserved.id});
  assert.deepEqual(own.items.map(x=>x.id),[reserved.id]);
  assert.equal(own.drafts.length,0);
  const drafts = await listings.wardrobe(seller.username,seller.id,'all','new',0,{term:'ABC-12'});
  assert.equal(drafts.drafts.length,1);
  assert.equal(drafts.items.length,0);
  const filtered = await listings.wardrobe(seller.username,visitor.id,'all','new',0,{state:'RESERVED',brand:'nike',min:70,max:80,size:'XL'});
  assert.deepEqual(filtered.items.map(x=>x.id),[reserved.id]);
  const anonymous = await listings.wardrobe(seller.username,undefined,'all','new',0,{max:71});
  assert.ok(!anonymous.items.some(x=>x.id===reserved.id));
  const internal = await listings.wardrobe(seller.username,undefined,'all','new',0,{term:'ABC-12',state:'DRAFT'});
  assert.equal(internal.items.length + internal.drafts.length,0);
  const other = await listings.wardrobe(seller.username,visitor.id,'all','new',0,{state:'HIDDEN'});
  assert.equal(other.items.length,2);
  assert.equal(other.drafts.length,0);
});

test('bulk wardrobe actions respect ownership, reservations and stale status', async () => {
  const seller = await user(), other = await user();
  const visible = await listing(seller.id), reserved = await listing(seller.id,{status:'RESERVED'});
  const foreign = await listing(other.id), draft = await listing(seller.id,{status:'DRAFT'});
  const results = await listings.bulk(seller.id,'hide',[visible,foreign,{...reserved,status:'PUBLISHED'}]);
  assert.deepEqual(results.map(r=>!!r.error),[false,true,true]);
  assert.equal(await statusOf(visible.id),'HIDDEN');
  assert.equal(await statusOf(foreign.id),'PUBLISHED');
  const removed = await listings.bulk(seller.id,'delete',[visible,draft,{...reserved,status:'PUBLISHED'}]);
  assert.deepEqual(removed.map(r=>!!r.error),[true,false,true]);
  assert.equal(await statusOf(draft.id),'DELETED');
  assert.equal(await statusOf(reserved.id),'RESERVED');
  const sale = await listing(seller.id);
  await listings.bulk(seller.id,'sold',[sale]);
  assert.equal(await statusOf(sale.id),'SOLD');
});

test('brand visits count distinct sessions per channel and expire by Minsk day', async () => {
  const { recordBrandVisit } = await import('../../src/activity/brand-presence.js');
  const { AdminActivityController } = await import('../../src/activity/admin-activity.controller.js');
  const admin = new AdminActivityController(prisma);
  const a = await user({brandVerifiedAt:new Date()}), other = await user();
  await recordBrandVisit(prisma,other.id,'web');
  assert.equal(await prisma.brandPresence.count({where:{userId:other.id}}),0);
  await Promise.all([1,2,3].map(()=>recordBrandVisit(prisma,a.id,'web')));
  await recordBrandVisit(prisma,a.id,'bot');
  const get = async () => (await admin.brands('recent',1)).items.find(b=>b.id===a.id)!;
  const first = await get();
  assert.equal(first.webVisits,1);
  assert.equal(first.botVisits,1);
  assert.ok(first.webAt && first.botAt);
  const where = {userId_channel:{userId:a.id,channel:'web'}};
  await prisma.brandPresence.update({where,data:{lastAt:new Date(Date.now()-31*60000)}});
  await recordBrandVisit(prisma,a.id,'web');
  assert.equal((await get()).webVisits,2);
  await prisma.brandPresence.update({where,data:{days:{'2001-01-01':25}}});
  assert.equal((await get()).webVisits,0);
  assert.equal((await get()).botVisits,1);
});
