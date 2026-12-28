import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChatService } from '../../src/chat/chat.js';

test('only a participant may clear their own messages and private pins', async () => {
  const writes: unknown[] = [];
  const service: ChatService = Object.assign(Object.create(ChatService.prototype), {
    prisma: {
      thread: { findUnique: async () => ({ buyerId: 'b', sellerId: 's' }) },
      message: { updateMany: (query: unknown) => query },
      threadPreference: { deleteMany: (query: unknown) => query },
      messagePin: { deleteMany: (query: unknown) => query },
      $transaction: async (queries: unknown[]) => writes.push(...queries),
    },
  });
  await assert.rejects(service.removeThread('outsider', 'chat'));
  assert.equal(writes.length, 0);
  for (const userId of ['b', 's']) {
    await service.removeThread(userId, 'chat');
    assert.deepEqual(writes.splice(0), [
      { where: { threadId: 'chat', deletedAt: null, NOT: { hiddenFor: { has: userId } } }, data: { hiddenFor: { push: userId } } },
      { where: { threadId: 'chat', userId, forAll: false } },
      { where: { threadId: 'chat', userId } },
    ]);
  }
});

test('preferences belong to the caller and blocking follows the pair in both directions', async () => {
  const writes: unknown[] = [];
  const service: ChatService = Object.assign(Object.create(ChatService.prototype), {
    prisma: {
      thread: { findUnique: async () => ({ buyerId: 'b', sellerId: 's' }) },
      threadPreference: { upsert: async (q: unknown) => writes.push(q) },
      chatBlock: {
        upsert: async (q: unknown) => writes.push(q),
        findMany: async ({ where }: { where: { OR: { userId: string; otherId: string }[] } }) =>
          where.OR.filter(pair => pair.userId === 'b' && pair.otherId === 's'),
      },
    },
    events: { emit: async () => undefined },
  });
  await assert.rejects(service.preferences('outsider', 'chat', { blocked: true }));
  assert.equal(writes.length, 0);
  await service.preferences('b', 'chat', { title: 'Подарок' });
  assert.deepEqual(writes.shift(), {
    where: { userId_threadId: { userId: 'b', threadId: 'chat' } },
    create: { userId: 'b', threadId: 'chat', title: 'Подарок' }, update: { title: 'Подарок' },
  });
  await service.preferences('b', 'chat', { blocked: true });
  assert.deepEqual(writes.shift(), {
    where: { userId_otherId: { userId: 'b', otherId: 's' } }, create: { userId: 'b', otherId: 's' }, update: {},
  });
  for (const userId of ['b', 's']) {
    await assert.rejects(service.send(userId, 'second-chat', { body: 'hi', photoIds: [], videoIds: [] }), /Обмен сообщениями/);
    await assert.rejects(service.sendLocation(userId, 'chat', { lat: 1, lng: 1 }), /Обмен сообщениями/);
    await assert.rejects(service.typing(userId, 'chat'), /Обмен сообщениями/);
    await assert.rejects(service.react(userId, 'chat', 'm', '👍'), /Обмен сообщениями/);
  }
});
