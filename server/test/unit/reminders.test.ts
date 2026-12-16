import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OffersService } from '../../src/offers/offers.js';
import { RequestsService } from '../../src/requests/requests.service.js';

const H = 3600_000;
const REQ = '11111111-2222-4333-8444-555555555555';
const OFFER = '22222222-2222-4333-8444-555555555555';
const LISTING = '33333333-2222-4333-8444-555555555555';
const SELLER = 'seller-1';
const BUYER = 'buyer-1';

type ReqRow = {
  id: string;
  sellerId: string;
  status: string;
  source: string;
  expiresAt: Date;
  reminded24At: Date | null;
  reminded6At: Date | null;
  items: Array<{ listing: { title: string } }>;
};

function requestStore(rows: ReqRow[]) {
  const sent: Array<{ user: string; type: string; payload: Record<string, unknown> }> = [];
  const prisma = {
    buyRequest: {
      findMany: async (q: { where: Record<string, unknown> }) => {
        const w = q.where;
        return rows.filter((r) => {
          if (w.status && r.status !== w.status) return false;
          if (w.expiresAt) {
            const e = w.expiresAt as { gt?: Date; lt?: Date; lte?: Date };
            if (e.gt && !(r.expiresAt > e.gt)) return false;
            if (e.lt && !(r.expiresAt < e.lt)) return false;
            if (e.lte && !(r.expiresAt <= e.lte)) return false;
          }
          return true;
        });
      },
      updateMany: async (q: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const r of rows as unknown as Array<Record<string, unknown>>) {
          const w = q.where;
          if (w.id && r.id !== w.id) continue;
          if (w.status && r.status !== w.status) continue;
          if ('reminded24At' in w && w.reminded24At === null && r.reminded24At !== null) continue;
          if ('reminded6At' in w && w.reminded6At === null && r.reminded6At !== null) continue;
          Object.assign(r, q.data);
          count++;
        }
        return { count };
      },
    },
    buyRequestEvent: { create: async () => ({}) },
    $transaction: async () => null,
  };
  const notifications = { notify: async (user: string, type: string, payload: Record<string, unknown>) => void sent.push({ user, type, payload }) };
  const svc = new RequestsService(prisma as never, {} as never, notifications as never, {} as never, {} as never, {} as never, { client: null } as never);
  const sweep = () => (svc as unknown as { sweepNow: () => Promise<void> }).sweepNow();
  return { rows, sent, sweep };
}

test('a request waiting for an answer reminds the seller once at 24 h and once at 6 h', async () => {
  const now = Date.now();
  const soon = requestStore([
    { id: REQ, sellerId: SELLER, status: 'PENDING_SELLER', source: 'BUY', expiresAt: new Date(now + 20 * H), reminded24At: null, reminded6At: null, items: [{ listing: { title: 'Плащ' } }] },
  ]);
  await soon.sweep();
  assert.deepEqual(soon.sent, [{ user: SELLER, type: 'request_reminder', payload: { requestId: REQ, title: 'Плащ', hours: 24 } }]);
  assert.ok(soon.rows[0].reminded24At instanceof Date, 'marked in the database');
  assert.equal(soon.rows[0].reminded6At, null);
  await soon.sweep();
  assert.equal(soon.sent.length, 1, 'never sent twice');

  soon.rows[0].expiresAt = new Date(Date.now() + 5 * H);
  await soon.sweep();
  assert.equal(soon.sent.length, 2);
  assert.equal(soon.sent[1].payload.hours, 6);
  assert.ok(soon.rows[0].reminded6At instanceof Date);
  await soon.sweep();
  assert.equal(soon.sent.length, 2, 'the 6 h reminder is not repeated either');
});

test('a request that was already answered, expired or far away gets no reminder', async () => {
  const now = Date.now();
  const store = requestStore([
    { id: 'answered', sellerId: SELLER, status: 'WAITING_HANDOVER', source: 'BUY', expiresAt: new Date(now + 20 * H), reminded24At: null, reminded6At: null, items: [] },
    { id: 'expired', sellerId: SELLER, status: 'PENDING_SELLER', source: 'BUY', expiresAt: new Date(now - H), reminded24At: null, reminded6At: null, items: [] },
    { id: 'far', sellerId: SELLER, status: 'PENDING_SELLER', source: 'BUY', expiresAt: new Date(now + 40 * H), reminded24At: null, reminded6At: null, items: [] },
  ]);
  await store.sweep();
  assert.deepEqual(store.sent, []);
});

type OfferRow = {
  id: string;
  listingId: string;
  buyerId: string;
  sellerId: string;
  status: string;
  from: string;
  amount: number;
  expiresAt: Date;
  reminded24At: Date | null;
  reminded6At: Date | null;
  listing: { title: string };
};

function offerStore(rows: OfferRow[]) {
  const sent: Array<{ user: string; type: string; payload: Record<string, unknown> }> = [];
  const prisma = {
    offer: {
      findMany: async (q: { where: Record<string, unknown> }) => {
        const w = q.where;
        return rows.filter((o) => {
          if (w.status && o.status !== w.status) return false;
          if (w.expiresAt) {
            const e = w.expiresAt as { gt?: Date; lt?: Date; lte?: Date };
            if (e.gt && !(o.expiresAt > e.gt)) return false;
            if (e.lt && !(o.expiresAt < e.lt)) return false;
            if (e.lte && !(o.expiresAt <= e.lte)) return false;
          }
          return true;
        });
      },
      updateMany: async (q: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const o of rows as unknown as Array<Record<string, unknown>>) {
          const w = q.where;
          if (w.id && o.id !== w.id) continue;
          if (w.status && o.status !== w.status) continue;
          if ('reminded24At' in w && w.reminded24At === null && o.reminded24At !== null) continue;
          if ('reminded6At' in w && w.reminded6At === null && o.reminded6At !== null) continue;
          Object.assign(o, q.data);
          count++;
        }
        return { count };
      },
    },
  };
  const notifications = { notify: async (user: string, type: string, payload: Record<string, unknown>) => void sent.push({ user, type, payload }) };
  const svc = new OffersService(prisma as never, notifications as never, {} as never, {} as never, {} as never, { client: null } as never, {} as never);
  return { rows, sent, expire: () => svc.expire() };
}

test('a pending offer reminds the side that must answer once at 24 h and once at 6 h', async () => {
  const now = Date.now();
  const store = offerStore([
    { id: OFFER, listingId: LISTING, buyerId: BUYER, sellerId: SELLER, status: 'PENDING', from: 'BUYER', amount: 90, expiresAt: new Date(now + 20 * H), reminded24At: null, reminded6At: null, listing: { title: 'Плащ' } },
    { id: 'answered', listingId: LISTING, buyerId: BUYER, sellerId: SELLER, status: 'ACCEPTED', from: 'BUYER', amount: 90, expiresAt: new Date(now + 20 * H), reminded24At: null, reminded6At: null, listing: { title: 'Плащ' } },
    { id: 'far', listingId: LISTING, buyerId: BUYER, sellerId: SELLER, status: 'PENDING', from: 'SELLER', amount: 80, expiresAt: new Date(now + 40 * H), reminded24At: null, reminded6At: null, listing: { title: 'Плащ' } },
  ]);
  await store.expire();
  assert.deepEqual(store.sent, [{ user: SELLER, type: 'offer_reminder', payload: { offerId: OFFER, listingId: LISTING, title: 'Плащ', amount: 90, hours: 24 } }]);
  assert.ok(store.rows[0].reminded24At instanceof Date);
  await store.expire();
  assert.equal(store.sent.length, 1, 'never sent twice');

  store.rows[0].expiresAt = new Date(Date.now() + 5 * H);
  await store.expire();
  assert.equal(store.sent.length, 2);
  assert.equal(store.sent[1].payload.hours, 6);
  assert.ok(store.rows[0].reminded6At instanceof Date);
  await store.expire();
  assert.equal(store.sent.length, 2);
});

test('a counter-offer reminds the buyer, and an offer already decided or expired is silent', async () => {
  const now = Date.now();
  const store = offerStore([
    { id: 'counter', listingId: LISTING, buyerId: BUYER, sellerId: SELLER, status: 'PENDING', from: 'SELLER', amount: 95, expiresAt: new Date(now + 4 * H), reminded24At: new Date(now - H), reminded6At: null, listing: { title: 'Куртка' } },
    { id: 'declined', listingId: LISTING, buyerId: BUYER, sellerId: SELLER, status: 'DECLINED', from: 'BUYER', amount: 70, expiresAt: new Date(now + 4 * H), reminded24At: null, reminded6At: null, listing: { title: 'Куртка' } },
    { id: 'past', listingId: LISTING, buyerId: BUYER, sellerId: SELLER, status: 'PENDING', from: 'BUYER', amount: 60, expiresAt: new Date(now - H), reminded24At: null, reminded6At: null, listing: { title: 'Куртка' } },
  ]);
  await store.expire();
  assert.deepEqual(store.sent.filter((x) => x.type === 'offer_reminder'), [{ user: BUYER, type: 'offer_reminder', payload: { offerId: 'counter', listingId: LISTING, title: 'Куртка', amount: 95, hours: 6 } }]);
  assert.ok(!store.sent.some((x) => x.type === 'offer_reminder' && x.payload.offerId === 'declined'), 'a decided offer is silent');
  assert.ok(store.sent.some((x) => x.type === 'offer_expired'), 'an overdue offer still expires as before');
});
