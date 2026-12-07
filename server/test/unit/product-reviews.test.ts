import assert from 'node:assert/strict';
import test from 'node:test';
import { profanityFilter } from '../../src/reviews/profanityFilter.js';
import { metricsConfig, responsible, responseBonus } from '../../src/reviews/metrics.js';

test('обходы, транслитерация, вставленные символы и сомнительные сообщения', () => {
  for (const text of ['пиииздец', 'pizda', 'khuy', 'xу##й', 'п и з д а', 'бл*ядь', 'e6ать', 'хуёво'])
    assert.equal(profanityFilter(text), 'blocked', text);
  for (const text of ['идиот', 'х*й', 'п*зда', 'https://example.org']) assert.equal(profanityFilter(text), 'flagged', text);
  for (const text of [
    'Очень плохое качество. Ставлю один балл.',
    'Подстрахуй меня',
    'Пришлите другую, эта мала',
    'Купила неплохую куртку',
    'Команда, выручайте', 'В комплекте батарея', 'Мы подстрахуем покупателя',
  ])
    assert.equal(profanityFilter(text), 'clean', text);
});
test('границы плашки и линейный бонус', () => {
  assert.equal(responsible({ responseRate: 0.8, avgHours: 24 }), true);
  for (const m of [
    { responseRate: 0.79, avgHours: 1 },
    { responseRate: 0.9, avgHours: 24.1 },
    { responseRate: 1, avgHours: null },
  ])
    assert.equal(responsible(m), false);
  assert.equal(responseBonus(0), 0);
  assert.equal(responseBonus(0.5), metricsConfig.bonus / 2);
});
