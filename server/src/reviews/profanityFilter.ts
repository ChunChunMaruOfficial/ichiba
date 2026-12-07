import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const shape = z.object({ blocked: z.array(z.string()), flagged: z.array(z.string()), allow: z.array(z.string()) });
const defaultFile = fileURLToPath(new URL('../../prisma/review-dictionary.json', import.meta.url));
let cache: { file: string; stamp: number; blocked: RegExp; flagged: RegExp; allow: Set<string> } | undefined;

function dictionary() {
  const file = process.env.REVIEW_DICTIONARY || defaultFile;
  const stamp = statSync(file).mtimeMs;
  if (cache?.file === file && cache.stamp === stamp) return cache;
  const rules = shape.parse(JSON.parse(readFileSync(file, 'utf8')));
  const pattern = (items: string[]) => new RegExp(items.length ? items.join('|') : '(?!)', 'u');
  return (cache = { file, stamp, blocked: pattern(rules.blocked), flagged: pattern(rules.flagged), allow: new Set(rules.allow) });
}

const similar: Record<string, string> = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  h: 'н',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
  y: 'у',
  '0': 'о',
  '3': 'з',
  '6': 'б',
  '4': 'ч',
  '1': 'и',
};
const translit: Record<string, string> = {
  kh: 'х',
  zh: 'ж',
  ya: 'я',
  yu: 'ю',
  yo: 'е',
  sh: 'ш',
  ch: 'ч',
  a: 'а',
  b: 'б',
  c: 'ц',
  d: 'д',
  e: 'е',
  f: 'ф',
  g: 'г',
  h: 'х',
  i: 'и',
  j: 'й',
  k: 'к',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о',
  p: 'п',
  r: 'р',
  s: 'с',
  t: 'т',
  u: 'у',
  v: 'в',
  x: 'х',
  y: 'й',
  z: 'з',
};

export function profanityFilter(text: string): 'clean' | 'flagged' | 'blocked' {
  const rules = dictionary();
  const raw = text.normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/[\u200b-\u200d\ufeff]/g, '');
  const variants = [
    raw.replace(/[a-z0-9]/g, (c) => similar[c] ?? c),
    raw.replace(/kh|zh|ya|yu|yo|sh|ch|[a-z0-9]/g, (c) => translit[c] ?? similar[c] ?? c),
  ];
  let flagged = /https?:\/\/|t\.me\//i.test(raw);
  for (const variant of variants) {
    const normalized = variant.replace(/([а-яa-z])\1+/gu, '$1').replace(/[а-яa-z]+/gu, (word) => (rules.allow.has(word) ? '|' : word));
    // Preserve ordinary word boundaries while joining isolated letters and short fragments.
    const chunks = normalized.replace(/([а-яa-z*]{3,})\s+(?=[а-яa-z*]{3,})/gu,'$1|');
    for (const chunk of chunks.split('|')) {
      const marked = chunk.replace(/[^а-яa-z*]+/gu, '').replace(/([а-яa-z])\1+/gu, '$1');
      if (rules.blocked.test(marked.replace(/\*/g, ''))) return 'blocked';
      if (rules.flagged.test(marked)) flagged = true;
    }
  }
  return flagged ? 'flagged' : 'clean';
}
