"use client";

import clsx from "clsx";
import Link from "next/link";
import { useTelegramShop } from "@/lib/telegram-shop";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { searchHref, useMarketZone, type Zone } from "@/lib/market";
import { usePresence } from "@/lib/presence";
import { usePageScrollLock } from "@/lib/scroll-lock";
import type { Gender, Meta } from "@/lib/types";
import { useBrandSuggestions } from "./brand-picker";
import { useMeta } from "./session";
import { Kamon } from "./shop/kamon";
import { IconChevronDown, IconChevronRight, IconSearch, IconX, useModalFocus } from "./ui";

type Category = Meta["categories"][number];
/** Audience filter of the menu: "" = everything. */
type Audience = Gender | "";
const BRANDS = "__brands__";
const directoryHref = (zone: Zone) => (zone === "resale" ? "/brands?market=resale" : "/brands");

// A catalogue click starts a fresh search. Only the filter drawer combines catalogue choices.
function catalogHref(key: "category" | "subcategory" | "brand", value: string, audience: Audience, zone: Zone) {
  const params = new URLSearchParams({ [key]: value });
  if (audience) params.set("gender", audience);
  return searchHref(params.toString(), zone);
}

const forAudience = (categories: Category[], g: Audience) => (g ? categories.filter((c) => !c.genders || c.genders.includes(g)) : categories);

/** "Все · Женщинам · Мужчинам" switch on top of the menu; the white pill slides to the chosen tab. */
function AudienceTabs({ meta, value, onChange }: { meta: Meta; value: Audience; onChange: (g: Audience) => void }) {
  const tabs: Array<[Audience, string]> = [["", "Все"], ...meta.genders.map((g) => [g.value, g.menu] as [Audience, string])];
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const active = tabs.findIndex(([g]) => g === value);
  // Measured after layout (and again when the menu resizes), so the pill fits each label exactly.
  useLayoutEffect(() => {
    const measure = () => {
      const el = refs.current[active];
      if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    const parent = refs.current[active]?.parentElement;
    if (!parent) return;
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [active]);
  return (
    <div role="tablist" aria-label="Для кого" className="relative flex gap-1 rounded-full bg-paper p-1">
      {pill && (
        <span
          aria-hidden
          className="absolute inset-y-1 rounded-full bg-surface shadow-sm transition-[left,width] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
          style={{ left: pill.left, width: pill.width }}
        />
      )}
      {tabs.map(([g, label], i) => (
        <button
          key={g || "all"}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          aria-selected={value === g}
          onClick={() => onChange(g)}
          onMouseEnter={() => onChange(g)}
          className={clsx("relative flex-1 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm transition-colors duration-300", value === g ? "font-medium text-ink" : "text-ink-2 hover:text-ink", !pill && value === g && "bg-surface shadow-sm")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Pages with their own focused layout: no catalogue bar there. */
const hiddenOn = (p: string) =>
  // `===` rather than startsWith: "/sellers" begins with "/sell" too, and it is a normal page.
  p === "/sell" || p.startsWith("/buy/") || p.startsWith("/welcome") || p.startsWith("/admin") || /^\/messages\/.+/.test(p) || p.endsWith("/edit");

function IconGrid({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className={clsx("size-5", className)} aria-hidden>
      <path d="M4 6h16M4 12h16M4 18h10" />
    </svg>
  );
}

/** Subcategories of one category plus its popular brands, or the brand directory. */
function PanelBody({ meta, active, audience, onNavigate }: { meta: Meta; active: string; audience: Audience; onNavigate: () => void }) {
  const zone = useMarketZone();
  if (active === BRANDS) return <BrandDirectory meta={meta} audience={audience} onNavigate={onNavigate} />;
  const list = forAudience(meta.categories, audience);
  const c = list.find((x) => x.slug === active) ?? list[0];
  const who = meta.genders.find((g) => g.value === audience)?.menu;
  return (
    <div className="flex min-w-0 flex-1 gap-10">
      <div className="min-w-0 flex-1">
        <Link href={catalogHref("category", c.slug, audience, zone)} onClick={onNavigate} className="group mb-4 inline-flex items-center gap-1 text-lg font-semibold hover:text-accent">
          {who && <span className="font-normal text-muted">{who} ·</span>}
          {c.label}
          <IconChevronRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" />
        </Link>
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 xl:grid-cols-3">
          {c.subcategories.map((s) => (
            <li key={s.slug}>
              <Link href={catalogHref("subcategory", s.slug, audience, zone)} onClick={onNavigate} className="block rounded-lg py-1.5 text-[15px] text-ink-2 hover:text-ink">
                {s.label}
              </Link>
            </li>
          ))}
          <li>
            <Link href={catalogHref("category", c.slug, audience, zone)} onClick={onNavigate} className="block rounded-lg py-1.5 text-[15px] font-medium text-accent hover:underline">
              Смотреть все…
            </Link>
          </li>
        </ul>
      </div>
      <div className="hidden w-52 shrink-0 lg:block">
        <p className="mb-3 text-sm text-muted">Популярные бренды</p>
        <ul className="flex flex-col gap-1">
          {meta.brands.slice(0, 9).map((b) => (
            <li key={b}>
              <Link href={catalogHref("brand", b, audience, zone)} onClick={onNavigate} className="block py-1 text-[15px] text-ink-2 hover:text-ink">
                {b}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function BrandDirectory({ meta, audience = "", onNavigate }: { meta: Meta; audience?: Audience; onNavigate: () => void }) {
  const zone = useMarketZone();
  const [q, setQ] = useState("");
  const { items } = useBrandSuggestions(q, !!q.trim(), 24);
  const list = q.trim() ? items : meta.brands;
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg font-semibold">Бренды</p>
        <label className="flex h-10 w-full max-w-xs items-center gap-2 rounded-full border border-line-strong bg-surface px-3.5 focus-within:border-ink">
          <IconSearch className="size-4 text-muted" />
          <span className="sr-only">Найти бренд</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Найти среди 5 000 брендов"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted pointer-coarse:text-base"
          />
        </label>
      </div>
      {list.length === 0 ? (
        <p className="py-6 text-sm text-muted">Такого бренда нет в каталоге — попробуйте поиск по названию</p>
      ) : (
        <ul className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3 xl:grid-cols-4">
          {list.map((b) => (
            <li key={b}>
              <Link href={catalogHref("brand", b, audience, zone)} onClick={onNavigate} className="block truncate py-1.5 text-[15px] text-ink-2 hover:text-ink">
                {b}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Left rail of the mega menu: categories, then brands. Hover or focus switches the right side. */
function Rail({ categories, active, audience, setActive, onNavigate }: { categories: Category[]; active: string; audience: Audience; setActive: (s: string) => void; onNavigate: () => void }) {
  const zone = useMarketZone();
  const row = (key: string, label: string, href: string) => (
    <li key={key}>
      <Link
        href={href}
        onClick={onNavigate}
        onMouseEnter={() => setActive(key)}
        onFocus={() => setActive(key)}
        className={clsx("flex items-center justify-between rounded-xl px-3 py-2 text-[15px]", active === key ? "bg-paper font-medium text-ink" : "text-ink-2 hover:text-ink")}
      >
        {label}
        <IconChevronRight className={clsx("size-4", active === key ? "text-ink" : "text-transparent")} />
      </Link>
    </li>
  );
  return (
    <ul className="flex w-60 shrink-0 flex-col border-r border-line pr-4">
      {forAudience(categories, audience).map((c) => row(c.slug, c.label, catalogHref("category", c.slug, audience, zone)))}
      <li className="my-1.5 border-t border-line" aria-hidden />
      {row(BRANDS, "Бренды", directoryHref(zone))}
    </ul>
  );
}

function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    // pointerdown, not mousedown: iOS Safari fires no mousedown for a tap on a non-clickable area.
    const onDoc = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDoc);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDoc);
    };
  }, [open, close, ref]);
}

function MegaPanel({
  meta,
  active,
  setActive,
  audience,
  setAudience,
  onNavigate,
  closing,
}: {
  meta: Meta;
  active: string;
  setActive: (s: string) => void;
  audience: Audience;
  setAudience: (g: Audience) => void;
  onNavigate: () => void;
  closing: boolean;
}) {
  return (
    <div
      data-closing={closing || undefined}
      // The catalogue on aizome cloth (indigo with seigaiha waves); the shop's crest as a watermark in the corner.
      className="aizome fade-in absolute inset-x-4 top-[calc(100%+8px)] z-50 mx-auto max-w-[1440px] rounded-[28px] shadow-[var(--shadow-float)]"
    >
      <Kamon className="pointer-events-none absolute -bottom-16 -right-10 size-80 text-ink opacity-[0.07]" />
      {/* Tall as the room under the header. Columns scroll each on its own: the category rail and the body, while the
        audience tabs stay pinned — the wheel over the rail flips the category list, not the whole panel. */}
      <div className="relative flex max-h-[calc(100svh-var(--header-h,57px)-2.5rem)] flex-col px-6 py-6">
        <div className="mb-4 w-fit shrink-0">
          <AudienceTabs meta={meta} value={audience} onChange={setAudience} />
        </div>
        <div className="flex min-h-0 flex-1 gap-8">
          <div className="-mr-4 min-h-0 shrink-0 overflow-y-auto pr-4 no-scrollbar">
            <Rail categories={meta.categories} active={active} audience={audience} setActive={setActive} onNavigate={onNavigate} />
          </div>
          <div className="min-w-0 flex-1 overflow-y-auto no-scrollbar">
            <PanelBody meta={meta} active={active} audience={audience} onNavigate={onNavigate} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** "Каталог" button in the sticky header (desktop): the mega menu opens right under the header. */
export function CatalogButton({ anchor }: { anchor: React.RefObject<HTMLElement | null> }) {
  const meta = useMeta();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("");
  const [audience, setAudience] = useState<Audience>("");
  const close = useCallback(() => setOpen(false), []);
  const pop = usePresence(open);
  useDismiss(open, close, anchor);
  // While the panel is open the page beneath holds still: the wheel belongs to the menu's columns, not to the feed.
  usePageScrollLock(pop.mounted && !!meta);
  if (!meta) return <span className="hidden h-11 w-28 md:block" />;
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="true"
        aria-label="Каталог"
        onClick={() => {
          if (!open) setAudience("");
          setActive((a) => a || meta.categories[0].slug);
          setOpen((v) => !v);
        }}
        className={clsx(
          "hidden h-11 shrink-0 items-center gap-2 rounded-full px-3 text-[15px] font-semibold transition-colors md:inline-flex lg:px-4",
          open ? "bg-[#1f3354] text-[#f4efe6]" : "bg-surface shadow-[inset_0_0_0_1px_var(--line-strong)] hover:shadow-[inset_0_0_0_1px_var(--line-control)]",
        )}
      >
        {open ? <IconX className="size-5" /> : <IconGrid />}
        {/* Tablets: the header is tight, the icon alone says it. */}
        <span className="hidden lg:inline">Каталог</span>
      </button>
      {pop.mounted && <MegaPanel meta={meta} active={active || meta.categories[0].slug} setActive={setActive} audience={audience} setAudience={setAudience} onNavigate={close} closing={pop.closing} />}
    </>
  );
}

/**
 * Opens and closes smoothly: the height animates from 0 to the content's own (grid rows 0fr → 1fr), the content
 * fades and slides in. Closed content stays in the page but is inert (not focusable, not read out).
 */
function Expand({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div
      inert={!open}
      className={clsx(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div className={clsx("transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none", open ? "translate-y-0" : "-translate-y-2")}>{children}</div>
      </div>
    </div>
  );
}

/** Mobile catalogue: a drawer with categories that expand into subcategories, and the brand directory. */
export function MobileCatalog() {
  const telegram = useTelegramShop();
  const zone = useMarketZone();
  const meta = useMeta();
  const [open, setOpen] = useState(false);
  const pop = usePresence(open);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [audience, setAudience] = useState<Audience>("");
  const pathname = usePathname();
  const [prevPath, setPrevPath] = useState(pathname);
  if (pathname !== prevPath) {
    setPrevPath(pathname);
    setOpen(false);
  }
  const panel = useRef<HTMLDivElement>(null);
  usePageScrollLock(pop.mounted && !!meta && !hiddenOn(pathname));
  // The page behind the drawer is inert and Tab stays inside it.
  useModalFocus(open, panel);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  if (!meta || hiddenOn(pathname)) return null;
  const close = () => setOpen(false);

  return (
    <>
      <button
        type="button"
        aria-label="Каталог"
        aria-expanded={open}
        onClick={() => {
          setAudience("");
          setOpen(true);
        }}
        className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-ink/5 md:hidden"
      >
        <IconGrid className="size-6" />
      </button>
      {/* Portal: the header's backdrop-filter would otherwise trap position:fixed inside the header box. */}
      {pop.mounted &&
        createPortal(
          <div ref={panel} data-closing={pop.closing || undefined} className="fixed inset-0 z-[60] md:hidden" role="dialog" aria-modal="true" aria-label="Каталог">
            {/* The scrim is for taps; keyboard users have Esc and the ✕, so Tab skips it. */}
            <button type="button" tabIndex={-1} data-modal-close aria-label="Закрыть каталог" className="fade-in absolute inset-0 bg-[var(--scrim)]" onClick={close} />
            <div className="aizome slide-in-left absolute inset-y-0 left-0 flex w-[min(88vw,380px)] flex-col pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-float)]">
              <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
                <p className="font-display text-xl font-bold">Каталог</p>
                <button type="button" data-modal-close aria-label="Закрыть" onClick={close} className="-mr-2 grid size-11 place-items-center rounded-full hover:bg-ink/5">
                  <IconX />
                </button>
              </div>
              {telegram && <nav aria-label="Меню магазина" className="grid shrink-0 grid-cols-2 gap-2 border-b border-line p-3">
                {[
                  ["/wardrobe","Мой гардероб"], ["/telegram","Сводка магазина"],
                  ["/purchases","Мои заказы"], ["/favorites","Избранное"],
                  ["/?mode=swipe","Подбор свайпами"], ["/sales/stats","Статистика"],
                  ["/settings#telegram","Настройки Telegram"], ["/resale","Вторичный рынок"],
                ].map(([href,label]) => <Link key={href} href={href} onClick={close} className="rounded-xl bg-surface px-3 py-2 text-sm">{label}</Link>)}
              </nav>}
              <div className="shrink-0 px-3 pt-3">
                <AudienceTabs meta={meta} value={audience} onChange={setAudience} />
              </div>
              <ul className="flex-1 overflow-y-auto px-2 py-2">
                {forAudience(meta.categories, audience).map((c) => {
                  const isOpen = expanded === c.slug;
                  return (
                    <li key={c.slug} className="border-b border-line last:border-0">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setExpanded(isOpen ? null : c.slug)}
                        className="flex w-full items-center justify-between px-3 py-3.5 text-left text-[16px]"
                      >
                        {c.label}
                        <IconChevronDown className={clsx("size-5 text-muted transition-transform", isOpen && "rotate-180")} />
                      </button>
                      <Expand open={isOpen}>
                        <ul className="grid grid-cols-2 gap-x-3 px-3 pb-3">
                          {c.subcategories.map((s) => (
                            <li key={s.slug}>
                              <Link href={catalogHref("subcategory", s.slug, audience, zone)} onClick={close} className="block py-2 text-[15px] text-ink-2">
                                {s.label}
                              </Link>
                            </li>
                          ))}
                          <li className="col-span-2">
                            <Link href={catalogHref("category", c.slug, audience, zone)} onClick={close} className="block py-2 text-[15px] font-medium text-accent">
                              Смотреть все…
                            </Link>
                          </li>
                        </ul>
                      </Expand>
                    </li>
                  );
                })}
                <li>
                  <button
                    type="button"
                    aria-expanded={expanded === BRANDS}
                    onClick={() => setExpanded(expanded === BRANDS ? null : BRANDS)}
                    className="flex w-full items-center justify-between px-3 py-3.5 text-left text-[16px]"
                  >
                    Поиск по брендам
                    <IconChevronDown className={clsx("size-5 text-muted", expanded === BRANDS && "rotate-180")} />
                  </button>
                  {expanded === BRANDS && (
                    <div className="px-3 pb-3">
                      <BrandDirectory meta={meta} audience={audience} onNavigate={close} />
                    </div>
                  )}
                  <Link href={directoryHref(zone)} onClick={close} className="flex items-center justify-between px-3 py-3.5 text-[16px] font-medium">
                    Бренды
                    <IconChevronRight className="size-5 text-muted" />
                  </Link>
                </li>
              </ul>
              {/* The header's «Открыть лавку» and «Как работает сделка» don't fit a phone's header: they live here. */}
              <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-line px-3 py-3">
                {[
                  ["/sellers", "Открыть лавку"],
                  ["/how-it-works", "Как работает сделка"],
                ].map(([href, label]) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={close}
                    className="flex min-h-12 items-center justify-center rounded-2xl border border-current/25 bg-current/5 px-2 py-2 text-center text-sm font-medium leading-tight text-balance transition-colors hover:bg-current/10 active:bg-current/15"
                  >
                    {label}
                  </Link>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
