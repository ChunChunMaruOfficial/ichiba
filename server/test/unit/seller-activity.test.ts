import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { adminChat, aggregate, formatEvent, type NoticeRow } from '../../src/activity/messages.js';

const row: NoticeRow = {
  kind: 'PRICE_CHANGED',
  sellerDisplayName: 'A&B',
  userId: 'seller',
  entityTitle: '<Жакет>',
  entityId: '1',
  changes: { price: { old: 150, new: 120 } },
  source: 'web',
  at: new Date('2026-12-01T21:15:00Z'),
  metadata: {},
};

test('diff compares JSON by value and excludes fields outside its allowlist', async () => {
  const db = await PGlite.create();
  try {
    const migration = readFileSync(
      new URL('../../prisma/migrations/20261202090000_seller_activity_log/migration.sql', import.meta.url),
      'utf8',
    );
    await db.exec(migration.match(/CREATE FUNCTION activity_diff[\s\S]+?\$\$;/)![0]);
    const { rows } = await db.query<{ d: unknown }>(
      `SELECT activity_diff('{"price":42,"sizes":["M"],"pw":1}','{"price":null,"sizes":["M"],"pw":2}',ARRAY['price','sizes']) d`,
    );
    assert.deepEqual(rows[0].d, { price: { old: 42, new: null } });
  } finally {
    await db.close();
  }
});
test('one price change uses literal plain text, Minsk time and source', () => {
  const s = formatEvent(row);
  assert.match(s, /💰 Пользователь A&B изменил цену «<Жакет>»: 150 → 120 BYN/);
  assert.match(s, /00:15 · сайт/);
});
test('group counts distinct products and lists five', () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({ ...row, entityId: String(i), entityTitle: 'item-' + i }));
  const s = aggregate([...rows, rows[0]]);
  assert.match(s, /14 вещей/);
  assert.match(s, /item-4\n/);
  assert.doesNotMatch(s, /item-5/);
  assert.equal(aggregate([row]), formatEvent(row));
});
test('admin gate checks recipient, sender and private chat', () => {
  assert.ok(adminChat('1', '1', 'private', '1'));
  assert.ok(!adminChat('1', '1', 'group', '1'));
  assert.ok(!adminChat('1', '2', 'private', '1'));
  assert.ok(!adminChat('2', '2', 'private', '1'));
  assert.ok(!adminChat('1', '1', 'private', ''));
});
