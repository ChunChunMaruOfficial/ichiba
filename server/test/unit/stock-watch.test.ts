import { test } from 'node:test';
import assert from 'node:assert/strict';
import { available, missing, turnover, StockController } from '../../src/stats/stock.js';

const item = { sizes: ['S', 'L'], sizeValue: 'S', status: 'PUBLISHED', stockQuantity: 5 };
test('only previously offered or imported missing sizes can be selected', () => {
  assert.deepEqual(missing(item, ['S', 'M', 'M', 'Уточняйте']), ['M']);
  assert.equal(available(item, 'M'), false);
  assert.equal(available({ ...item, sizes: ['M'] }, 'M'), true);
  assert.equal(available({ ...item, status: 'HIDDEN' }, 'L'), false);
  assert.equal(available({ ...item, stockQuantity: 0 }, 'S'), false);
  assert.deepEqual(missing({ ...item, status: 'SOLD', sizes: [], sizeValue: null }, []), ['']);
});
test('turnover uses duration-weighted inventory, without guessing unknown periods', () => {
  const day = 86400000;
  const history = [
    { at: new Date(0), quantity: 10 },
    { at: new Date(day), quantity: 4 },
    { at: new Date(3 * day), quantity: null },
  ];
  assert.deepEqual(turnover(history, [new Date(day), new Date(2 * day), new Date(4 * day)], 0, 5 * day), {
    turns: 0.33,
    days: 3,
  });
  assert.equal(turnover([], [], 0, day).turns, null);
});
test('one notification for the returned size even when a second job races', async () => {
  let claims = 0;
  const sent: string[] = [];
  const db = {
    restockWatch: {
      findMany: async () =>
        ['M', 'L'].map((size) => ({
          size,
          userId: 'buyer',
          listingId: '123456789',
          listing: { ...item, title: 'Худи' },
        })),
      deleteMany: async () => ({ count: claims++ === 0 ? 1 : 0 }),
    },
  };
  const notify = { notify: async (_user: string, _type: string, p: { title: string }) => sent.push(p.title) };
  const c = new StockController(db as never, notify as never, {} as never);
  await c.check();
  await c.check();
  assert.deepEqual(sent, ['Худи · L']);
});
test('unverified sellers cannot read turnover', async () => {
  const c = new StockController({ user: { count: async () => 0 } } as never, {} as never, {} as never);
  await assert.rejects(c.report({ id: 'someone' } as never, '7'), /Forbidden/);
});
