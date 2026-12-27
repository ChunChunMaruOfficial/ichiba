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
