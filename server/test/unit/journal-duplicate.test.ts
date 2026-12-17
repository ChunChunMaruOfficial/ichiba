import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DUPLICATE_THRESHOLD, findDuplicate, jaccard, shingles } from '../../src/journal/duplicate.js';

const text = (seed: string) =>
  [
    `Куртка из плотного хлопка прослужила мне пять зим, и вот что я поняла о её уходе.`,
    `Сначала кажется, что тёмная ткань не пачкается, но воротник и манжеты говорят об обратном.`,
    `Я стала чистить её мягкой щёткой раз в неделю, и вид держится как в первый сезон.`,
    `Проветривать после дождя нужно обязательно, иначе появляется запах сырости.`,
    `Хранить лучше на широкой вешалке, плечи не вытягиваются, и куртка держит форму.`,
    `${seed} Это главный вывод: уход — это десять минут в неделю, а не химчистка каждый месяц.`,
  ].join(' ');

test('shingles builds 5-word windows and jaccard works', () => {
  const a = shingles('один два три четыре пять шесть');
  assert.equal(a.size, 2);
  assert.ok(a.has('один два три четыре пять'));
  assert.equal(jaccard(a, a), 1);
  assert.equal(jaccard(new Set(), a), 0);
});

test('a reworded article with a few shared phrases is not a duplicate', () => {
  const published = text('Вывод: уход простой.');
  // Той же темы, но другой текст: другие предложения, другой порядок мыслей, пара общих оборотов — так и выглядит
  // честная статья двух разных авторов об одном.
  const fresh = [
    'Пуховик я продаю каждый апрель, и за три сезона вывела свою схему подготовки вещи к продаже.',
    'Стирать машинкой пуховик страшно, но режим для синтетики и два полоскания справляются.',
    'Сушить его нужно с теннисными мячиками, иначе пух сбивается в комки и вещь теряет вид.',
    'Фотографирую всегда при дневном свете на однотонном фоне — такие объявления уходят вдвое быстрее.',
    'В описании честно называю каждый скол и пятно: меньше вопросов в чате, быстрее сделка.',
    'Пятый вывод: покупатель платит за доверие, а доверие складывается из мелочей.',
  ].join(' ');
  const twin = findDuplicate(fresh, [{ id: 'p1', title: 'Уход за курткой', body: published }]);
  assert.equal(twin, null);
});

test('a near-verbatim copy of a published article is caught', () => {
  const published = text('Вывод: уход простой.');
  const copy = published.replace('Вывод: уход простой.', 'Вывод: забота простая.') + ' Всё остальное совпадает почти дословно, это и есть копия.';
  const twin = findDuplicate(copy, [{ id: 'p1', title: 'Уход за курткой', body: published }]);
  assert.ok(twin);
  assert.ok(twin!.score >= DUPLICATE_THRESHOLD);
  assert.equal(twin!.id, 'p1');
});

test('the author’s own draft is skipped by id, a foreign twin is still found', () => {
  const published = text('Вывод: уход простой.');
  const candidates = [
    { id: 'self', title: 'Моя же', body: published },
    { id: 'p2', title: 'Уход за курткой', body: published },
  ];
  const twin = findDuplicate(published, candidates, 'self');
  assert.ok(twin && twin.id === 'p2');
});

test('a short text is not judged: the length limit filters it earlier', () => {
  assert.equal(findDuplicate('Коротко про куртку и всё', [{ id: 'p1', title: 'X', body: text('Вывод') }]), null);
});
