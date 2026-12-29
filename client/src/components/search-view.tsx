"use client";

import { DetectCity } from "./detect-city";
import { PreferredSizeFields } from "./preferred-size-fields";
import clsx from "clsx";
import { DemandResults } from "./demand-results";
import { SearchLoading } from "./search-loading";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import { useBrandSuggestions } from "@/components/brand-picker";
import { Masonry, MasonrySkeleton } from "@/components/masonry";
import { CardRow, SectionHeader } from "@/components/sections";
import { useMeta, useSession } from "@/components/session";
import { Button, Chip, EmptyState, ErrorState, IconChevronLeft, IconFilter, IconHanger, IconX, Input, Modal, SheetHandle, useModalFocus, useSheetDrag } from "@/components/ui";
import { brandLogo } from "@/lib/brand-logos";
import { api, qs } from "@/lib/api";
import { useInfiniteCards, useSentinel } from "@/lib/hooks";
import { CONDITION_LABEL, items as itemsLabel } from "@/lib/labels";
import { usePresence } from "@/lib/presence";
import { usePageScrollLock } from "@/lib/scroll-lock";
import type { Card, Meta, PreferredSizes, SearchInterpretation } from "@/lib/types";
import { Select, SortSelect } from "@/components/select";
import { IconCameraSearch, PhotoSearchButton, usePhotoSearch } from "@/components/photo-search-button";
import { DragRow } from "@/components/drag-row";
import { searchBase, type Zone } from "@/lib/market";
import { photoSearchResult } from "@/lib/photo-search";

const LIST_KEYS = ["category", "subcategory", "style", "gender", "size", "condition", "color", "brand"] as const;
type ListKey = (typeof LIST_KEYS)[number];
/**
 * `market`: brands when absent (they don't stand next to people's closets); «resale» for a search started on
 * «Вторичка»; «all» only when the person turns on «Искать и на вторичке» / «Искать и среди брендов».
 */
type Market = "resale" | "all";
/** The market the search started from: «all» switched on from «Вторичка» goes back there when switched off. */
type From = "resale";
type Filters = Record<ListKey, string[]> & { city?: string; seller?: string; price_min?: string; price_max?: string; available: "0" | "1"; my_size?: "1"; market?: Market; from?: From };

/** Порядок выдачи: «Для вас» — по умолчанию (персональный рейтинг; гости получают обычную свежесть на сервере). */
export const DEFAULT_SORT = "for_you";
const SORTS = [
  [DEFAULT_SORT, "Для вас"],
  ["new", "Сначала новые"],
  ["cheap", "Дешевле"],
  ["expensive", "Дороже"],
  ["popular", "Популярные"],
] as const;
/** В адресе сортировка по умолчанию не пишется. */
const sortParam = (v: string) => (v === DEFAULT_SORT ? undefined : v);

// Items without a chosen gender fit anyone and show up under both «Женское» and «Мужское».
const GENDERS = [
  ["FEMALE", "Женское"],
  ["MALE", "Мужское"],
] as const;

function readFilters(sp: URLSearchParams): Filters {
  const list = (k: string) => (sp.get(k) ?? "").split(",").filter(Boolean);
  return {
    category: list("category"),
    subcategory: list("subcategory"),
    style: list("style"),
    gender: list("gender"),
    size: list("size"),
    condition: list("condition"),
    color: list("color"),
    brand: list("brand"),
    city: sp.get("city") ?? undefined,
    seller: sp.get("seller") ?? undefined,
    price_min: sp.get("price_min") ?? undefined,
    price_max: sp.get("price_max") ?? undefined,
    available: sp.get("available") === "0" ? "0" : "1",
    my_size: sp.get("my_size") === "1" ? "1" : undefined,
    market: sp.get("market") === "resale" || sp.get("market") === "all" ? (sp.get("market") as Market) : undefined,
    from: sp.get("from") === "resale" ? "resale" : undefined,
  };
}

/** Cleared filters, still in the market the search started from. */
const cleared = (f: Filters): Filters => ({ ...readFilters(new URLSearchParams()), market: homeMarket(f) });
/** Where the search started: «Вторичка» (resale) or the brands (undefined). */
const homeMarket = (f: Filters): Market | undefined => (f.market === "resale" || f.from === "resale" ? "resale" : undefined);

/**
 * Search happens on the feed pages themselves: «Вторичка» searches on /resale, the brands on / — the address gains
 * the query and the page shows the results in place of its feed (app/search only forwards old links here).
 */
const useBase = () => (usePathname() === "/resale" ? "/resale" : "/");

/** The filters in the address; on /resale the market is the page's own unless the address says «all». */
function useFilters(sp: { toString(): string }, base: string) {
  return useMemo(() => {
    const f = readFilters(new URLSearchParams(sp.toString()));
    if (base === "/resale" && !f.market) f.market = "resale";
    return f;
  }, [sp, base]);
}

/** The address of a search on `base`: the page's own market needs no parameter. */
function searchUrl(base: string, f: Filters, extra: Record<string, string | undefined> = {}) {
  const sp = new URLSearchParams(filterQuery(f, extra).replace(/^\?/, ""));
  if (base === "/resale" && sp.get("market") === "resale") sp.delete("market");
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

const SEARCH_KEYS = [...LIST_KEYS, "q", "sort", "nl", "raw", "market", "city", "seller", "price_min", "price_max", "available", "my_size"];
/** Whether the address asks for a search rather than the page's feed. */
export function useSearching() {
  const sp = useSearchParams();
  // `sort` is not a search mark: the feed itself is ordered («Для вас» first), the sort menu lives on it always.
  return SEARCH_KEYS.filter((k) => k !== "sort").some((k) => sp.has(k));
}

const filterQuery = (f: Filters, extra: Record<string, string | undefined> = {}) =>
  qs({ ...extra, ...Object.fromEntries(LIST_KEYS.map((k) => [k, f[k]])), city: f.city, seller: f.seller, price_min: f.price_min, price_max: f.price_max, available: f.available === "0" ? "0" : undefined, my_size: f.my_size, market: f.market, from: f.market === "all" ? f.from : undefined });

function activeChips(f: Filters, meta?: Meta): Array<{ key: string; label: string; remove: (f: Filters) => Filters }> {
  const out: Array<{ key: string; label: string; remove: (f: Filters) => Filters }> = [];
  const without = (k: ListKey, v: string) => (x: Filters) => ({ ...x, [k]: x[k].filter((y) => y !== v) });
  for (const v of f.category) out.push({ key: `c:${v}`, label: meta?.categories.find((c) => c.slug === v)?.label ?? v, remove: without("category", v) });
  for (const v of f.subcategory) out.push({ key: `sc:${v}`, label: meta?.categories.flatMap((c) => c.subcategories).find((x) => x.slug === v)?.label ?? v, remove: without("subcategory", v) });
  for (const v of f.style) out.push({ key: `st:${v}`, label: v, remove: without("style", v) });
  for (const v of f.gender) out.push({ key: `g:${v}`, label: GENDERS.find(([g]) => g === v)?.[1] ?? v, remove: without("gender", v) });
  for (const v of f.size) out.push({ key: `s:${v}`, label: v, remove: without("size", v) });
  for (const v of f.condition) out.push({ key: `q:${v}`, label: CONDITION_LABEL[v as keyof typeof CONDITION_LABEL] ?? v, remove: without("condition", v) });
  for (const v of f.color) out.push({ key: `col:${v}`, label: meta?.colors.find((c) => c.value === v)?.label ?? v, remove: without("color", v) });
  for (const v of f.brand) out.push({ key: `b:${v}`, label: v, remove: without("brand", v) });
  if (f.price_min || f.price_max) {
    const label = f.price_min && f.price_max ? `${f.price_min}–${f.price_max} BYN` : f.price_max ? `до ${f.price_max} BYN` : `от ${f.price_min} BYN`;
    out.push({ key: "price", label, remove: (x) => ({ ...x, price_min: undefined, price_max: undefined }) });
  }
  if (f.city) out.push({ key: "city", label: f.city, remove: (x) => ({ ...x, city: undefined }) });
  if (f.seller) out.push({ key: "seller", label: `@${f.seller}`, remove: (x) => ({ ...x, seller: undefined }) });
  if (f.my_size) out.push({ key: "my_size", label: "Мой размер", remove: (x) => ({ ...x, my_size: undefined }) });
  if (f.market === "all") out.push({ key: "market", label: f.from === "resale" ? "Вместе с брендами" : "Вместе со вторичкой", remove: (x) => ({ ...x, market: homeMarket(x), from: undefined }) });
  return out;
}

function toggle(list: string[], v: string) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

// Defined outside FilterPanel so inputs inside keep focus between renders.
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    // A <legend> would sit on the section's top edge, ignoring the padding: a plain heading keeps its distance from the line.
    <div role="group" aria-label={title} className="border-b border-line py-5 last:border-0">
      <p className="mb-3 text-sm font-semibold">{title}</p>
      {children}
    </div>
  );
}

/** `photo`: refining a search by photo, which stays in the market it was made in (no market switch). */
function FilterPanel({ value, onChange, meta, photo }: { value: Filters; onChange: (f: Filters) => void; meta: Meta; photo?: boolean }) {
  const shoes = value.category.includes("shoes");
  const [brandQuery, setBrandQuery] = useState("");
  const suggestions = useBrandSuggestions(brandQuery, !!brandQuery.trim(), 16);
  const brands = useMemo(
    () => Array.from(new Set([...value.brand, ...(brandQuery.trim() ? suggestions.items : meta.brands.slice(0, 20))])),
    [meta.brands, value.brand, brandQuery, suggestions.items],
  );
  const pills = (key: ListKey, options: ReadonlyArray<readonly [string, string]>) => (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, label]) => (
        <Chip key={v} active={value[key].includes(v)} onClick={() => onChange({ ...value, [key]: toggle(value[key], v) })}>
          {label}
        </Chip>
      ))}
    </div>
  );

  return (
    <div>
      <Group title="Категория">{pills("category", meta.categories.map((c) => [c.slug, c.label] as const))}</Group>
      <Group title="Для кого">{pills("gender", GENDERS)}</Group>
      <Group title="Цена, BYN">
        <div className="flex items-center gap-3">
          <Input inputMode="numeric" placeholder="от" aria-label="Цена от" value={value.price_min ?? ""} onChange={(e) => onChange({ ...value, price_min: e.target.value.replace(/\D/g, "") || undefined })} />
          <span className="text-muted">—</span>
          <Input inputMode="numeric" placeholder="до" aria-label="Цена до" value={value.price_max ?? ""} onChange={(e) => onChange({ ...value, price_max: e.target.value.replace(/\D/g, "") || undefined })} />
        </div>
      </Group>
      <Group title="Размер">
        <div className="flex flex-col gap-3">
          {pills("size", meta.sizes.ALPHA.map((s) => [s, s] as const))}
          {pills("size", meta.sizes.RU.map((s) => [s, s] as const))}
          {shoes && pills("size", meta.sizes.SHOE_EU.map((s) => [s, s] as const))}
          {(value.category.includes("jeans") || value.category.includes("trousers")) && pills("size", meta.sizes.JEANS_W.map((s) => [s, s] as const))}
        </div>
      </Group>
      <Group title="Состояние">{pills("condition", meta.conditions.map((c) => [c.value, c.label] as const))}</Group>
      <Group title="Цвет">
        {/* Auto-fill columns wide enough for the longest label ("Разноцветный"), so names never overlap. */}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-2 gap-y-4">
          {meta.colors.map((c) => {
            const active = value.color.includes(c.value);
            return (
              <button key={c.value} type="button" aria-pressed={active} onClick={() => onChange({ ...value, color: toggle(value.color, c.value) })} className="flex min-w-0 flex-col items-center gap-1.5 text-xs">
                <span className={clsx("size-8 rounded-full border", active ? "ring-2 ring-ink ring-offset-2" : "border-line-strong")} style={{ background: c.hex }} />
                <span className={clsx("w-full text-center leading-tight [overflow-wrap:anywhere]", active ? "font-semibold" : "text-ink-2")}>{c.label}</span>
              </button>
            );
          })}
        </div>
      </Group>
      <Group title="Бренд">
        <Input plain placeholder="Найти среди 5 000 брендов…" value={brandQuery} onChange={(e) => setBrandQuery(e.target.value)} className="mb-3" />
        <div className="flex flex-wrap gap-2">
          {brands.map((b) => (
            <Chip key={b} active={value.brand.includes(b)} onClick={() => onChange({ ...value, brand: toggle(value.brand, b) })}>
              {b}
            </Chip>
          ))}
          {brandQuery && !brands.some((b) => b.toLowerCase() === brandQuery.toLowerCase()) && (
            <Chip onClick={() => (onChange({ ...value, brand: [...value.brand, brandQuery] }), setBrandQuery(""))}>+ «{brandQuery}»</Chip>
          )}
        </div>
      </Group>
      <Group title="Город">
        <Select aria-label="Город" value={value.city ?? ""} onChange={(v) => onChange({ ...value, city: v || undefined })} options={[{ value: "", label: "Любой" }, ...meta.cities.map((c) => ({ value: c, label: c }))]} />
        <DetectCity onPick={city => onChange({ ...value, city })} />
      </Group>
      <Group title="Продавец">
        <Input caption="Ник продавца" placeholder="@alex…" value={value.seller ?? ""} onChange={(e) => onChange({ ...value, seller: e.target.value.replace(/^@/, "") || undefined })} />
      </Group>
      <SwitchRow last={photo} title="Только доступные" hint="Без забронированных вещей" checked={value.available === "1"} onChange={(on) => onChange({ ...value, available: on ? "1" : "0" })} />
      {/* The last switch: brands and «Вторичка» are searched apart unless the person mixes them on purpose. */}
      {!photo && <MarketSwitch value={value} onChange={onChange} />}
    </div>
  );
}

/** A filter that is on or off: a title, a quiet hint and a sliding switch. */
function SwitchRow({ title, hint, checked, onChange, last }: { title: string; hint: string; checked: boolean; onChange: (on: boolean) => void; last?: boolean }) {
  return (
    <label className={clsx("flex cursor-pointer items-center justify-between gap-4 py-5", !last && "border-b border-line")}>
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
      <input type="checkbox" role="switch" className="wa-switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function MarketSwitch({ value, onChange }: { value: Filters; onChange: (f: Filters) => void }) {
  const home = homeMarket(value);
  return (
    <SwitchRow
      last
      title={home === "resale" ? "Искать и среди брендов" : "Искать и на вторичке"}
      hint={home === "resale" ? "Покажем и вещи из раздела «Бренды и магазины»" : "Покажем и вещи из раздела «Вторичка»"}
      checked={value.market === "all"}
      onChange={(on) => onChange({ ...value, market: on ? "all" : home, from: on ? (home as From | undefined) : undefined })}
    />
  );
}

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  initial: Filters;
  onApply: (f: Filters) => void;
  q: string;
  meta: Meta;
  /** Search by photo: its ranked ids and sorting, so the live count counts among them. */
  scope?: { ids: string; sort: string };
}

/**
 * Mounted only while open (plus its exit animation), so the draft always starts from the current filters. Drawn on the
 * body: the chip row it is opened from is a sticky bar with a transform, inside which «fixed» would mean the bar.
 */
function FilterDrawer(props: DrawerProps) {
  const { mounted, closing } = usePresence(props.open);
  if (!mounted || typeof document === "undefined") return null;
  return createPortal(<FilterDrawerPanel {...props} closing={closing} />, document.body);
}

function FilterDrawerPanel({ open, onClose, initial, onApply, q, meta, scope, closing }: DrawerProps & { closing: boolean }) {
  const [draft, setDraft] = useState(initial);
  const [count, setCount] = useState<number | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  const { panel: sheetPanel, grab: sheetGrab } = useSheetDrag(onClose, open);
  usePageScrollLock(true);
  useModalFocus(open, sheetPanel);
  // Live "Показать N вещей" with 300 ms debounce (frame 07).
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      api<{ total: number }>(`/search${filterQuery(draft, { q: q || undefined, limit: "1", ...scope })}`, { signal: ctrl.signal })
        .then((r) => setCount(r.total))
        .catch(() => {});
    }, 300);
    return () => (clearTimeout(t), ctrl.abort());
  }, [draft, q, open, scope]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || sheetPanel.current?.closest("[inert]")) return;
      e.preventDefault();
      closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, sheetPanel]);
  return (
    <div data-closing={closing || undefined} data-sheet-layer className="fade-in fixed inset-0 z-[60]" onMouseDown={onClose}>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/40 transition-opacity duration-300 ease-out" style={{ opacity: "calc(1 - var(--veil, 0) * 0.6)" }} />
      <div data-sheet-viewport className="flex items-end md:items-stretch md:justify-end">
        <div ref={sheetPanel} data-sheet-fill role="dialog" aria-modal="true" aria-label="Фильтры" onMouseDown={(e) => e.stopPropagation()} className="sheet-up relative flex h-[90%] min-h-0 w-full flex-col overflow-hidden rounded-t-3xl bg-surface md:h-full md:w-[420px] md:rounded-none">
          <div {...sheetGrab} className="shrink-0 touch-none border-b border-line px-5 pb-4 pt-3 md:touch-auto md:pt-4">
            <SheetHandle />
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Фильтры</h2>
              <button aria-label="Закрыть" onClick={onClose} className="-m-2 hidden rounded-full p-2 hover:bg-ink/5 md:block">
                <IconX />
              </button>
            </div>
          </div>
          <div data-sheet-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">
            <FilterPanel value={draft} onChange={setDraft} meta={meta} photo={!!scope} />
          </div>
          <div className="flex shrink-0 gap-3 border-t border-line px-5 py-4 pb-[calc(1rem+var(--sheet-safe-bottom))]">
            <Button variant="secondary" onClick={() => setDraft(cleared(draft))}>
              Сбросить
            </Button>
            <Button block onClick={() => (onApply(draft), onClose())}>
              {count == null ? "Показать" : count === 0 ? "Ничего не найдено" : `Показать ${itemsLabel(count)}`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The sorting of the search in the address, for the right end of a feed page's chip row. */
function SearchSort() {
  const router = useRouter();
  const sp = useSearchParams();
  const base = useBase();
  const q = sp.get("q") ?? "";
  const sort = sp.get("sort") ?? DEFAULT_SORT;
  const filters = useFilters(sp, base);
  return (
    <SortSelect
      value={sort}
      defaultValue={DEFAULT_SORT}
      onChange={(v) => router.replace(searchUrl(base, filters, { nl: sp.get("nl") ?? undefined, raw: sp.get("raw") ?? undefined, q: q || undefined, sort: sortParam(v) }), { scroll: false })}
      options={SORTS.map(([v, l]) => ({ value: v, label: l }))}
    />
  );
}

/** Into a search from the feed: a new page, so Back returns to the feed; within a search: the same page. */
function useFeedNavigate() {
  const router = useRouter();
  const sp = useSearchParams();
  const base = useBase();
  const searching = useSearching();
  const q = sp.get("q") ?? "";
  const sort = sp.get("sort") ?? DEFAULT_SORT;
  return (f: Filters) => {
    const url = searchUrl(base, f, { nl: sp.get("nl") ?? undefined, raw: sp.get("raw") ?? undefined, q: q || undefined, sort: sortParam(sort) });
    if (searching) router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  };
}

/**
 * The «Мой размер» chip of a feed page's control row: it toggles the my-size filter (opens the sizes modal when none
 * are set yet). Sits in the scrolling row of chips; «Фильтры» is pinned at the row's right end.
 * A choice turns the page into a search (the address gains the query, the results take the feed's place); the feed's
 * own chips bring it back.
 */
export function MySizeChip() {
  const navigate = useFeedNavigate();
  const sp = useSearchParams();
  const base = useBase();
  const meta = useMeta();
  const filters = useFilters(sp, base);
  const { requireAuth, refresh } = useSession();
  const [sizeOpen, setSizeOpen] = useState(false);
  const [draft, setDraft] = useState<PreferredSizes>({});
  const [saving, setSaving] = useState(false);
  const [sizeError, setSizeError] = useState("");
  return (
    <>
      <Chip
        active={!!filters.my_size}
        onClick={() =>
          requireAuth((user) => {
            if (filters.my_size || Object.values(user.sizes ?? {}).some((sizes) => sizes?.length)) {
              navigate({ ...filters, my_size: filters.my_size ? undefined : "1" });
              return;
            }
            setDraft({});
            setSizeError("");
            setSizeOpen(true);
          })
        }
      >
        Мой размер
      </Chip>
      <Modal
        open={sizeOpen}
        onClose={() => {
          if (!saving) setSizeOpen(false);
        }}
        title="Ваши размеры"
        width="md:max-w-md"
      >
        <p className="mb-4 text-sm text-ink-2">Выберите хотя бы один размер, чтобы показать подходящие вам вещи.</p>
        <div className="grid gap-4">
          {meta ? <PreferredSizeFields meta={meta} sizes={draft} onChange={setDraft} /> : <p>Загружаем размеры…</p>}
          {sizeError && (
            <p role="alert" className="text-sm text-danger">
              {sizeError}
            </p>
          )}
          <Button
            loading={saving}
            disabled={saving || !Object.values(draft).some((v) => v?.length)}
            onClick={async () => {
              setSaving(true);
              setSizeError("");
              try {
                await api("/users/me", { method: "PATCH", body: { sizes: draft } });
                await refresh();
                setSizeOpen(false);
                navigate({ ...filters, my_size: "1" });
              } catch (e) {
                setSizeError(e instanceof Error ? e.message : "Не удалось сохранить размеры");
              } finally {
                setSaving(false);
              }
            }}
          >
            Показать вещи моего размера
          </Button>
        </div>
      </Modal>
    </>
  );
}

/** Equal desktop side columns keep the selection centered even when the controls have different widths. */
export function FeedToolbar({ children, swipeMode = false }: { children: React.ReactNode; swipeMode?: boolean }) {
  const navigate = useFeedNavigate();
  const sp = useSearchParams();
  const base = useBase();
  const meta = useMeta();
  const filters = useFilters(sp, base);
  const chips = activeChips(filters, meta);
  const q = sp.get("q") ?? "";
  const [drawer, setDrawer] = useState(false);
  // The footer's «Поиск и фильтры» is a link to /?filters=1: whenever the flag appears in the address (fresh arrival
  // or a click while already on this page), the drawer opens; closing takes the flag out again, so the link — its
  // job done once — still works on the next click. The integrated history.replaceState keeps useSearchParams true.
  const flagged = sp.get("filters") === "1";
  const close = () => {
    setDrawer(false);
    if (flagged) {
      const url = new URL(window.location.href);
      url.searchParams.delete("filters");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  };
  const selected = chips.filter((c) => c.key !== "my_size");
  const showSelection = !swipeMode && selected.length > 0;
  return (
    <>
      <div className="under-header z-30 -mx-4 px-4 pb-3 pt-4 md:-mx-6 md:px-6">
        <div className={clsx("flex items-center gap-3", showSelection && "lg:grid lg:grid-cols-[minmax(18rem,1fr)_minmax(0,auto)_minmax(18rem,1fr)]")}>
          {children}
          {showSelection && (
            <div className="hidden min-w-0 items-center gap-2 lg:flex">
              <DragRow viewportClassName="min-w-0" className="items-center gap-2 py-1">
                {selected.map((c) => {
                  const logo = c.key.startsWith("b:") && brandLogo(c.label);
                  const solo = logo && chips.length === 1;
                  return (
                    <Chip key={c.key} onClick={() => navigate(c.remove(filters))} aria-label={`Убрать фильтр ${c.label}`}
                      title={c.label} className={clsx("pr-3", solo && "h-11", logo && "gap-3")}>
                      {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logo} alt="" className={clsx("object-contain", solo ? "h-7 w-24" : "h-5 w-16")} />
                      ) : c.label}
                      <IconX className="size-3.5 text-ink-2" />
                    </Chip>
                  );
                })}
              </DragRow>
              <button className="shrink-0 px-2 text-sm text-ink-2 underline underline-offset-4" onClick={() => navigate(cleared(filters))}>
                Сбросить всё
              </button>
            </div>
          )}
          {!swipeMode && (
            <div className="flex shrink-0 items-center justify-end gap-3">
              <Chip onClick={() => setDrawer(true)} className="relative max-md:w-9 max-md:justify-center max-md:px-0" aria-label={`Фильтры${chips.length ? `, активно: ${chips.length}` : ""}`}>
                <IconFilter className="size-5" />
                <span className="max-md:sr-only">Фильтры</span>
                {chips.length > 0 && <span className="tabular grid min-w-4.5 place-items-center rounded-full bg-shu px-1 text-[10px] font-semibold leading-4 text-on-shu max-md:absolute max-md:-right-0.5 max-md:-top-1">{chips.length}</span>}
              </Chip>
              <SearchSort />
            </div>
          )}
        </div>
      </div>
      {meta && <FilterDrawer open={drawer || flagged} onClose={close} initial={filters} onApply={(f) => navigate(f)} q={q} meta={meta} />}
    </>
  );
}

/** The results of the search in the address, in place of the page's feed; the chip row above is the page's own. */
export function SearchResults() {
  const {requireAuth}=useSession();
  const [saved,setSaved]=useState("");
  const [failed,setFailed]=useState("");
  const router = useRouter();
  const sp = useSearchParams();
  const page = useBase();
  const meta = useMeta();
  const q = sp.get("q") ?? "";
  const sort = sp.get("sort") ?? DEFAULT_SORT;
  const filters = useFilters(sp, page);
  const [drawer, setDrawer] = useState(false);

  const chips = activeChips(filters, meta);
  // «Мой размер» is not repeated as a removable chip: the pressed «Мой размер» button in the control row already
  // switches it off, a second pill saying the same thing twice. When it is the only filter, the row (and
  // «Сбросить всё», which would reset just that toggle) disappears altogether.
  const shownChips = chips.filter((c) => c.key !== "my_size");
  const hasQuery = sp.has("nl") || !!q || chips.length > 0 || sp.has("sort") || sp.has("market");
  const base = filterQuery(filters, { q: q || undefined, sort });

  // Natural-language search: a phrase is turned into filters first («платье на свадьбу до 50» → Платья · Classic · до 50 BYN).
  const nlFrom = sp.get("nl");
  const wantsParse = !!q && sp.get("raw") !== "1" && !nlFrom && q.trim().split(/\s+/).length >= 2;
  const parse = useSWR(wantsParse ? (["/ai/search-parse", q] as const) : null, ([url, text]) => api<SearchInterpretation>(url, { body: { q: text } }), { revalidateOnFocus: false, dedupingInterval: 3_600_000, keepPreviousData: false });
  const interpreted = wantsParse && parse.data?.status === "ok" ? parse.data : null;
  const parsing = wantsParse && !parse.data && !parse.error;
  useEffect(() => {
    if (!interpreted) return;
    const p = interpreted.filters;
    const merged: Filters = {
      ...filters,
      ...Object.fromEntries(LIST_KEYS.map((k) => [k, p[k].length ? p[k] : filters[k]])),
      city: p.city ?? filters.city,
      price_min: p.price_min != null ? String(p.price_min) : filters.price_min,
      price_max: p.price_max != null ? String(p.price_max) : filters.price_max,
    } as Filters;
    router.replace(searchUrl(page, merged, { q: p.q || undefined, nl: q, sort: sortParam(sort) }), { scroll: false });
  }, [interpreted, filters, q, sort, router, page]);

  const results = useInfiniteCards<{ items: Card[]; total: number; relax: { filter: string; label: string; count: number } | null }>((offset) =>
    hasQuery && !parsing && !interpreted ? `/search${base}${base ? "&" : "?"}offset=${offset}&limit=24` : null,
  );
  const sentinel = useSentinel(results.loadMore, !results.done);
  const fresh = useSWR<{ items: Card[] }>(hasQuery && results.data && results.total === 0 ? `/feed?chip=new&limit=8&market=${homeMarket(filters) ?? "brands"}` : null);

  const navigate = (f: Filters, extra: { q?: string; sort?: string } = {}) => {
    const nextQ = extra.q ?? q;
    const nextSort = extra.sort ?? sort;
    router.replace(searchUrl(page, f, { nl: extra.q === undefined ? nlFrom ?? undefined : undefined, raw: sp.get("raw") ?? undefined, q: nextQ || undefined, sort: sortParam(nextSort) }), { scroll: false });
  };

  const relax = results.pages[0]?.relax;
  const phrase = nlFrom ?? q;
  const demandTerm = [phrase,...chips.filter(c=>c.key!=="market").map(c=>c.label)].filter(Boolean).join(" · ").slice(0,180);

  return (
    <>
      <h1 className="sr-only">{phrase ? `Поиск: ${phrase}` : "Поиск вещей"}</h1>
      {!parsing && !interpreted && (phrase || chips.length>0) && <div className="mb-4 flex justify-end text-sm font-semibold text-indigo">
        {saved===base ? <a href="/wardrobe?space=seek">Сохранено · В гардероб →</a> : <button onClick={()=>requireAuth(()=>{void api("/closet/search",{body:{query:base,label:[phrase,...chips.map(c=>c.label)].filter(Boolean).join(" · ").slice(0,160)}}).then(()=>setSaved(base)).catch(()=>setFailed(base))})}>{failed===base?"Не сохранено · Повторить":"+ Сохранить поиск"}</button>}
      </div>}
      {shownChips.length > 0 && (
        <DragRow viewportClassName="-mx-4 md:-mx-6 lg:hidden" className="items-center gap-2 px-4 pb-4 pt-1 md:px-6">
          {/* A chosen filter is a plain chip with a cross, not a pressed one: the pressed look (indigo, the cinnabar
              seal on the corner) is for a choice among chips, and its seal stuck out of the row. */}
          {shownChips.map((c) => (
            <Chip key={c.key} onClick={() => navigate(c.remove(filters))} aria-label={`Убрать фильтр ${c.label}`} className="pr-3">
              {c.label} <IconX className="size-3.5 text-ink-2" />
            </Chip>
          ))}
          <button className="shrink-0 px-2 text-sm text-ink-2 underline underline-offset-4" onClick={() => navigate(cleared(filters))}>
            Сбросить всё
          </button>
        </DragRow>
      )}

      {!hasQuery ? null : parsing || interpreted || (!results.data && !results.error) ? (
        <SearchLoading />
      ) : results.error ? (
        <ErrorState message="Не удалось загрузить результаты" onRetry={() => results.mutate()} />
      ) : results.total === 0 ? (
        <>
          <DemandResults key={demandTerm + filters.market} term={demandTerm} market={filters.market} total={results.total}></DemandResults>
          <section className="flex min-h-svh flex-col items-center justify-center px-4 pb-[16svh] text-center">
            <IconHanger className="mb-5 size-10 text-shu" />
            <h2 className="font-display text-3xl font-semibold text-ink">Вещей не найдено</h2>
            <p className="mt-3 max-w-md text-pretty break-words text-ink-2">
              {phrase ? `Попробуйте сократить запрос «${phrase}» или изменить фильтры.` : "Попробуйте изменить фильтры."}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button variant="secondary" onClick={() => setDrawer(true)}>
                Изменить фильтры
              </Button>
              {relax && (
                <Button
                  onClick={() => {
                    const f = { ...filters } as Filters & Record<string, unknown>;
                    if (relax.filter === "q") return navigate(f, { q: "" });
                    if ((LIST_KEYS as readonly string[]).includes(relax.filter)) f[relax.filter as ListKey] = [];
                    else if (relax.filter === "price_max") Object.assign(f, { price_min: undefined, price_max: undefined });
                    else f[relax.filter] = undefined;
                    navigate(f);
                  }}
                >
                  {relax.filter === "q" ? "Искать без слов" : "Убрать фильтр"} · {itemsLabel(relax.count)}
                </Button>
              )}
            </div>
          </section>
          {fresh.data && fresh.data.items.length > 0 && (
            <section className="pb-12">
              <SectionHeader kanji="新着" title="Посмотрите новинки" href={page + "?chip=new"} />
              <CardRow items={fresh.data.items} />
            </section>
          )}
        </>
      ) : (
        <div className={clsx("transition-opacity", results.isValidating && !results.loadingMore && "opacity-50")}>
          <DemandResults key={demandTerm + filters.market} term={demandTerm} market={filters.market} total={results.total}><Masonry items={results.items} source="search" pending={results.loadingMore ? "row" : 0} /></DemandResults>
          <div ref={sentinel} className="flex h-24 flex-col items-center justify-center gap-2 text-sm text-muted">
            {!results.loadingMore && `Показано ${results.items.length} из ${results.total}`}
          </div>
        </div>
      )}

      {meta && <FilterDrawer open={drawer} onClose={() => setDrawer(false)} initial={filters} onApply={(f) => navigate(f)} q={q} meta={meta} />}
    </>
  );
}

const noSubscribe = () => () => {};

const PHOTO_SORTS = [
  ["similar", "Похожие"],
  ["new", "Сначала новые"],
  ["cheap", "Дешевле"],
  ["expensive", "Дороже"],
  ["popular", "Популярные"],
] as const;

/**
 * Results of a search by photo (lib/photo-search.ts), the way Wildberries shows them: a search bar with the photo's
 * thumbnail (× drops it) and «Уточните, что ищете» for words that narrow the items down, then sorting («Похожие»
 * keeps the photo's ranking) and the filters. All of it goes through /search?ids=… over the ranked items.
 */
export function PhotoResults({ id }: { id: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const page = useBase();
  const meta = useMeta();
  // Kept in this tab's storage: unknown while rendering on the server (undefined), null when gone.
  const result = useSyncExternalStore(
    noSubscribe,
    () => photoSearchResult(id),
    () => undefined,
  );
  const q = sp.get("q") ?? "";
  const sort = sp.get("sort") ?? "similar";
  const filters = useMemo(() => readFilters(new URLSearchParams(sp.toString())), [sp]);
  const chips = activeChips(filters, meta).filter((c) => c.key !== "market");
  const [drawer, setDrawer] = useState(false);
  const [input, setInput] = useState(q);
  const [prevQ, setPrevQ] = useState(q);
  if (q !== prevQ) {
    setPrevQ(q);
    setInput(q);
  }
  const inputRef = useRef<HTMLInputElement>(null);
  // One photo-search instance for this view: paste into the refine field starts a fresh photo search, and the
  // «Загрузить фото» empty state shares the spinner.
  const photo = usePhotoSearch();
  // The market shown: the one searched, or the other one switched to (its ranking came with the same answer).
  const zone: Zone = filters.market === "resale" ? "resale" : "brands";
  const shown = result?.other && result.other.market === zone && filters.market !== "all" ? result.other.ids : result?.ids;
  const ids = shown?.join(",") ?? "";
  const photoTerm = ["По фото",q,...activeChips(filters,meta).map(c=>c.label)].filter(Boolean).join(" · ").slice(0,180);
  const scope = useMemo(() => ({ ids, sort }), [ids, sort]);

  const navigate = (f: Filters, extra: { q?: string; sort?: string } = {}) => {
    const nextQ = extra.q ?? q;
    const nextSort = extra.sort ?? sort;
    router.replace(`${page}${filterQuery(f, { photo: id, q: nextQ || undefined, sort: nextSort !== "similar" ? nextSort : undefined })}`, { scroll: false });
  };
  const reset = () => router.push(searchBase(result?.market ?? "brands"));

  const base = filterQuery(filters, { q: q || undefined, ids, sort });
  const results = useInfiniteCards<{ items: Card[]; total: number }>((offset) => (ids ? `/search${base}&offset=${offset}&limit=24` : null));
  const sentinel = useSentinel(results.loadMore, !results.done);
  const refined = !!q || chips.length > 0;

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-6">
      <div className="under-header z-30 -mx-4 px-4 pb-2 pt-3 md:-mx-6 md:px-6">
        <form
          role="search"
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            inputRef.current?.blur();
            navigate(filters, { q: input.trim() });
          }}
        >
          <button type="button" aria-label="Назад" onClick={() => (window.history.length > 1 ? router.back() : reset())} className="-ml-2 grid size-10 shrink-0 place-items-center rounded-full text-ink hover:bg-ink/5">
            <IconChevronLeft className="size-6" />
          </button>
          <label className="flex h-[52px] min-w-0 flex-1 items-center gap-2 rounded-2xl border border-line-strong bg-surface pl-1.5 pr-3 transition-colors focus-within:border-ink">
            {result && (
              <span className="flex shrink-0 items-center gap-0.5 rounded-xl bg-paper p-1 pr-0.5">
                {result.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={result.thumb} alt={result.label ? `Ваше фото: ${result.label}` : "Ваше фото"} className="size-9 rounded-lg object-cover" />
                ) : (
                  <span className="grid size-9 place-items-center rounded-lg bg-surface text-muted">
                    <IconCameraSearch className="size-5" />
                  </span>
                )}
                <button type="button" aria-label="Убрать фото" title="Убрать фото" onClick={reset} className="grid size-7 place-items-center rounded-full text-muted hover:bg-ink/5 hover:text-ink">
                  <IconX className="size-4" />
                </button>
              </span>
            )}
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={photo.onPaste}
              placeholder="Уточните, что ищете"
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
              enterKeyHint="search"
              aria-label="Уточните, что ищете"
              maxLength={100}
            />
            {input && (
              <button type="button" aria-label="Стереть" onClick={() => (setInput(""), q && navigate(filters, { q: "" }))} className="-mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-ink/5 hover:text-ink">
                <IconX className="size-4" />
              </button>
            )}
          </label>
        </form>
        <div className="mt-2 flex items-center justify-between gap-4">
          <Select variant="text" aria-label="Сортировка" value={sort} onChange={(v) => navigate(filters, { sort: v })} options={PHOTO_SORTS.map(([v, l]) => ({ value: v, label: l }))} />
          <button type="button" onClick={() => setDrawer(true)} className="-mx-1 inline-flex h-9 items-center gap-1.5 rounded-lg px-1 text-[15px] font-semibold text-ink hover:text-indigo">
            Фильтры{chips.length ? ` · ${chips.length}` : ""}
            <IconFilter className="size-[18px]" />
          </button>
        </div>
        {result?.other && (
          <div role="group" aria-label="Где искать" className="mt-1 flex gap-2 py-1">
            {(["brands", "resale"] as const).map((m) => (
              <Chip key={m} active={zone === m} onClick={() => zone !== m && navigate({ ...filters, market: m === "resale" ? "resale" : undefined, from: undefined })}>
                {m === "brands" ? "Бренды" : "Вторичка"}
              </Chip>
            ))}
          </div>
        )}
        {chips.length > 0 && (
          <DragRow viewportClassName="mt-1" className="items-center gap-2 py-1">
            {chips.map((c) => (
              <button key={c.key} onClick={() => navigate(c.remove(filters))} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-ink px-3 text-sm text-accent-ink">
                {c.label} <IconX className="size-3.5" />
                <span className="sr-only">убрать фильтр</span>
              </button>
            ))}
          </DragRow>
        )}
      </div>

      <div className="pb-6 pt-2">
        {result === undefined ? (
          <MasonrySkeleton />
        ) : !result ? (
          <EmptyState title="Результаты устарели" hint="Загрузите фото ещё раз — найдём похожие вещи">
            <PhotoSearchButton search={photo} className="h-11 gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-accent-ink hover:text-accent-ink">
              <IconCameraSearch className="size-5" /> Загрузить фото
            </PhotoSearchButton>
          </EmptyState>
        ) : !shown?.length ? (
          <EmptyState title="Похожих вещей пока нет" />
        ) : results.error ? (
          <ErrorState message="Не удалось загрузить результаты" onRetry={() => results.mutate()} />
        ) : !results.data ? (
          <MasonrySkeleton />
        ) : results.total === 0 ? (
          <><DemandResults key={photoTerm + filters.market} term={photoTerm} market={filters.market} total={results.total}></DemandResults><EmptyState title={q ? `Среди похожих нет «${q}»` : "Среди похожих ничего не нашли"} hint="Попробуйте другие слова или фильтры">
            {refined && <Button onClick={() => navigate(cleared(filters), { q: "" })}>Показать все похожие</Button>}
          </EmptyState></>
        ) : (
          <>
            {result.notClothing && !refined && <p className="mb-4 text-sm text-muted">Не получилось точно понять, что за вещь, — показываем похожие по виду. Лучше всего работает фото вещи целиком при хорошем свете.</p>}
            <div className={clsx("transition-opacity", results.isValidating && !results.loadingMore && "opacity-50")}>
              <DemandResults key={photoTerm + filters.market} term={photoTerm} market={filters.market} total={results.total}><Masonry items={results.items} source="search" pending={results.loadingMore ? "row" : 0} /></DemandResults>
              <div ref={sentinel} className="flex h-24 flex-col items-center justify-center gap-2 text-sm text-muted">
                {!results.loadingMore && `Показано ${results.items.length} из ${results.total}`}
              </div>
            </div>
          </>
        )}
      </div>

      {meta && result && <FilterDrawer open={drawer} onClose={() => setDrawer(false)} initial={filters} onApply={(f) => navigate(f)} q={q} meta={meta} scope={scope} />}
    </div>
  );
}
