import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ClosetController } from '../../src/requests/closet.js';

const buyer = { id: 'buyer' } as Parameters<ClosetController['index']>[0];
function service(db: unknown) {
  return new ClosetController(db as never, {} as never, {} as never, {} as never);
}
test('only the owner of a completed purchase can read a card or prefill resale', async () => {
  const queries: unknown[] = [];
  const c = service({
    closetCard: {
      findMany: ({ where }: { where: unknown }) => {
        queries.push(where);
        return [];
      },
      findFirstOrThrow: ({ where }: { where: unknown }) => queries.push(where),
    },
  });
  await c.index(buyer);
  await c.card(buyer, 'piece');
  const item = { request: { buyerId: buyer.id, status: 'COMPLETED' } };
  assert.deepEqual(queries, [{ item }, { id: 'piece', item }]);
});
test('an outfit cannot include another user’s piece', async () => {
  const c = service({ closetCard: { count: async () => 1 } });
  await assert.rejects(c.outfit(buyer, { label: 'test', ids: ['mine', 'other'] }), /Выберите свои вещи/);
});
test('an expired photo search cannot be subscribed to', async () => {
  await assert.rejects(service({}).save(buyer, { label: 'test', query: '?ids=12345' }), /Bad Request/);
});
