"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import useSWRInfinite from "swr/infinite";
import { qs } from "@/lib/api";
import type { Review } from "@/lib/types";
import { ReviewCard } from "./reviews";
import { Stars } from "./trust";
import { Button, Chip, IconX, SheetHandle, useSheetDrag } from "./ui";
import { Select } from "./select";
import { DragRow } from "./drag-row";
import clsx from "clsx";

interface Results {
  items: Review[];
  total: number;
  count: number;
  avg: number | null;
  responsible: boolean;
  variants?: { size: string | null; color: string | null; variantId: string | null }[];
  /** The seller-review endpoint adds responsiveness metrics; the product one does not. */
  metric?: { responseRate: number; avgHours: number | null } | null;
}

const SORTS = [
  ["new", "Сначала новые"],
  ["photo", "Сначала с фото"],
  ["no_photo", "Сначала без фото"],
  ["rating", "Высокий балл"],
] as const;

const RANGES: Array<[string, string, string]> = [
  ["heightMin", "heightMax", "Рост, см"],
  ["weightMin", "weightMax", "Вес, кг"],
];

const PAGE_SIZE = 20;

/**
 * Reviews on the item page, the way the grown-up marketplaces lay them out (Ozon, WB, Lamoda):
 * the block exists only when there is something to read; a summary on top (big mark, stars, count,
 * a bar of the average), then the reviews themselves, and every filter — the sort, the size and
 * variant, the reviewer's build, only-with-photos — hides behind one «Фильтры» button instead of
 * shouting from the page with eight selects. «Показать ещё» accumulates pages (useSWRInfinite),
 * a filter change starts the series over.
 */
export function ProductReviews({ id }: { id?: string }) {
  const [query, setQuery] = useState<Record<string, string>>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  /** Открытый по тапу фото покупателей: картинка + отзыв под ней. */
  const [openPhoto, setOpenPhoto] = useState<{ src: string; review: Review } | null>(null);
  const base = id ? "/listings/" + id + "/reviews" : "/seller/reviews";
  const key = (index: number, prev: Results | null) => {
    // Последняя неполная страница значит, что дальше ничего нет: серию можно закончить.
    if (prev && prev.items.length < PAGE_SIZE) return null;
    return base + qs({ ...query, page: index + 1 });
  };
  const { data: pages, error, size, setSize, mutate } = useSWRInfinite<Results>(key);
  const first = pages?.[0];
  // Подкачка на живых данных может дважды вернуть один отзыв (список шевелится между листами): уникализируем по id,
  // иначе и карточки задвоятся, и ключи фото детей совпадут.
  const items: Review[] = [];
  const seen = new Set<string>();
  for (const p of pages ?? [])
    for (const r of p.items)
      if (!seen.has(r.id)) {
        seen.add(r.id);
        items.push(r);
      }
  const canLoadMore = first ? pages!.length * PAGE_SIZE < first.total : false;
  // Вся лента фото (для листания в попапе) собирается из загруженных отзывов, порядок — как в ленте выше.
  const gallery = useMemo(
    () =>
      items
        .filter((r) => r.photos.length > 0)
        .flatMap((r) => r.photos.map((p) => ({ review: r, src: "/api/review-photos/" + p }))),
    [items],
  );
  const openIdx = Math.max(0, gallery.findIndex((g) => g.src === openPhoto?.src && g.review.id === openPhoto?.review.id));
  void openIdx;
  // Загрузки ещё не было — блок не рисуем вовсе (скелет здесь дёргает страницу продавца).
  if (!first && !error) return null;
  // Нет отзывов о товаре — блока нет: пустая секция на карточке товара не нужна.
  if (first && id && first.count === 0) return null;

  const update = (key: string, value: string) => {
    setQuery((prev) => {
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };
  const activeCount = Object.keys(query).filter((k) => query[k]).length;
  const clearAll = () => setQuery({});
  const noMatch = first && first.count > 0 && items.length === 0;
  const loadingMore = pages && typeof pages[size - 1] === "undefined" && size > 1;

  return (
    <section className="mt-14 md:mt-20" aria-labelledby="product-reviews-title">
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h2 id="product-reviews-title" className="text-xl font-semibold tracking-tight md:text-2xl">
          {id ? "Отзывы о товаре" : "Отзывы покупателей"}
          {first && first.count > 0 && <span className="ml-2 text-base font-normal text-muted">{first.count}</span>}
        </h2>
        {first && first.count > 0 && (
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            className={clsx(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-shadow",
              filtersOpen || activeCount ? "bg-ink text-accent-ink" : "bg-surface shadow-[inset_0_0_0_1px_var(--line-strong)] hover:shadow-[inset_0_0_0_1px_var(--line-control)]",
            )}
          >
            Фильтры{activeCount ? ` · ${activeCount}` : ""}
          </button>
        )}
      </div>

      {/* Слева — компактный счётчик (одна высота с плитками фото), справа — лента фото покупателей.
          На мобилке счётчик едет вместе с фото (один общий DragRow); на компе счётчик стоит на месте. */}
      {first && first.count > 0 && (
        <div className="mt-4">
          {/* Mobile: the summary tile leads the same scrollable row as the photos. */}
          <DragRow viewportClassName="-my-1 md:hidden" className="h-28 gap-2 py-1" snap>
            <div className="flex h-28 w-24 shrink-0 snap-start flex-col items-center justify-center gap-1 rounded-xl bg-surface px-2 shadow-[var(--shadow-paper)]">
              <p className="tabular text-3xl font-semibold leading-none">{first.avg?.toFixed(1) ?? "—"}</p>
              <Stars value={first.avg ?? 0} size="sm" />
              <p className="text-center text-[11px] leading-tight text-muted">{first.count} {pluralReviews(first.count)}</p>
            </div>
            {items
              .filter((r) => r.photos.length > 0)
              .flatMap((r) => r.photos.map((p) => ({ review: r, photo: p })))
              .slice(0, 12)
              .map(({ review, photo }) => (
                <button
                  key={`m:${review.id}:${photo}`}
                  type="button"
                  onClick={() => setOpenPhoto({ src: "/api/review-photos/" + photo, review })}
                  className="relative block h-28 w-28 shrink-0 snap-start overflow-hidden rounded-xl bg-skeleton transition-transform hover:scale-[1.02]"
                  title={`Фото от @${review.author}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={"/api/review-photos/" + photo} alt={`Фото от @${review.author}`} loading="lazy" className="size-full object-cover" />
                </button>
              ))}
          </DragRow>

          {/* Desktop: the summary stands still, only the photos scroll. */}
          <div className="flex items-stretch gap-2 max-md:hidden">
            <div className="flex h-32 w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-xl bg-surface px-2 shadow-[var(--shadow-paper)]">
              <p className="tabular text-3xl font-semibold leading-none">{first.avg?.toFixed(1) ?? "—"}</p>
              <Stars value={first.avg ?? 0} size="sm" />
              <p className="text-center text-[11px] leading-tight text-muted">{first.count} {pluralReviews(first.count)}</p>
            </div>
            {items.some((r) => r.photos.length > 0) && (
              <nav aria-label="Фото покупателей" className="min-w-0 flex-1">
                <DragRow viewportClassName="-my-1" className="h-32 gap-2 py-1" snap>
                  {items
                    .filter((r) => r.photos.length > 0)
                    .flatMap((r) => r.photos.map((p) => ({ review: r, photo: p })))
                    .slice(0, 12)
                    .map(({ review, photo }) => (
                      <button
                        key={`d:${review.id}:${photo}`}
                        type="button"
                        onClick={() => setOpenPhoto({ src: "/api/review-photos/" + photo, review })}
                        className="relative block h-32 w-32 shrink-0 snap-start overflow-hidden rounded-xl bg-skeleton transition-transform hover:scale-[1.02]"
                        title={`Фото от @${review.author}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={"/api/review-photos/" + photo} alt={`Фото от @${review.author}`} loading="lazy" className="size-full object-cover" />
                      </button>
                    ))}
                </DragRow>
              </nav>
            )}
          </div>
        </div>
      )}

      {/* Попап фото: листалка по всем фото отзывов (стрелки, свайп, клавиши ←→), на телефоне закрывается
          тянущейся шторкой (крестик — только десктопу), снизу — отзыв автора фото. */}
      {openPhoto && <PhotoPopup photo={openPhoto} gallery={gallery} onClose={() => setOpenPhoto(null)} />}
      {/* The filters live in a dialog: on phones a bottom sheet (привычный по фильтрам каталога), on a desktop a
          centered popup. The panel itself is shared. */}
      {filtersOpen && id && <FilterSheet id={id} query={query} setQuery={setQuery} first={first} onClose={() => setFiltersOpen(false)} />}

/* The reviews themselves. */
      {error ? (
        <p role="alert" className="mt-5 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger">{error.message}</p>
      ) : !first ? (
        <p className="mt-5 text-sm text-muted">Загружаем отзывы…</p>
      ) : noMatch ? (
        <p className="mt-5 rounded-2xl bg-paper px-4 py-6 text-center text-sm text-ink-2">
          Под выбранные условия отзывов нет.{" "}
          {activeCount > 0 && (
            <button onClick={clearAll} className="font-semibold text-ink underline underline-offset-4">
              Сбросить фильтры
            </button>
          )}
        </p>
      ) : (
        <>
          <ul className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
            {items.map((r) => (
              <ReviewCard key={r.id} review={r} showListing={false} onChange={() => void mutate()} compact />
            ))}
            {loadingMore && items.length > 0 && <li className="h-24 animate-pulse rounded-2xl bg-skeleton" aria-hidden />}
          </ul>
          {canLoadMore && (
            <Button variant="secondary" className="mt-5" loading={!!loadingMore} onClick={() => setSize(size + 1)}>
              Показать ещё
            </Button>
          )}
        </>
      )}

      {!id && first && (
        <div className="mt-5 flex flex-col gap-2 text-sm text-ink-2">
          <Link href="/settings" className="w-fit underline underline-offset-4 hover:text-ink">Настроить уведомления в Telegram</Link>
          <p>
            Ответы за 30 дней · {Math.round((first.metric?.responseRate ?? 0) * 100)}% · Среднее время ответа{" "}
            {first.metric?.avgHours != null ? first.metric.avgHours.toFixed(1) + " ч" : "—"}
          </p>
        </div>
      )}
    </section>
  );
}
/**
 * Фильтры отзывов: на телефоне bottom sheet с тянущейся физикой (useSheetDrag), на десктопе центрованный диалог.
 * Скрим отдельным слоем, крестик только на десктопе — на телефоне закрывают шторкой, тапом мимо и Esc.
 */
/**
 * Попап фото отзывов: лента всех фото, свайп по фото, стрелки и ←→/Esc. На телефоне закрывается тянущейся
 * шторкой (useSheetDrag — как все sheets), крестик показывается только десктопу; тап по тёмному фону тоже закрывает.
 */
function PhotoPopup({ photo, gallery, onClose }: { photo: { src: string; review: Review }; gallery: Array<{ review: Review; src: string }>; onClose: () => void }) {
  const { panel, grab } = useSheetDrag(onClose);
  const start = Math.max(0, gallery.findIndex((g) => g.src === photo.src && g.review.id === photo.review.id));
  const [idx, setIdx] = useState(start);
  const go = (i: number) => {
    if (i >= 0 && i < gallery.length) setIdx(i);
  };
  // Свайп по фото: ≥40px по горизонтали — к соседнему кадру.
  const touch = useRef<{ x: number } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(idx + 1);
      if (e.key === "ArrowLeft") go(idx - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [idx, gallery.length, onClose]);
  const cur = gallery[idx] ?? photo;
  return (
    <div className="fade-in fixed inset-0 z-[80] flex items-center justify-center p-4" onMouseDown={onClose}>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/60 transition-opacity duration-300 ease-out" style={{ opacity: "calc(1 - var(--veil, 0) * 0.6)" }} />
      <figure
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={`Отзыв @${cur.review.author}`}
        onMouseDown={(e) => e.stopPropagation()}
        className="sheet-up relative flex max-h-[92svh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] bg-surface shadow-[var(--shadow-float)]"
      >
        <button
          type="button"
          aria-label="Закрыть"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 hidden size-10 place-items-center rounded-full bg-surface/85 text-ink shadow-[0_2px_10px_rgb(0_0_0/0.3)] backdrop-blur transition-transform hover:scale-105 md:grid"
        >
          <IconX />
        </button>
        {/* Шторочная зона захвата над фото + сама фотолента. */}
        <div {...grab} className="touch-none bg-skeleton md:touch-auto">
          <div className="mx-auto w-fit pb-1 pt-2 md:hidden">
            <SheetHandle />
          </div>
          <div className="relative flex items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={idx}
              src={cur.src}
              alt={`Фото от @${cur.review.author}`}
              className="fade-in mx-auto max-h-[46svh] w-full select-none object-contain"
              onPointerDown={(e) => (touch.current = { x: e.clientX })}
              onPointerUp={(e) => {
                const dx = touch.current ? e.clientX - touch.current.x : 0;
                touch.current = null;
                if (Math.abs(dx) < 40) return;
                go(idx + (dx < 0 ? 1 : -1));
              }}
            />
            {idx > 0 && (
              <button type="button" aria-label="Предыдущее фото" onClick={() => go(idx - 1)} className="absolute left-2 grid size-10 place-items-center rounded-full bg-surface/85 text-ink shadow-sm backdrop-blur transition-transform hover:scale-105">
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="m15 5-7 7 7 7" /></svg>
              </button>
            )}
            {idx < gallery.length - 1 && (
              <button type="button" aria-label="Следующее фото" onClick={() => go(idx + 1)} className="absolute right-2 grid size-10 place-items-center rounded-full bg-surface/85 text-ink shadow-sm backdrop-blur transition-transform hover:scale-105">
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="m9 5 7 7-7 7" /></svg>
              </button>
            )}
          </div>
        </div>
        <figcaption className="flex flex-col gap-2 p-5">
          <div className="flex items-center gap-3">
            <Stars value={cur.review.rating} size="sm" />
            {cur.review.authorHasWardrobe ? (
              <Link href={`/u/${cur.review.author}`} className="text-sm font-medium hover:underline">
                @{cur.review.author}
              </Link>
            ) : (
              <span className="text-sm font-medium">@{cur.review.author}</span>
            )}
            <span className="ml-auto text-xs text-muted">
              {cur.review.size && <>{cur.review.size} · </>}
              {shortAgo(cur.review.createdAt)}
            </span>
          </div>
          {cur.review.text && <p className="whitespace-pre-line text-[15px] leading-relaxed">{cur.review.text}</p>}
          {cur.review.reply && (
            <p className="mt-1 rounded-xl bg-paper px-3 py-2 text-sm text-ink-2">
              <b className="font-semibold">Продавец:</b> {cur.review.reply}
            </p>
          )}
        </figcaption>
      </figure>
    </div>
  );
}

function FilterSheet({ id, query, setQuery, first, onClose }: { id: string; query: Record<string, string>; setQuery: (fn: (prev: Record<string, string>) => Record<string, string>) => void; first?: Results; onClose: () => void }) {
  const { panel, grab } = useSheetDrag(onClose);
  const update = (key: string, value: string) => {
    setQuery((prev) => {
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };
  const activeCount = Object.keys(query).filter((k) => query[k]).length;
  return (
    <div className="fade-in fixed inset-0 z-[60] flex items-end justify-center md:items-center md:p-6" onMouseDown={onClose}>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/40 transition-opacity duration-300 ease-out" style={{ opacity: "calc(1 - var(--veil, 0) * 0.6)" }} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Фильтры отзывов"
        onMouseDown={(e) => e.stopPropagation()}
        className="sheet-up relative flex max-h-[90svh] w-full flex-col overflow-hidden rounded-t-3xl bg-surface md:max-h-[86svh] md:max-w-2xl md:rounded-[28px] md:shadow-[var(--shadow-float)]"
      >
        <div {...grab} className="touch-none border-b border-line px-5 pb-3 pt-4 md:touch-auto">
          <SheetHandle />
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold">Фильтры отзывов</h3>
            <button type="button" aria-label="Закрыть" onClick={onClose} className="-mr-2 hidden rounded-full p-2 hover:bg-ink/5 md:block">
              <IconX />
            </button>
          </div>
        </div>
        <div className="overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Сортировка</span>
              <Select value={query.sort ?? "new"} onChange={(v: string) => update("sort", v === "new" ? "" : v)} options={SORTS.map(([v, l]) => ({ value: v, label: l }))} />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Размер</span>
              <Select
                value={query.size ?? ""}
                onChange={(v: string) => update("size", v)}
                options={[{ value: "", label: "Все размеры" }, ...[...new Set(first?.variants?.map((v) => v.size).filter(Boolean))].map((s) => ({ value: s as string, label: s as string }))]}
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">Вариант</span>
              <Select
                value={query.variant ?? ""}
                onChange={(v: string) => update("variant", v)}
                options={[
                  { value: "", label: "Все варианты" },
                  ...(first?.variants
                    ?.filter((v) => v.variantId)
                    .map((v) => ({ value: v.variantId!, label: [v.size, v.color].filter(Boolean).join(" · ") || "Стандартный" })) ?? []),
                ]}
              />
            </label>
            <fieldset className="grid gap-1.5 text-sm">
              <legend className="font-medium">Покупатель</legend>
              {RANGES.map(([minKey, maxKey, label]) => (
                <div key={label} className="flex items-center gap-2">
                  <span className="w-20 shrink-0 text-muted">{label}</span>
                  <input
                    className="h-9 w-full min-w-0 rounded-lg border border-line bg-paper px-2 tabular outline-none focus:border-indigo"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={400}
                    placeholder="от"
                    aria-label={`${label} от`}
                    value={query[minKey] ?? ""}
                    onChange={(e) => update(minKey, e.target.value)}
                  />
                  <span className="text-muted">—</span>
                  <input
                    className="h-9 w-full min-w-0 rounded-lg border border-line bg-paper px-2 tabular outline-none focus:border-indigo"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={400}
                    placeholder="до"
                    aria-label={`${label} до`}
                    value={query[maxKey] ?? ""}
                    onChange={(e) => update(maxKey, e.target.value)}
                  />
                </div>
              ))}
            </fieldset>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Chip active={query.photos === "true"} onClick={() => update("photos", query.photos === "true" ? "" : "true")}>
              Только с фото
            </Chip>
            {activeCount > 0 && (
              <button type="button" onClick={() => setQuery(() => ({}))} className="inline-flex items-center gap-1 text-sm text-ink-2 underline underline-offset-4 hover:text-ink">
                <IconX className="size-3.5" /> Сбросить всё
              </button>
            )}
          </div>
        </div>
        <div className="border-t border-line px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <Button block size="lg" onClick={onClose}>
            {activeCount ? "Применить" : "Показать"}
          </Button>
        </div>
      </div>
    </div>
  );
}


const pluralReviews = (n: number) => (n % 100 >= 11 && n % 100 <= 14 ? "отзывов" : n % 10 === 1 ? "отзыв" : n % 10 >= 2 && n % 10 <= 4 ? "отзыва" : "отзывов");

/** The average against five: one amber band, quietly labelled. */
/** Короткое «сколько прошло» для попапа: полных подписей здесь не нужно. */
function shortAgo(iso: string) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
  if (s < 86400) return `${Math.floor(s / 3600)} ч назад`;
  const d = Math.floor(s / 86400);
  if (d < 30) return `${d} дн назад`;
  return new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });
}
