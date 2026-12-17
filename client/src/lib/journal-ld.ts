import "server-only";
import type { Article } from "./journal";
import { authorHref } from "./journal-authors";
import { SITE_URL } from "./server";

/**
 * The structured data of an article page, in one place so the page and its test cannot drift apart (чеклист D): the
 * markup must say exactly what the page shows — same title, same author, same dates. Every date here is ISO 8601:
 * a reader's article carries its full database timestamp (with the timezone), an editorial one a plain date, which
 * ISO 8601 also allows. Nothing is invented: fields without data (a cover, keywords) are simply absent.
 */

export function articleLd(a: Article): Record<string, unknown> {
  const url = `${SITE_URL}/journal/${a.slug}`;
  // The author's own whitelisted profile links (sameAs): they confirm the person behind the name.
  const sameAs = a.author.links?.filter((l) => /^https:\/\//i.test(l.href)).map((l) => l.href);
  const author =
    a.author.kind === "person"
      ? { "@type": "Person", name: a.author.name, jobTitle: a.author.role, url: `${SITE_URL}${authorHref(a.author)}`, ...(sameAs?.length ? { sameAs } : {}) }
      : { "@type": "Organization", name: a.author.name, url: `${SITE_URL}${authorHref(a.author)}`, ...(sameAs?.length ? { sameAs } : {}) };
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title,
    description: a.description,
    image: a.cover ? [a.cover.startsWith("http") ? a.cover : `${SITE_URL}${a.cover}`] : undefined,
    datePublished: a.publishedAt,
    dateModified: a.updatedAt,
    author,
    publisher: { "@type": "Organization", name: "ichiba", url: SITE_URL, logo: { "@type": "ImageObject", url: `${SITE_URL}/icon.svg` } },
    mainEntityOfPage: url,
    inLanguage: "ru",
    articleSection: a.rubric.name,
    keywords: a.tags.join(", ") || undefined,
    wordCount: a.words,
  };
}

export function crumbsLd(items: Array<{ name: string; href?: string }>): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "ichiba", href: "/" }, { name: "Журнал", href: "/journal" }, ...items].map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: c.href ? `${SITE_URL}${c.href === "/" ? "" : c.href}` : undefined,
    })),
  };
}

/** The article's crumbs: its section's hub, then the article itself. */
export const articleCrumbs = (a: Article) => [
  ...(a.rubric.slug ? [{ name: a.rubric.name, href: `/journal/${a.rubric.slug}` }] : []),
  { name: a.title },
];

export const faqLd = (faq: Array<{ q: string; a: string }>) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
});

/**
 * A cheap build-time validation: every field Google's Article rich result needs, present and well-formed. The unit
 * test runs this over a sample article; the deployed pages should also be spot-checked in Google's Rich Results Test.
 */
export function assertArticleLd(ld: ReturnType<typeof articleLd>): void {
  const need = (v: unknown, what: string) => {
    if (v === undefined || v === null || v === "") throw new Error(`Article JSON-LD: нет «${what}»`);
  };
  need(ld.headline, "headline");
  need(ld.datePublished, "datePublished");
  need(ld.dateModified, "dateModified");
  need(ld.author, "author");
  need(ld.publisher, "publisher");
  need(ld.mainEntityOfPage, "mainEntityOfPage");
  if (Number.isNaN(Date.parse(String(ld.datePublished)))) throw new Error(`Article JSON-LD: datePublished не дата (${String(ld.datePublished)})`);
  if (Number.isNaN(Date.parse(String(ld.dateModified)))) throw new Error(`Article JSON-LD: dateModified не дата (${String(ld.dateModified)})`);
  if (!String(ld.mainEntityOfPage).startsWith("http")) throw new Error("Article JSON-LD: mainEntityOfPage не абсолютный URL");
  const author = ld.author as { name?: unknown; url?: unknown };
  need(author.name, "author.name");
  need(author.url, "author.url");
  if (!String(author.url).startsWith("http")) throw new Error("Article JSON-LD: author.url не абсолютный URL");
}
