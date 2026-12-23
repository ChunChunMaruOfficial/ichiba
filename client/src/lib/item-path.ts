/** Public item addresses use the article. Legacy UUID links still resolve. */

const ITEM_PARAM = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-[^/]*)?$/i;

/** The listing id in an /item/[id] segment, with or without the slug; null when there is none. */
export function itemIdFrom(param: string): string | null {
  let s = param;
  try {
    s = decodeURIComponent(param);
  } catch {
    // A malformed escape: try the segment as it is.
  }
  const article = /^([1-9]\d{8,9})(?:-[^/]*)?$/.exec(s)?.[1];
  if (article) return article;
  return ITEM_PARAM.exec(s)?.[1].toLowerCase() ?? null;
}

/** The /item/[id] segment search engines are given for a listing. */
export const itemSegment = (l: { id: string; article?: string; slug?: string | null }) => [l.article ?? l.id, l.slug].filter(Boolean).join("-");

export const itemHref = (l: { id: string; article?: string; slug?: string | null }) => `/item/${itemSegment(l)}`;
