import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuthorNameDto, SameAsDto, sameAsOk } from '../../src/users/same-as.js';

test('sameAs: only whitelisted social hosts over https pass', () => {
  const ok = SameAsDto.safeParse(['https://t.me/ichibaby', 'https://www.instagram.com/ichiba.by/']);
  assert.ok(ok.success);
  assert.ok(sameAsOk('https://vk.com/club1'));
  assert.ok(!sameAsOk('http://t.me/ichibaby'), 'plain http is refused');
  assert.ok(!sameAsOk('https://example.com/me'), 'a random site is not a social network');
  assert.ok(!sameAsOk('https://t.me.evil.example/x'), 'a lookalike host is not the host');
});

test('sameAs: at most five links, no empty ones', () => {
  const five = ['https://t.me/a', 'https://vk.com/b', 'https://ok.ru/c', 'https://x.com/d', 'https://youtube.com/e'];
  assert.ok(SameAsDto.safeParse(five).success);
  assert.ok(!SameAsDto.safeParse([...five, 'https://t.me/f']).success, 'the sixth link is refused');
  assert.ok(!SameAsDto.safeParse(['   ']).success, 'an empty string is refused');
  assert.ok(SameAsDto.safeParse(null).success, 'null = no links yet');
  assert.ok(SameAsDto.safeParse(undefined).success);
});

test('authorName: a plain name passes, whitespace collapses', () => {
  const ok = AuthorNameDto.safeParse('  Анна   Соколова  ');
  assert.ok(ok.success);
  assert.equal(ok.success ? ok.data : '', 'Анна Соколова');
  assert.ok(AuthorNameDto.safeParse('MIRAR').success);
});

test('authorName: the fake-identity marks are refused', () => {
  assert.ok(!AuthorNameDto.safeParse('A').success, 'too short');
  assert.ok(!AuthorNameDto.safeParse('админ').success);
  assert.ok(!AuthorNameDto.safeParse('admin').success);
  assert.ok(!AuthorNameDto.safeParse('me@example.com').success, 'an email is not a name');
  assert.ok(AuthorNameDto.safeParse(null).success, 'null = not filled yet, the submit gate decides');
});
