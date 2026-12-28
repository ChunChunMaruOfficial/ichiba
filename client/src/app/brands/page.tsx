import { BrandDirectory, type Shop } from "./brand-directory";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { landingHref, type LandingEntry } from "@/lib/landing";
import { og } from "@/lib/og";
import { jsonLd, serverFetch, SITE_URL } from "@/lib/server";

/**
 * Every brand with a page of its own (enough live items, see seo/landing.ts), A to Я: the way into the brand pages
 * for people who look for a brand and for search engines that follow the links.
 */

const load = async () => {
  // Rendered per request (from cached API data): a build-time copy would fail the build whenever the API being deployed
  // alongside doesn't answer yet, and an empty one would stay cached.
  await connection();
  const all = await serverFetch<LandingEntry[]>("/seo/landings", 600);
  return all && all.filter((e) => e.kind === "brand" && e.brand).sort((a, b) => a.brand!.localeCompare(b.brand!, "ru", { sensitivity: "base" }));
};

const countWord = (n: number) => (n % 100 >= 11 && n % 100 <= 14 ? "брендов" : n % 10 === 1 ? "бренд" : n % 10 >= 2 && n % 10 <= 4 ? "бренда" : "брендов");

export async function generateMetadata(): Promise<Metadata> {
  const [brands, shops] = await Promise.all([load(), serverFetch<Shop[]>("/shops", 60)]);
  const top = [...(brands ?? [])].sort((a, b) => b.count - a.count).slice(0, 4).map((b) => b.brand);
  const description = brands?.length
    ? `Нишевая одежда, обувь и аксессуары в Беларуси. Магазины и ${brands.length} ${countWord(brands.length)} на ichiba, включая ${top.join(", ")}.`
    : "Магазины и бренды одежды в Беларуси. Найдите нишевую одежду и винтаж на ichiba.";
  return {
    title: "Бренды и магазины одежды в Беларуси",
    description,
    alternates: { canonical: `${SITE_URL}/brands` },
    robots: brands?.length || shops?.length ? undefined : { index: false, follow: true },
    openGraph: og("/brands", { title: "Бренды и магазины одежды на ichiba", description }),
  };
}

export default async function BrandsPage({ searchParams }: { searchParams: Promise<{ market?: string }> }) {
  const [brands, directory, params, shops] = await Promise.all([load(), serverFetch<string[][]>("/brands/directory", 3600), searchParams, serverFetch<Shop[]>("/shops", 60)]);
  const resale = params.market === "resale";
  const live = brands ?? [];

  const items = [
    ...live.map(b => ({ url: `${SITE_URL}${landingHref(b.path)}`, name: b.brand })),
    ...(resale ? [] : shops ?? []).map(s => ({ url: `${SITE_URL}/u/${encodeURIComponent(s.username)}`, name: s.name })),
  ];
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: resale ? "Бренды на ichiba" : "Бренды и магазины на ichiba",
      url: `${SITE_URL}/brands`,
      numberOfItems: items.length,
      itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, ...item })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "ichiba", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Бренды", item: `${SITE_URL}/brands` },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-[1280px] px-4 pb-12 pt-4 md:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(ld)} />
      <nav aria-label="Хлебные крошки" className="mb-5 text-sm text-muted">
        <Link href={resale ? "/resale" : "/"} className="hover:text-ink">{resale ? "Вторичка" : "Главная"}</Link> / <span className="text-ink-2">Бренды</span>
      </nav>
      {!resale && <p className="mb-4 max-w-2xl text-ink-2">Ищете нишевую одежду или редкую вещь? Выберите марку, чтобы увидеть её модели, или откройте профиль магазина. <Link href="/sellers" className="underline underline-offset-4">Как начать продавать</Link></p>}
      <BrandDirectory
        shops={resale ? [] : shops ?? []}
        directory={directory ?? []}
        live={live.map((b) => ({ name: b.brand!, href: landingHref(b.path), count: b.count }))}
        resale={resale}
      />
    </div>
  );
}
