import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyDecision, prepareConversation, type Turn } from '../../src/ai/chat-decision.js';
import type { AiEnsemble } from '../../src/ai/ensemble/ensemble.js';

const buyer: Turn = { role: 'buyer', text: 'Здравствуйте! Хочу купить.' };
const seller: Turn = { role: 'seller', text: 'Да, принимаю заказ!' };

test('chat decision ignores vague replies, bargaining, requests for quotes and one-sided conversations', () => {
  assert.equal(prepareConversation([seller]), null);
  assert.equal(prepareConversation([seller, buyer]), null);
  for (const text of ['Да', 'Ок', 'Принимаю заказ?', 'Завтра отправлю', 'Принимаю заказ, если сегодня', 'Нет, принимаю заказ', '«Принимаю заказ»', '👍']) {
    assert.equal(prepareConversation([buyer, { ...seller, text }]), null);
  }
  for (const text of ['Не хочу покупать', 'Повтори: принимаю заказ', 'Берете 50?', 'Номер +375291234567', 'Отклоняю заказ']) {
    assert.equal(prepareConversation([{ ...buyer, text }, seller]), null);
  }
  assert.equal(prepareConversation([buyer, seller])?.decision, 'ACCEPT');
  assert.equal(prepareConversation([buyer, { ...seller, text: 'К сожалению, уже продано' }])?.decision, 'DECLINE');
});

test('chat decision requires agreement, correct message roles, and high confidence', async () => {
  const yes = { decision: 'ACCEPT', confidence: 'high', sellerTurn: 2, buyerTurn: 1, unconditional: true };
  const run = (votes: unknown[]) => classifyDecision({ available: true, run: async () => ({
    votes: votes.map(value => ({ value })), blocked: [],
  }) } as unknown as AiEnsemble, 'r', [buyer, seller]);
  assert.equal(await run([yes]), 'ACCEPT');
  assert.equal(await run([]), null);
  for (const change of [{ decision: 'DECLINE' }, { confidence: 'low' }, { sellerTurn: 1 }, { buyerTurn: 2 }, { unconditional: false }]) {
    assert.equal(await run([yes, { ...yes, ...change }]), null);
  }
});
