import "server-only";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import matter from "gray-matter";
import GithubSlugger from "github-slugger";
import { EDITORIAL_AUTHOR, authorById, type Author } from "./journal-authors";
import { rubricBySlug, rubricOrOwn, type Rubric } from "./journal-rubrics";
import { serverFetch, SITE_URL } from "./server";

/**
 * The journal's articles: MDX files in content/journal, one per article, the file name being the URL slug
 * (/journal/<slug>). The front matter below is the whole contract between an author and the site; the body is MDX
 * with the components of components/journal/mdx-components.tsx. Drafts (`draft: true`) render in development only.
 *
 * Readers' articles come from the API (/journal/articles): written in /journal/write, their topic checked by AI and
 * the text read by an admin before they are published. Their body is plain Markdown (`community` is set): the page
 * renders it without MDX components or HTML, and their links carry rel="ugc".
 */

export interface Faq {
  q: string;
  a: string;
}

export interface ArticleMeta {
  slug: string;
  title: string;
  description: string;
  rubric: Rubric;
  author: Author;
  publishedAt: string;
  updatedAt: string;
  /** Under public/, e.g. /journal/<slug>/cover.jpg. */
  cover: string | null;
  coverWidth?: number;
  coverHeight?: number;
  coverAlt: string | null;
  tags: string[];
  /** Catalogue pages the article is about (c/jeans, brands/mirarwear): the pages show it under their items. */
  catalog: string[];
  /** «Коротко»: the 3–5 sentences that answer the article's question. */
  summary: string[];
  faq: Faq[];
  /** Slugs of the articles to read next; the section's latest fill in. */
  related: string[];
  draft: boolean;
  /** The author's profile is filled enough to trust the byline; false = the page is noindex until it is. */
  indexed: boolean;
  /** The author marked the text or the cover as made with AI help; a note on the page says so. */
  aiAssisted: boolean;
  /** Minutes at a reading pace of 180 words a minute. */
  minutes: number;
  words: number;
  /** A reader's article (Markdown from the API) rather than an editorial MDX file. */
  community: boolean;
}

export interface Heading {
  id: string;
  text: string;
  depth: 2 | 3;
}

export interface Article extends ArticleMeta {
  body: string;
  headings: Heading[];
}

const DIR = join(process.cwd(), "content", "journal");
const SHOW_DRAFTS = process.env.NODE_ENV !== "production";

const str = (v: unknown, field: string, slug: string): string => {
  if (typeof v !== "string" || !v.trim()) throw new Error(`journal/${slug}: «${field}» обязательно`);
  return v.trim();
};
const date = (v: unknown, field: string, slug: string): string => {
  const d = v instanceof Date ? v : new Date(String(v ?? ""));
  if (Number.isNaN(d.getTime())) throw new Error(`journal/${slug}: «${field}» — не дата`);
  return d.toISOString().slice(0, 10);
};
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : []);

/** Words of the body without the MDX tags and front matter: the reading time and a sanity check in the checklist. */
const countWords = (body: string) =>
  body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#*_>`|-]+/g, " ")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** The h2 and h3 lines of the body, with the ids rehype-slug gives them (the same slugger, fresh per document). */
export function headingsOf(body: string): Heading[] {
  const slugger = new GithubSlugger();
  const out: Heading[] = [];
  let fenced = false;
  for (const raw of body.split("\n")) {
    const line = raw.trimEnd();
    if (/^```/.test(line)) fenced = !fenced;
    if (fenced) continue;
    const m = /^(##|###)\s+(.+?)\s*#*$/.exec(line);
    if (!m) continue;
    const text = m[2].replace(/[*_`]/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
    out.push({ id: slugger.slug(text), text, depth: m[1].length as 2 | 3 });
  }
  return out;
}

function parse(slug: string, raw: string): Article {
  const { data, content } = matter(raw);
  const rubric = rubricBySlug(str(data.rubric, "rubric", slug));
  if (!rubric) throw new Error(`journal/${slug}: неизвестная рубрика «${String(data.rubric)}»`);
  const author = authorById(typeof data.author === "string" && data.author ? data.author : "team");
  if (!author) throw new Error(`journal/${slug}: неизвестный автор «${String(data.author)}»`);
  const publishedAt = date(data.publishedAt, "publishedAt", slug);
  const faq = Array.isArray(data.faq)
    ? (data.faq as Array<Record<string, unknown>>).map((f) => ({ q: str(f.q, "faq.q", slug), a: str(f.a, "faq.a", slug) }))
    : [];
  const words = countWords(content);
  return {
    slug,
    title: str(data.title, "title", slug),
    description: str(data.description, "description", slug),
    rubric,
    author,
    publishedAt,
    updatedAt: data.updatedAt ? date(data.updatedAt, "updatedAt", slug) : publishedAt,
    cover: typeof data.cover === "string" && data.cover ? data.cover : null,
    coverAlt: typeof data.coverAlt === "string" && data.coverAlt ? data.coverAlt : null,
    tags: list(data.tags),
    catalog: list(data.catalog).map((p) => p.replace(/^\//, "")),
    summary: list(data.summary),
    faq,
    related: list(data.related),
    draft: data.draft === true,
    indexed: true,
    aiAssisted: data.aiAssisted === true,
    minutes: Math.max(1, Math.round(words / 180)),
    words,
    community: false,
    body: content,
    headings: headingsOf(content),
  };
}

/** A published reader's article as /journal/articles gives it. */
interface CommunityRow {
  editorial?: boolean;
  slug: string;
  rubric: string;
  title: string;
  description: string;
  body: string;
  cover: { urls: { s: string; m: string; l: string }; width: number; height: number } | null;
  publishedAt: string;
  updatedAt: string;
  aiAssisted: boolean;
  author: {
    username: string;
    /** The name from the «Автор» step, when the author gave one; the card falls back to the brand or @nick. */
    name?: string | null;
    brand: string | null;
    bio: string | null;
    avatar: string | null;
    /** The author's own choice in the editor's «Автор» step: the Article JSON-LD kind follows it. */
    authorType?: string | null;
    jobTitle?: string | null;
    sameAs?: string[] | null;
    /** False = the profile has no bio yet: the article stays out of the index until it is filled. */
    ready?: boolean;
  };
}

/** A sameAs link's label: the host without www («t.me/ichiba» → «t.me», «vk.com/club1» → «vk.com»). */
const sameAsLabel = (href: string) => {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
};

function fromCommunity(r: CommunityRow): Article | null {
  const rubric = rubricOrOwn(r.rubric);
  if (!rubric) return null;
  const words = countWords(r.body);
  // Full timestamps (the database's ISO with Z) go to the page and the JSON-LD; a date-only string would make the
  // structured data pretend there is no time of day.
  const publishedAt = r.publishedAt;
  const updatedAt = r.updatedAt;
  const organization = r.author.authorType === "ORGANIZATION";
  const sameAs = (r.author.sameAs ?? []).filter((s) => /^https:\/\//i.test(s)).slice(0, 5);
  const author: Author = r.editorial ? EDITORIAL_AUTHOR : {
    id: `u-${r.author.username}`,
    name: r.author.name?.trim() || r.author.brand || `@${r.author.username}`,
    role: r.author.jobTitle?.trim() || (r.author.brand ? "бренд на ichiba" : "автор ichiba"),
    bio: r.author.bio?.trim() || "Пишет для журнала ichiba и продаёт вещи из своего гардероба.",
    kind: organization ? "team" : "person",
    photo: r.author.avatar ?? undefined,
    href: `/u/${encodeURIComponent(r.author.username)}`,
    links: [
      { href: `/u/${encodeURIComponent(r.author.username)}`, label: r.author.brand ? "Вещи бренда" : "Гардероб автора" },
      ...sameAs.map((href) => ({ href, label: sameAsLabel(href), rel: "ugc nofollow noopener" })),
    ],
  };
  return {
    slug: r.slug,
    title: r.title,
    description: r.description,
    rubric,
    author,
    publishedAt,
    updatedAt: Date.parse(updatedAt) < Date.parse(publishedAt) ? publishedAt : updatedAt,
    cover: r.cover?.urls.l ?? null,
    coverWidth: r.cover?.width,
    coverHeight: r.cover?.height,
    coverAlt: null,
    tags: [],
    catalog: [],
    summary: [],
    faq: [],
    related: [],
    draft: false,
    indexed: r.editorial || r.author.ready !== false,
    aiAssisted: r.aiAssisted === true,
    minutes: Math.max(1, Math.round(words / 180)),
    words,
    community: true,
    body: r.body,
    headings: headingsOf(r.body),
  };
}

let cache: Promise<Article[]> | null = null;

/** The editorial MDX files, newest first; drafts only outside production. Read once per server process. */
function editorialArticles(): Promise<Article[]> {
  if (cache && !SHOW_DRAFTS) return cache;
  cache = (async () => {
    let files: string[] = [];
    try {
      files = (await readdir(DIR)).filter((f) => f.endsWith(".mdx"));
    } catch {
      return [];
    }
    const all = await Promise.all(files.map(async (f) => parse(f.replace(/\.mdx$/, ""), await readFile(join(DIR, f), "utf8"))));
    return all.filter((a) => SHOW_DRAFTS || !a.draft);
  })();
  return cache;
}

/** Readers' published articles, refreshed every 30 seconds; none when the API can't answer (the page still builds). */
async function communityArticles(): Promise<Article[]> {
  const data = await serverFetch<{ items: CommunityRow[] }>("/journal/articles", 30);
  return (data?.items ?? []).map(fromCommunity).filter((a): a is Article => !!a);
}

/** Every article, editorial and readers', newest first. */
export async function allArticles(): Promise<Article[]> {
  const [editorial, community] = await Promise.all([editorialArticles(), communityArticles()]);
  const taken = new Set(editorial.map((a) => a.slug));
  return [...editorial, ...community.filter((a) => !taken.has(a.slug))].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export async function article(slug: string): Promise<Article | null> {
  return (await allArticles()).find((a) => a.slug === slug) ?? null;
}

export async function articlesIn(rubric: string): Promise<Article[]> {
  return (await allArticles()).filter((a) => a.rubric.slug === rubric);
}

export async function articlesBy(authorId: string): Promise<Article[]> {
  return (await allArticles()).filter((a) => a.author.id === authorId);
}

/** The articles a brand or category page shows under its items: the ones about it, then its section's latest. */
export async function articlesForCatalog(path: string, limit = 3): Promise<Article[]> {
  const all = await allArticles();
  const about = all.filter((a) => a.catalog.some((p) => p === path || path.startsWith(`${p}/`)));
  return about.slice(0, limit);
}

/** «Читать дальше»: the named ones first, then the newest of the same section, never the article itself. */
export async function relatedTo(a: Article, limit = 3): Promise<Article[]> {
  const all = await allArticles();
  const named = a.related.map((s) => all.find((x) => x.slug === s)).filter((x): x is Article => !!x && x.slug !== a.slug);
  // A reader's own rubric has no section: the newest articles of any section follow it.
  const same = all.filter((x) => (!a.rubric.slug || x.rubric.slug === a.rubric.slug) && x.slug !== a.slug && !named.includes(x));
  return [...named, ...same].slice(0, limit);
}

export const articleHref = (slug: string) => `/journal/${slug}`;
/** A cover as a full URL: editorial ones are under public/, readers' ones already on the photo host. */
export const coverUrl = (cover: string) => (cover.startsWith("http") ? cover : `${SITE_URL}${cover}`);
/** A section's hub; a reader's own rubric (empty slug) has none, so it leads to the journal itself. */
export const rubricHref = (slug: string) => (slug ? `/journal/${slug}` : "/journal");

/** «16 декабря 2026» — for a date-only string or a full ISO timestamp alike, in the audience's timezone. */
export const formatDate = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Minsk" });
