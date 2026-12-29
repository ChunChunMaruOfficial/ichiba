"use client";

import { BackHeading } from "@/components/back-heading";
import { CollectionShelf, PriceDrops } from "@/components/buyer-overview";
import { Omamori } from "@/components/shop/omamori";
import clsx from "clsx";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { AddToCollection, CollectionTile, NewCollectionModal } from "@/components/collections";
import { Masonry, MasonrySkeleton } from "@/components/masonry";
import { RequireAuth } from "@/components/require-auth";
import { WardrobeCards, TitleWithKanji } from "@/components/sections";
import { HeadingAction, ButtonLink, Chip, EmptyState, ErrorState, IconCheck, IconCheckCircle, IconFilter, IconPlus, Modal, Skeleton } from "@/components/ui";
import { plural } from "@/lib/labels";
import { usePresence } from "@/lib/presence";
import type { Card, CollectionSummary, Cover, SellerSummary } from "@/lib/types";

const SORTS = [
  ["recent", "Недавно добавленные"],
  ["cheap", "Дешевле"],
  ["expensive", "Дороже"],
  ["available", "Сначала доступные"],
] as const;
type Sort = (typeof SORTS)[number][0];

type Tab = "items" | "collections" | "following";
const TABS: Array<[Tab, string]> = [
  ["items", "Все вещи"],
  ["collections", "Коллекции"],
  ["following", "Подписки"],
];

export default function FavoritesPage() {
  return (
    <RequireAuth reason="чтобы добавлять вещи в избранное">
      {() => (
        <Suspense>
          <Favorites />
        </Suspense>
      )}
    </RequireAuth>
  );
}

/** Favorites (frame 11): moodboard of saved items, private collections, and new items from wardrobes I follow. */
function Favorites() {
  const params = useSearchParams();
  const tab = (TABS.find(([k]) => k === params.get("tab"))?.[0] ?? "items") as Tab;
  const change = (key: string, value: string) => {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    window.history.replaceState(null, "", window.location.pathname + (next.size ? "?"+next : ""));
  };
  const setTab = (t: Tab) => change("tab", t === "items" ? "" : t);
  const { data } = useSWR<{ total: number; priceDropped?: number; reserved?: number }>("/favorites?sort=recent");
  const sort = SORTS.find(([key]) => key === params.get("sort"))?.[0] ?? "recent";
  const onlyAvailable = params.get("available") === "1";
  const options = new URLSearchParams();
  if (sort !== "recent") options.set("sort", sort);
  if (onlyAvailable) options.set("available", "1");
  const query = options.toString();

  const heading = (
      <TitleWithKanji kanji="好み">
        <h1 className="text-[clamp(1.25rem,6.6vw,1.875rem)] font-bold tracking-tight md:text-4xl">
          Избранное{data && <span className="ml-2 text-xl font-normal text-muted max-[420px]:hidden">· {data.total}</span>}
        </h1>
      </TitleWithKanji>
  );
  return (
    <div className="page-wide py-6 md:py-10">
      {params.get("space") === "want" ? (
        <BackHeading href="/wardrobe" label="Мой гардероб" action={<HeadingAction href="/purchases" icon="orders" label="Мои заказы" />}>
          {heading}
        </BackHeading>
      ) : heading}
      {tab === "items" && <CollectionShelf query={query} openAll={() => setTab("collections")} />}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="flex min-w-0 items-center gap-2">
          <IconChip active={onlyAvailable} onClick={() => change("available", onlyAvailable ? "" : "1")} label="Только доступные">
            <IconCheckCircle className="size-5" />
          </IconChip>
          <SortMenu value={sort} onChange={(v) => change("sort", v === "recent" ? "" : v)} />
          <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />
          <div className="no-scrollbar flex min-w-0 gap-2 overflow-x-auto p-2" role="tablist">
            {TABS.map(([key, label]) => (
              <Chip className="shrink-0 whitespace-nowrap" key={key} role="tab" aria-selected={tab === key} active={tab === key} onClick={() => setTab(key)}>
                {label}
              </Chip>
            ))}
          </div>
        </div>
        {/* What changed since the last visit, at the right end of the tabs row (under the title, not beside it). */}
        {data && ((tab !== "items" && (data.priceDropped ?? 0) > 0) || (data.reserved ?? 0) > 0) && <ShopNews priceDropped={tab === "items" ? 0 : data.priceDropped ?? 0} reserved={data.reserved ?? 0} />}
      </div>
      <div className="mt-6">
        {tab === "items" ? (
          <SavedItems sort={sort} onlyAvailable={onlyAvailable} />
        ) : tab === "collections" ? (
          <Collections query={query} />
        ) : (
          <FollowingFeed query={query} />
        )}
      </div>
    </div>
  );
}

/** Round seal with a brush label on top and the count in the middle, stamped slightly askew. */
function CountSeal({ kanji, n, ink }: { kanji: string; n: number; ink?: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid size-[74px] shrink-0 -rotate-[8deg] place-items-center rounded-full border-[2.5px] ${ink ? "border-ink text-ink" : "border-shu text-shu"}`}
    >
      <span className={`grid size-[62px] place-content-center rounded-full border ${ink ? "border-ink/40" : "border-shu/40"} text-center`}>
        <span className="font-brush text-[13px] leading-none tracking-[0.1em]">{kanji}</span>
        <span className="tabular font-display text-[26px] font-bold leading-none">{n > 99 ? "99+" : n}</span>
      </span>
    </span>
  );
}

/**
 * News from the shop: what changed in favourites since the last visit, beside the title — seals on the paper,
 * 値下 (price cut) in cinnabar, 予約 (reserved) in ink.
 */
function ShopNews({ priceDropped, reserved, className }: { priceDropped: number; reserved: number; className?: string }) {
  return (
    <div className={clsx("flex flex-wrap items-center gap-x-8 gap-y-3", className)}>
      {priceDropped > 0 && (
        <div className="flex items-center gap-3">
          <CountSeal kanji="値下" n={priceDropped} />
          <div>
            <p className="font-display text-[17px] font-bold leading-tight">Цена снижена</p>
            <p className="text-sm text-ink-2">
              у {priceDropped} {plural(priceDropped, "вещи", "вещей", "вещей")} из избранного
            </p>
          </div>
        </div>
      )}
      {reserved > 0 && (
        <div className="flex items-center gap-3">
          <CountSeal kanji="予約" n={reserved} ink />
          <div>
            <p className="font-display text-[17px] font-bold leading-tight">{plural(reserved, "Забронирована", "Забронированы", "Забронированы")}</p>
            <p className="text-sm text-ink-2">
              {reserved} {plural(reserved, "вещь", "вещи", "вещей")} — если сделка сорвётся, мы напишем
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/** A round chip holding just an icon; `active` dyes it like a chosen chip. */
function IconChip({ active, label, children, ...rest }: { active?: boolean; label: string; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-pressed={active} aria-label={label} title={label} className="chip grid size-10 shrink-0 place-items-center" {...rest}>
      {children}
    </button>
  );
}

/**
 * The sorting behind one icon: a sheet from the bottom on phones, a small menu under the icon on wider screens.
 * The icon is dyed like a chosen chip while the order is not the default one.
 */
function SortMenu({ value, onChange }: { value: Sort; onChange: (v: Sort) => void }) {
  const [open, setOpen] = useState<"menu" | "sheet" | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const pop = usePresence(open === "menu", 120);
  const choose = (v: Sort) => {
    onChange(v);
    setOpen(null);
  };
  // The menu closes on a click elsewhere and on Esc.
  useEffect(() => {
    if (open !== "menu") return;
    const onDown = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const options = (
    <ul role="listbox" aria-label="Сортировка" className="flex flex-col">
      {SORTS.map(([v, label]) => {
        const on = v === value;
        return (
          <li key={v} role="option" aria-selected={on}>
            <button
              type="button"
              onClick={() => choose(v)}
              className={clsx("flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[15px] transition-colors hover:bg-ink/[0.06] md:py-2.5", on ? "font-semibold text-ink" : "text-ink-2")}
            >
              <span className={clsx("grid size-5 shrink-0 place-items-center rounded-full", on && "bg-shu text-on-shu")}>{on && <IconCheck className="size-3.5" />}</span>
              {label}
            </button>
          </li>
        );
      })}
    </ul>
  );
  return (
    <div ref={wrap} className="relative">
      <IconChip
        active={value !== "recent"}
        label={`Сортировка: ${SORTS.find(([v]) => v === value)?.[1]}`}
        aria-haspopup="listbox"
        aria-expanded={!!open}
        onClick={() => setOpen(open ? null : matchMedia("(min-width: 768px)").matches ? "menu" : "sheet")}
      >
        <IconFilter className="size-5" />
      </IconChip>
      {pop.mounted && (
        <div data-closing={pop.closing || undefined} className="panel menu-pop absolute left-0 top-[calc(100%+8px)] z-50 w-60 rounded-2xl p-1.5" style={{ transformOrigin: "top left" }}>
          <p className="px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-muted">Сортировка</p>
          {options}
        </div>
      )}
      <Modal open={open === "sheet"} onClose={() => setOpen(null)} title="Сортировка">
        {options}
      </Modal>
    </div>
  );
}

function SavedItems({ sort, onlyAvailable }: { sort: Sort; onlyAvailable: boolean }) {
  const [organize, setOrganize] = useState<string>();
  const { data, error, mutate } = useSWR<{ items: Card[]; total: number; reserved: number; priceDropped: number }>(`/favorites?sort=${sort}${onlyAvailable ? "&available=1" : ""}`);
  return (
    <>
      {organize && <AddToCollection open listingId={organize} onClose={() => setOrganize(undefined)} />}
      <div className="mt-6">
        {error ? (
          <ErrorState message="Не удалось загрузить избранное" onRetry={() => mutate()} />
        ) : !data ? (
          <MasonrySkeleton />
        ) : data.items.length === 0 ? (
          <EmptyState art={<Omamori className="mb-2 h-44" />} title={onlyAvailable ? "В избранном пока нет доступных вещей" : "Здесь появятся вещи, которые вы сохраните"} hint={onlyAvailable ? "Выключите фильтр, чтобы увидеть остальные вещи." : "Нажмите ♡ или свайпните вправо — мы сообщим, если вещь подешевеет или её зарезервируют"}>
            <ButtonLink href="/">Смотреть вещи</ButtonLink>
            <ButtonLink href="/?mode=swipe" variant="secondary">
              Режим «Свайп»
            </ButtonLink>
          </EmptyState>
        ) : (
          <>
          <PriceDrops items={data.items} />
          <h2 className="mb-4 text-xl font-bold">Сохранённые вещи</h2>
          <Masonry items={data.items} overlayPos="tl" overlay={card => (
            <button type="button" aria-label={`В подборку избранного: ${card.title}`} title="В подборку избранного" onClick={() => setOrganize(card.id)} className="on-photo grid size-9 place-items-center rounded-full text-indigo">
              <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M3 6h7l2 2h9v12H3zM12 11v6m-3-3h6" /></svg>
            </button>
          )} />
          </>
        )}
      </div>
    </>
  );
}

function Collections({query}:{query:string}) {
  const { data, mutate } = useSWR<{ items: CollectionSummary[] }>(query ? `/collections?${query}` : "/collections");
  const [creating, setCreating] = useState(false);
  return (
    <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <button onClick={() => setCreating(true)} className="flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong text-ink-2 hover:border-ink hover:text-ink">
          <IconPlus className="size-6" />
          Новая коллекция
        </button>
        {!data ? [0, 1, 2].map((i) => <Skeleton key={i} className="aspect-square rounded-2xl" />) : data.items.map((c) => <CollectionTile key={c.id} c={c} query={query} />)}
      </div>
      {data && data.items.length === 0 && <p className="mt-6 text-sm text-muted">{new URLSearchParams(query).has("available") ? "Нет коллекций с доступными вещами." : "Подборок пока нет."}</p>}
      <NewCollectionModal open={creating} onClose={() => setCreating(false)} onCreated={() => mutate()} />
    </>
  );
}

function FollowingFeed({query}:{query:string}) {
  const { data, error, mutate } = useSWR<{ items: Card[]; total: number; following: number }>(`/following/feed?limit=48&${query}`);
  const sellers = useSWR<{ items: Array<SellerSummary & { collage: (Cover | null)[] }> }>("/following");
  if (error) return <ErrorState message="Не удалось загрузить подписки" onRetry={() => mutate()} />;
  if (!data) return <MasonrySkeleton />;
  if (data.following === 0) {
    return (
      <EmptyState title="Вы пока ни на кого не подписаны">
        <ButtonLink href="/">Смотреть гардеробы</ButtonLink>
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-10">
      {sellers.data && sellers.data.items.length > 0 && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">Гардеробы · {sellers.data.items.length}</h2>
          <WardrobeCards wardrobes={sellers.data.items} onFollowChange={() => (void sellers.mutate(), void mutate())} />
        </section>
      )}
      <section>
        <h2 className="mb-4 text-lg font-semibold">Новое от подписок</h2>
        {data.items.length === 0 ? <p className="text-sm text-muted">Пока нет новых вещей.</p> : <Masonry items={data.items} />}
      </section>
    </div>
  );
}
