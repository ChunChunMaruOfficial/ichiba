import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RequestsService } from '../../src/requests/requests.service.js';
import { UpdateMeDto } from '../../src/users/users.service.js';

test('store settings accept only HTTPS links on the payment host', () => {
  for (const eripUrl of ['https://pay.raschet.by/?service=123', null])
    assert.ok(UpdateMeDto.safeParse({ eripUrl }).success);
  for (const eripUrl of ['https://pay.raschet.by.evil.example/?x', 'https://pay.raschet.by@evil.example/?x', 'http://pay.raschet.by/?x', 'https://pay.raschet.by/'])
    assert.equal(UpdateMeDto.safeParse({ eripUrl }).success, false);
});

test('ERIP requires acceptance, a buyer receipt and a seller decision for that exact receipt', async () => {
  const order = { buyerId: 'buyer', sellerId: 'shop', number: 3, status: 'PENDING_SELLER', eripStatus: 'pending',
    eripReceipt: null, eripUrl: 'https://pay.raschet.by/?service=123' };
  let messages = 0;
  const tx = { buyRequest: { updateMany: ({data}: {data: object}) => { Object.assign(order, data); return { count: 1 }; } } };
  const service: RequestsService = Object.assign(Object.create(RequestsService.prototype), {
    prisma: { buyRequest: { findUnique: () => order }, thread: { findFirst: ({where}: {where: {id:string}}) => where.id === 'chat' } },
    get: () => order,
    chat: { send: async (_user: string, _id: string, _msg: unknown, commit: (db: typeof tx, id: string) => Promise<void>) => commit(tx, String(++messages)) },
  });
  const send = (user = 'buyer', threadId = 'chat') => service.payment(user, 'id', { action: 'receipt', photoId: 'photo', threadId });
  const decide = (receiptId: string, action: 'confirm' | 'reject', user = 'shop') => service.payment(user, 'id', { action, receiptId, threadId: 'chat' });
  await assert.rejects(send());
  order.status = 'WAITING_HANDOVER';
  await assert.rejects(send('shop'));
  await assert.rejects(send('buyer', 'wrong'));
  await send();
  assert.equal(order.eripStatus, 'review');
  await assert.rejects(send());
  await assert.rejects(decide('1', 'confirm', 'buyer'));
  await assert.rejects(service.cancel('buyer', 'id'));
  await decide('1', 'reject');
  await send();
  await assert.rejects(decide('1', 'confirm'));
  await decide('3', 'confirm');
  assert.equal(order.eripStatus, 'paid');
  await assert.rejects(decide('3', 'reject'));
  await assert.rejects(service.cancel('shop', 'id'));
});
