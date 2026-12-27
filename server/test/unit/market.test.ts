import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { catalogSeller, marketFor, marketOf, marketWhere, reclassifySeller } from '../../src/listings/market.js';

const brand = { brandVerifiedAt: new Date(), catalogApprovedAt: null };
const reseller = { brandVerifiedAt: null, catalogApprovedAt: new Date() };
const person = { brandVerifiedAt: null, catalogApprovedAt: null };

test('seller status and catalogue admission are separate facts', () => {
  assert.equal(catalogSeller(brand), true);
  assert.equal(catalogSeller(reseller), true);
  assert.equal(catalogSeller(person), false);
  assert.equal(catalogSeller(null), false);
});

test('account standing determines the automatic section', () => {
  assert.equal(marketFor(brand), 'CATALOG');
  assert.equal(marketFor(reseller), 'CATALOG');
  assert.equal(marketFor(person), 'RESALE');
  assert.equal(marketFor(null), 'RESALE');
});

test('lists default to the catalogue and never mix the two sections', () => {
  assert.deepEqual(marketWhere(), { market: 'CATALOG' });
  assert.deepEqual(marketWhere('brands'), { market: 'CATALOG' });
  assert.deepEqual(marketWhere('resale'), { market: 'RESALE' });
  assert.deepEqual(marketWhere('all'), {});
});

test('the section is read off the listing itself, not its seller', () => {
  assert.equal(marketOf({ market: 'CATALOG' }), 'brands');
  assert.equal(marketOf({ market: 'RESALE' }), 'resale');
});

test('reclassifying a seller never touches items an admin placed by hand, nor deleted ones', async () => {
  const calls: Prisma.ListingUpdateManyArgs[] = [];
  const db = { listing: { updateMany: async (a: Prisma.ListingUpdateManyArgs) => (calls.push(a), { count: 0 }) } };
  await reclassifySeller(db, 's1', brand);
  await reclassifySeller(db, 's1', person);
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.equal(c.where?.sellerId, 's1');
    assert.equal(c.where?.marketByAdmin, false);
    assert.deepEqual(c.where?.status, { not: 'DELETED' });
  }
  assert.deepEqual(calls[0].data, { market: 'CATALOG' });
  assert.deepEqual(calls[1].data, { market: 'RESALE' });
});
