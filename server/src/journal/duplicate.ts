/**
 * A cheap in-database plagiarism check (чеклист F): the article's text is compared, as 5-word shingle sets, with what
 * is already published and with the author's own other articles. Jaccard's share of shared shingles is high only when
 * the text follows another one nearly word for word: quoted facts and common phrases stay far below the threshold.
 */

/** The words of a text, lower-cased, as shingles are built from them. */
const words = (body: string) =>
  body
    .toLowerCase()
    .replace(/[#*_>`|\[\]()]+/g, ' ')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w));

/** The set of 5-word windows; a shorter text gives one shingle from all its words. */
export const shingles = (body: string, n = 5): Set<string> => {
  const w = words(body);
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' '));
  if (!out.size && w.length) out.add(w.join(' '));
  return out;
};

/** |a∩b| / |a∪b| — 1 when the texts are the same, near 0 for unrelated ones. */
export const jaccard = (a: Set<string>, b: Set<string>): number => {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const s of a) if (b.has(s)) inter++;
  return inter / (a.size + b.size - inter);
};

/** Above this, the two texts are the same story told twice: the article goes back to the author. */
export const DUPLICATE_THRESHOLD = 0.7;

/**
 * The closest match for `body` among `candidates` ({ id, title, body }), or null when nothing is close enough.
 * The author's own article being revised (`selfId`) never matches itself.
 */
export function findDuplicate(body: string, candidates: Array<{ id: string; title: string; body: string }>, selfId?: string) {
  const target = shingles(body);
  if (target.size < 20) return null; // too short a text shingles poorly; the length limit filters it anyway
  let best: { id: string; title: string; score: number } | null = null;
  for (const c of candidates) {
    if (c.id === selfId) continue;
    const score = jaccard(target, shingles(c.body));
    if (score >= DUPLICATE_THRESHOLD && (!best || score > best.score)) best = { id: c.id, title: c.title, score };
  }
  return best;
}
