import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resetAndMigrate, useTestDatabaseForApp } from './helpers/testdb.js';

useTestDatabaseForApp();
test('shipping desk filters before pagination, scopes returns and totals to the seller', async () => {
  const { PrismaService } = await import('../../src/prisma/prisma.service.js');
  const { DeliveryController, DeliveryOperations } = await import('../../src/shipping/operations.js');
  await resetAndMigrate();
  const db = new PrismaService();
  const desk = new DeliveryController(db, new DeliveryOperations(db, {} as never));
  try {
    const seller = await db.user.create({ data: { username: 'privateSeller' } });
    const buyer = await db.user.create({ data: { username: 'buyer' } });
    const base = {
      buyerId: buyer.id,
      sellerId: seller.id,
      priceTotal: 100,
      deliveryMethod: 'DELIVERY' as const,
      status: 'WAITING_HANDOVER' as const,
    };
    const old = await db.buyRequest.create({
      data: { ...base, recipient: { carrier: 'EUROPOST', payer: 'BUYER', name: 'Alex Doe' } },
    });
    await db.buyRequest.createMany({
      data: Array.from({ length: 40 }, () => ({ ...base, recipient: { carrier: 'BELPOST', payer: 'SELLER' } })),
    });
    await db.buyRequest.create({
      data: { ...base, status: 'COMPLETED', deliveryLog: [{ code: 'RETURN', title: 'Возврат' }] },
    });
    await db.buyRequest.create({ data: { ...base, status: 'COMPLETED' } });
    const first = await desk.search(seller, { tab: 'WAITING_HANDOVER', search: '' });
    assert.equal(first.rows.length, 40);
    assert.equal(first.totals.WAITING_HANDOVER, 41);
    assert.equal(first.totals.RETURNS, 1);
    const next = await desk.search(seller, { tab: 'WAITING_HANDOVER', search: '', after: first.next! });
    assert.deepEqual(
      next.rows.map((x) => x.id),
      [old.id],
    );
    const found = await desk.search(seller, {
      tab: 'WAITING_HANDOVER',
      search: 'alex',
      carrier: 'EUROPOST',
      payer: 'BUYER',
    });
    assert.deepEqual(
      found.rows.map((x) => x.id),
      [old.id],
    );
    assert.equal((await desk.search(seller, { tab: 'RETURNS', search: '' })).rows.length, 1);
    assert.equal((await desk.search(buyer, { tab: 'RETURNS', search: '' })).rows.length, 0);
  } finally {
    await db.$disconnect();
  }
});
