"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconSearch, IconX } from "@/components/ui";
import { searchHref } from "@/lib/market";
import { brandLogo, brandNamesWithLogos, normalizeBrand as normalize } from "@/lib/brand-logos";

type LiveBrand = { name: string; href: string; count: number };
type Brand = { name: string; terms: string[]; letter: string; logo?: string };

const letterOf = (s: string) => normalize(s)[0]?.toUpperCase().match(/[A-ZА-Я]/)?.[0] ?? "#";

function buildIndex(directory: string[][], live: LiveBrand[]) {
  const index = new Map<string, Brand>();
  function add(name: string, aliases: string[] = []) {
    const key = normalize(name);
    const id = name.toLowerCase();
    if (!index.has(id)) index.set(id, { name, terms: [key, ...aliases.map(normalize)], letter: letterOf(name), logo: brandLogo(name) });
  }
  for (const [name, ...aliases] of directory) add(name, aliases);
  for (const name of brandNamesWithLogos) add(name);
  for (const item of live) add(item.name);
  const brands = [...index.values()];
  const popular = brands.filter((b) => b.logo);
  brands.sort((a, b) => a.name.localeCompare(b.name, "ru", { sensitivity: "base" }));
  const letters = [...new Set(brands.map((b) => b.letter))].sort();
  const alphabets = [["", ...letters.filter((l) => l < "А")], letters.filter((l) => l >= "А")];
  return { brands, popular, alphabets };
}

export function BrandDirectory({ directory, live, resale }: { directory: string[][]; live: LiveBrand[]; resale: boolean }) {
  const { brands, popular, alphabets } = useMemo(() => buildIndex(directory, live), [directory, live]);
  const [query, setQuery] = useState("");
  const [letter, setLetter] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [limit, setLimit] = useState(100);
  const q = normalize(query);
  const browsing = !letter && !q;
  const matches = browsing ? brands : brands.filter((b) => letter ? b.letter === letter : b.terms.some((t) => t.includes(q)));
  const tiles = browsing ? popular : matches.filter((b) => b.logo);
  const rows = browsing ? brands : matches.filter((b) => !b.logo);
  const href = (b: Brand) => searchHref(`brand=${encodeURIComponent(b.name)}`, resale ? "resale" : "brands");

  function select(initial: string, text = "") {
    setLetter(initial);
    setQuery(text);
    setLimit(100);
    setExpanded(false);
  }

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">Бренды</h1>
        <div className="flex h-12 w-full items-center gap-3 rounded-full border border-line-control bg-surface px-4 focus-within:border-ink sm:max-w-sm">
          <IconSearch className="size-5 shrink-0 text-muted" />
          <input
            aria-label="Найти бренд"
            placeholder="Найти бренд"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
            value={query}
            onChange={(e) => select("", e.target.value)}
          />
          {query && <button type="button" aria-label="Очистить поиск" className="-mr-3 grid size-11 place-items-center" onClick={() => select("")}><IconX className="size-5" /></button>}
        </div>
      </div>
      <nav aria-label="Алфавит" className="no-scrollbar mt-6 flex gap-1 overflow-x-auto border-y border-line py-2 lg:flex-col">
        {alphabets.map((letters) => (
          <div key={letters[0]} className="flex shrink-0 gap-1 lg:gap-0 xl:gap-1">
            {letters.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={l === letter && !q}
                onClick={() => select(l)}
                className="h-10 min-w-9 shrink-0 rounded-full px-2 text-[15px] font-medium hover:bg-ink/5 aria-pressed:bg-ink aria-pressed:text-paper lg:min-w-8 xl:min-w-9"
              >
                {l || "Все"}
              </button>
            ))}
          </div>
        ))}
      </nav>
      {!directory.length && <p className="mt-5 text-muted">Полный справочник временно недоступен. Показываем доступные бренды.</p>}
      <h2 aria-live="polite" className="mb-4 mt-8 text-2xl font-semibold">
        {browsing ? "Популярные бренды" : !matches.length ? "Бренды не найдены" : `${letter || "Найдено"} · ${matches.length}`}
      </h2>
      {tiles.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {tiles.slice(0, browsing && !expanded ? 24 : undefined).map((b) => (
            <li key={b.name}>
              <Link prefetch={false} href={href(b)} className="group flex h-32 flex-col items-center justify-center gap-3 rounded-2xl border border-line bg-[#fffdf9] px-4 text-[#1c1a17] transition-colors hover:border-line-control sm:h-36">
                {/* Local, pre-sized PNGs. The name below is the accessible label. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.logo} alt="" loading="lazy" width={128} height={56} className="h-14 w-full max-w-32 object-contain mix-blend-multiply transition-transform motion-safe:group-hover:scale-105" />
                <span className="text-center text-sm">{b.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {browsing && tiles.length > 24 && (
        <button className="mx-auto mt-5 block rounded-full border border-line-strong px-5 py-2.5 hover:bg-surface" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Свернуть" : `Все популярные бренды · ${tiles.length}`}
        </button>
      )}
      {browsing && !resale && live.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-2xl font-semibold">В продаже на ichiba</h2>
          <ul className="grid grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-3 lg:grid-cols-5">
            {live.map((b) => (
              <li key={b.href}><Link prefetch={false} href={b.href} className="hover:underline">{b.name} <span className="text-muted">{b.count}</span></Link></li>
            ))}
          </ul>
        </section>
      )}
      {browsing && <h2 className="mt-10 text-2xl font-semibold">Все бренды <span className="text-base font-normal text-muted">{brands.length.toLocaleString("ru-RU")}</span></h2>}
      {rows.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-x-5 sm:grid-cols-3 lg:grid-cols-5">
          {rows.slice(0, limit).map((b) => (
            <li key={b.name} className="border-b border-line"><Link href={href(b)} prefetch={false} className="block py-3 wrap-anywhere text-ink-2 hover:text-ink hover:underline">{b.name}</Link></li>
          ))}
        </ul>
      )}
      {rows.length > limit && <button className="mx-auto mt-6 block rounded-full border border-line-strong px-5 py-2.5 hover:bg-surface" onClick={() => setLimit(limit + 100)}>Показать ещё</button>}
      {!matches.length && <button onClick={() => select("")} className="underline underline-offset-4">Показать все бренды</button>}
    </>
  );
}
