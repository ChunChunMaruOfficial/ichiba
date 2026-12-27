import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChatService } from '../../src/chat/chat.js';

test('only a participant may clear their own messages and private pins', async () => {
  const writes: unknown[] = [];
  const service: ChatService = Object.assign(Object.create(ChatService.prototype), {
    prisma: {
      thread: { findUnique: async () => ({ buyerId: 'b', sellerId: 's' }) },
      message: { updateMany: (query: unknown) => query },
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
    ]);
  }
});
