import clsx from "clsx";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { brandLogo } from "@/lib/brand-logos";
import { itemHref } from "@/lib/item-path";
import { articlesForCatalog } from "@/lib/journal";
import { categoryLinks, landingHref, type LandingData } from "@/lib/landing";
import { og } from "@/lib/og";
import { jsonLd, serverFetch, SITE_URL } from "@/lib/server";
import { Avatar } from "./avatar";
import { ArticleCard } from "./journal/article-card";
import { Masonry } from "./masonry";
import { ButtonLink, EmptyState } from "./ui";

type Params = Promise<{ path: string[] }>;
type Root = "c" | "brands";

const load = (path: string) => serverFetch<LandingData>(`/seo/landing?path=${encodeURIComponent(path)}`, 600);

async function pathOf(root: Root, params: Params) {
  const segments = (await params).path.map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      notFound();
    }
  });
  return [root, ...segments].join("/");
}

export async function landingMetadata(root: Root, params: Params): Promise<Metadata> {
  const d = await load(await pathOf(root, params));
  if (d === null) notFound();
  if (!d) return {};
  const url = `${SITE_URL}${landingHref(d.path)}`;
  const cover = d.sections.flatMap((s) => s.items).find((c) => c.cover)?.cover;
  return {
    title: d.title,
    description: d.description,
    alternates: { canonical: url },
    // Too few items to be worth a search result: the page still opens, its items are still followed.
    robots: d.indexable ? undefined : { index: false, follow: true },
    openGraph: og(landingHref(d.path), { title: d.name, description: d.description, images: cover ? [{ url: cover.urls.l, width: cover.width, height: cover.height, alt: d.name }] : undefined }),
  };
}

/** The same items in search, where they can be filtered further. */
function searchHref(d: LandingData, market: "brands" | "resale", includeReserved = false) {
  const q = new URLSearchParams();
  if (includeReserved) q.set("available", "0");
  if (d.category) q.set("category", d.category);
  if (d.subcategory) q.set("subcategory", d.subcategory);
  if (d.brand) q.set("brand", d.brand);
  if (d.gender) q.set("gender", d.gender);
  return `${market === "resale" ? "/resale" : "/"}?${q}`;
}

const SECTION_TITLE = { brands: "Бренды и магазины", resale: "Вторичка" } as const;

export async function LandingPage({ root, params }: { root: Root; params: Params }) {
  const asked = await pathOf(root, params);
  const d = await load(asked);
  if (d === null) notFound();
  // API trouble: the error boundary offers a retry, and nothing broken is cached.
  if (!d) throw new Error("Страница временно недоступна");
  // One address per page: «/c/Jeans/» goes to «/c/jeans».
  if (asked !== d.path) permanentRedirect(landingHref(d.path));
  // A brand that sells on ichiba under its own account (server: LandingService.brandAccount).
  const account = d.account ?? null;
  // The journal's articles about this brand or category (front matter `catalog`): the guide beside the goods.
  const articles = await articlesForCatalog(d.path);

  const url = `${SITE_URL}${landingHref(d.path)}`;
  const category = d.kind !== "brand";
  const logo = !category && d.brand ? brandLogo(d.brand) : undefined;
  const links = [{ title: "Категории", links: categoryLinks(d) }].filter(g => g.links.length);
  const items = d.sections.flatMap((s) => s.items);
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: d.name,
      url,
      // Гео-привязка выдачи: страница каталога обслуживает всю Беларусь, ядро спроса — Минск (ГЕО-ядро ichiba).
      isPartOf: { "@type": "WebSite", name: "ichiba", url: SITE_URL },
      about: { "@type": "Thing", name: "Одежда, обувь и аксессуары" },
      locationCreated: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: "Минск", addressCountry: "BY" } },
      numberOfItems: d.total,
      itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}${itemHref(c)}`, name: c.title })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [{ name: "ichiba", path: "" }, ...d.crumbs].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: `${SITE_URL}${c.path ? landingHref(c.path) : ""}` })),
    },
  ];

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-12 pt-4 md:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(ld)} />
      <nav aria-label="Хлебные крошки" className="mb-3 text-sm text-muted">
        <Link href="/" className="hover:text-ink">Главная</Link>
        {d.crumbs.map((c, i) =>
          i < d.crumbs.length - 1 ? (
            <span key={c.path}>
              {" / "}
              <Link href={landingHref(c.path)} className="hover:text-ink">{c.name}</Link>
            </span>
          ) : (
            <span key={c.path}> / <span className="text-ink-2">{c.name}</span></span>
          ),
        )}
      </nav>
      {account ? (
        <header className="mt-2 flex items-center gap-3 md:gap-5">
          <Avatar username={account.username} avatar={account.avatar} ring className="size-12 shrink-0 sm:size-16 md:size-20" />
          <h1 className={clsx(
            "min-w-0 flex-1 font-bold leading-tight tracking-tight [overflow-wrap:anywhere] md:text-5xl",
            account.name.length > 16 ? "text-lg sm:text-2xl" : "text-xl sm:text-3xl",
          )}>
            {account.name}
          </h1>
          <ButtonLink href={`/u/${encodeURIComponent(account.username)}`} variant="secondary" className="shrink-0 max-sm:px-3 max-sm:text-sm">
            <span>Витрина<span className="max-sm:sr-only"> бренда</span></span>
          </ButtonLink>
        </header>
      ) : (
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={d.brand ?? d.name} className="h-14 w-40 object-contain object-left md:h-20 md:w-52" />
          ) : category ? d.name : d.brand || d.name}
        </h1>
      )}

      {links.length > 0 && (
        <div className="mt-5 flex flex-col gap-3">
          {links.map((g) => (
            <div key={g.title}>
              <ul aria-label={g.title} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
                {g.links.map((l) => (
                  <li key={l.path}>
                    <Link href={landingHref(l.path)} className="chip inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap px-4 text-sm font-medium">
                      {l.name} <span className="text-muted">{l.count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {!d.sections.length && (
        <EmptyState title="Сейчас здесь пусто">
          <ButtonLink href={searchHref(d, "brands")}>Открыть поиск</ButtonLink>
        </EmptyState>
      )}

      {category ? (
        <div className="mt-5">
          {items.length > 0 && <Masonry items={items} />}
          <div className="mt-6 flex flex-wrap justify-center gap-3 empty:hidden">
            {d.sections.filter(s => s.total > s.items.length).map(s => (
              <ButtonLink key={s.market} href={searchHref(d, s.market, true)} variant="secondary" size="sm">
                {s.market === "resale" ? "Ещё на вторичке" : "Ещё от магазинов"}
              </ButtonLink>
            ))}
          </div>
        </div>
      ) : d.sections.map((s) => (
        <section key={s.market} className="mt-8" aria-labelledby={`section-${s.market}`}>
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id={`section-${s.market}`} className="text-xl font-semibold tracking-tight">
              {SECTION_TITLE[s.market]} <span className="text-base font-normal text-muted">{s.total}</span>
            </h2>
            {s.total > s.items.length && (
              <Link href={searchHref(d, s.market, true)} className="shrink-0 text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink">
                Смотреть все {s.total}
              </Link>
            )}
          </div>
          <Masonry items={s.items} />
        </section>
      ))}

      {articles.length > 0 && (
        <section className="mt-12" aria-labelledby="journal-title">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id="journal-title" className="text-xl font-semibold tracking-tight">
              Почитать в журнале
            </h2>
            <Link href="/journal" className="shrink-0 text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink">
              Все статьи
            </Link>
          </div>
          <div className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((a) => (
              <ArticleCard key={a.slug} a={a} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
