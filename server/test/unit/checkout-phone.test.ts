import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RequestsService } from '../../src/requests/requests.service.js';

test('checkout saves only a valid new phone and tolerates a uniqueness conflict', async () => {
  const calls: unknown[] = [];
  const service: RequestsService = Object.assign(Object.create(RequestsService.prototype), {
    prisma: { user: { updateMany: async (args: unknown) => {
      calls.push(args);
      throw { code: 'P2002' };
    } } },
  });
  const save = (contactPhone: string, rememberPhone = true) =>
    service['rememberPhone']('buyer', { contactPhone, rememberPhone, deliveryMethod: 'IN_PERSON' });
  await save('invalid');
  await save('+375291234567', false);
  await save('+375 (29) 123-45-67');
  assert.deepEqual(calls, [{
    where: { id: 'buyer', phone: null },
    data: { phone: '+375291234567', phoneVerifiedAt: null },
  }]);
});

test('checkout remembers recipient once without copying payment terms or replacing dispatch', async () => {
  const address = { carrier: 'BELPOST', kind: 'POINT', name: 'Иван Иванов', phone: '+375291234567', city: 'Минск', address: 'ОПС 21', postalCode: '220021' } as const;
  let addresses = [{ ...address, name: 'Другой получатель' } as Record<string, unknown>];
  let writes = 0;
  const service: RequestsService = Object.assign(Object.create(RequestsService.prototype), {
    prisma: { shippingProfile: {
      findUnique: async () => ({ revision: 3, addresses }),
      updateMany: async ({data, where}: {data: {addresses: typeof addresses}; where: unknown}) => {
        assert.deepEqual(where, {userId: 'buyer', revision: 3});
        assert.ok(!('dispatch' in data));
        addresses = data.addresses;
        writes++;
        return { count: 1 };
      },
    } },
  });
  for (const payer of ['BUYER', 'SELLER'] as const) {
    await service['rememberAddress']('buyer', { deliveryMethod: 'DELIVERY', recipient: {...address, payer} });
  }
  assert.equal(writes, 1);
  assert.equal(addresses.length, 2);
  assert.deepEqual(addresses[0], address);
});
