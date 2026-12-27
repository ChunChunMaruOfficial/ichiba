import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inferStage, terms } from '../../src/ai/chat-decision.js';
import { activeShop, composeReply, settings, needsSeller } from '../../src/ai/shop-assistant.js';
import type { AiEnsemble } from '../../src/ai/ensemble/ensemble.js';
import type { Listing } from '../../src/generated/prisma/client.js';

test('chat decision cannot treat a buyer or question as evidence of shipment', async () => {
  const ai = { available: true, first: async () => ({ value: { stage: 'SENT', certain: true, turn: 2 } }) } as unknown as AiEnsemble;
  const a = { role: 'buyer' as const, words: terms('Хочу купить') };
  const b = { role: 'seller' as const, words: terms('Отправил') };
  assert.equal(await inferStage(ai, [a, b]), 'SENT');
  assert.equal(await inferStage(ai, [b, { ...a, words: terms('Отправил') }]), null);
  assert.equal(await inferStage(ai, [a, { ...b, words: terms('Не отправил') }]), null);
  assert.equal(await inferStage(ai, [a, { ...b, words: terms('Отправил?') }]), null);
  assert.deepEqual(terms('Маша +375291234567 адрес Ленина 15'), ['адрес']);
});

test('shop assistant follows Minsk overnight shifts and defaults to manual', () => {
  const cfg = { enabled: true, schedule: true, days: [1], start: 18, end: 9 };
  assert.equal(activeShop({}), null);
  assert.equal(activeShop(null), null);
  assert.ok(activeShop(cfg, new Date('2026-01-05T15:00Z')));
  assert.ok(activeShop(cfg, new Date('2026-01-06T02:00Z')));
  assert.equal(activeShop(cfg, new Date('2026-01-06T06:00Z')), null);
  assert.equal(activeShop(cfg, new Date('2026-01-06T17:00Z')), null);
  assert.equal(settings.safeParse({ greeting: 'Оплата на карту' }).success, false);
});

test('shop assistant uses only public facts and defers sensitive questions', () => {
  const cfg = settings.parse({ enabled: true, topics: ['PRICE','MEASURE'] });
  const listing = { status: 'PUBLISHED', price: 100, minOfferPrice: 55, saleType: 'FIXED' } as Listing;
  assert.equal(composeReply(cfg, listing, ['PRICE'], false), 'Цена — 100 BYN.');
  assert.equal(composeReply(cfg, listing, ['MEASURE'], false), null);
  assert.equal(composeReply(cfg, listing, ['SIZE'], true), null);
  assert.equal(composeReply(cfg, { ...listing, status: 'RESERVED' }, ['PRICE'], false), null);
  for (const text of ['Хочу поговорить с человеком', 'Верните деньги', 'Проблема с заказом', 'Зову менеджера', 'Оплата на карту?']) {
    assert.equal(needsSeller(text), true);
  }
});
