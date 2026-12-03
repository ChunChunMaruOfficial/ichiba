import type { Metadata } from "next";
import Link from "next/link";
import { ArticleCard, ArticleHero } from "@/components/journal/article-card";
import { TitleWithKanji } from "@/components/sections";
import { allArticles, articleHref, rubricHref } from "@/lib/journal";
import { RUBRICS } from "@/lib/journal-rubrics";
import { og } from "@/lib/og";
import { jsonLd, SITE_URL } from "@/lib/server";

/**
 * The journal's front page: the newest article on the whole width, the rest in a grid, the six sections as cards.
 * Everything is in the server HTML. Built once and refreshed every 10 minutes (the item strips inside articles
 * change; the list changes only with a deploy).
 */
export const revalidate = 600;

const DESCRIPTION = "Как покупать и продавать вещи из гардеробов: гиды по продаже и покупке б/у одежды, белорусские бренды, винтаж, уход за вещами и цены по данным ichiba.";

export async function generateMetadata(): Promise<Metadata> {
  const n = (await allArticles()).length;
  return {
    // « · ichiba» comes from the layout's template: the brand isn't repeated in the title itself.
    title: "Журнал — как покупать и продавать вещи из гардеробов",
    description: DESCRIPTION,
    alternates: { canonical: `${SITE_URL}/journal`, types: { "application/rss+xml": `${SITE_URL}/journal/feed.xml` } },
    // An empty journal is not a search result yet.
    robots: n ? undefined : { index: false, follow: true },
    openGraph: og("/journal", { title: "Журнал ichiba", description: DESCRIPTION }),
  };
}

export default async function JournalPage() {
  const all = await allArticles();
  const [first, ...rest] = all;
  const counts = new Map(RUBRICS.map((r) => [r.slug, all.filter((a) => a.rubric.slug === r.slug).length]));
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Журнал ichiba",
      url: `${SITE_URL}/journal`,
      description: DESCRIPTION,
      inLanguage: "ru",
      isPartOf: { "@type": "WebSite", name: "ichiba", url: SITE_URL },
      hasPart: all.slice(0, 20).map((a) => ({ "@type": "Article", headline: a.title, url: `${SITE_URL}${articleHref(a.slug)}`, datePublished: a.publishedAt })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "ichiba", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Журнал", item: `${SITE_URL}/journal` },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-12 pt-4 md:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(ld)} />
      <nav aria-label="Хлебные крошки" className="mb-3 text-sm text-muted">
        <Link href="/" className="hover:text-ink">Главная</Link> / <span className="text-ink-2">Журнал</span>
      </nav>
      <header className="max-w-3xl">
        <TitleWithKanji kanji="読物">
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Журнал</h1>
        </TitleWithKanji>
      </header>

      {first && (
        <section className="mt-8" aria-label="Новое">
          <ArticleHero a={first} />
        </section>
      )}

      {rest.length > 0 && (
        <section className="mt-10" aria-label="Статьи">
          <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((a, i) => (
              <ArticleCard key={a.slug} a={a} eager={i < 3} />
            ))}
          </div>
        </section>
      )}

      {/* Readers write too: the editor is one tap away, the way in is said in one line. */}
      <section className="mt-8 flex flex-col gap-6 rounded-3xl bg-[#203454] px-6 py-8 text-[#fff9ef] md:flex-row md:items-center md:justify-between md:px-10" aria-labelledby="write-title">
        <div className="max-w-xl">
          <h2 id="write-title" className="text-2xl font-bold leading-tight md:text-[28px]">
            Напишите в журнал
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#efe7da]">Поделитесь находкой или покажите, как собираете образ. Из статьи читатели смогут перейти в ваш профиль и посмотреть ваши вещи.</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <Link href="/journal/write" className="inline-flex h-11 items-center rounded-full bg-[#fff9ef] px-5 text-sm font-semibold text-[#203454]">
            Написать статью
          </Link>
          <Link href="/journal/mine" className="inline-flex h-11 items-center px-2 text-sm font-medium text-[#fff9ef] underline underline-offset-4">
            Мои статьи
          </Link>
        </div>
      </section>

      <section className="mt-14" aria-labelledby="rubrics-title">
        <h2 id="rubrics-title" className="text-2xl font-bold leading-tight md:text-[28px]">
          Рубрики
        </h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {RUBRICS.map((r) => {
            const count = counts.get(r.slug) ?? 0;
            const content = (<>
              <span className="shrink-0 font-brush text-[15px] leading-none tracking-[0.15em] text-shu [writing-mode:vertical-rl]" aria-hidden>
                {r.kanji}
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-semibold leading-snug tracking-tight group-hover:underline group-hover:underline-offset-4">{r.name}</span>
                <span className="mt-1.5 line-clamp-3 block text-[15px] leading-relaxed text-ink-2">{r.description}</span>
                {count > 0 && <span className="mt-2 block text-sm text-muted">{count} ст.</span>}
              </span>
            </>);
            const card = "flex gap-4 rounded-3xl bg-surface p-5";
            return count > 0 ? (
              <Link key={r.slug} href={rubricHref(r.slug)} className={card + " group transition-shadow hover:shadow-paper"}>{content}</Link>
            ) : (
              <div key={r.slug} className={card}>{content}</div>
            );
          })}
        </div>
      </section>

    </div>
  );
}
