import assert from 'node:assert/strict';
import { test } from 'node:test';
import { articleLinks, linkReports } from '../../src/journal/links.js';

test('journal counts Markdown links and bare URLs, excluding code and images', () => {
  const links = articleLinks('[A](/item/100000310-bag) https://ichiba.by/item/100000384?x=1 ![i](/img) `[code](/item/100000001)`');
  assert.deepEqual(links.map(x => x.item), ['100000310', '100000384']);
});

test('one listing query for multiple articles, including legacy links, repeated and missing items', async () => {
  const old = '12345678-1234-1234-1234-123456789012';
  let calls = 0;
  const db = { listing: { findMany: async () => {
    calls++;
    return [{ id: '100000310', redirect: { legacyId: old } }];
  } } };
  const reports = await linkReports(db as never, [
    { body: '[A](/item/100000310-bag) [B](/item/100000310) [C](/item/100000311)' },
    { body: '[D](/item/' + old + ')' },
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(reports[0], { total: 3, valid: 2, pending: 0, broken: ['/item/100000311'], unknown: [] });
  assert.equal(reports[1].valid, 1);
});
