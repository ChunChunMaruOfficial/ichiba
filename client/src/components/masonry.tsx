"use client";

import clsx from "clsx";
import { usePrefs } from "@/lib/prefs";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useHydrated } from "@/lib/countdown";
import type { Card } from "@/lib/types";
import { ItemCard } from "./item-card";

/** Columns for a list this wide: the last breakpoint it reaches. */
const columnsFor = (breakpoints: [number, number][], width: number) => breakpoints.filter(([min]) => width >= min).at(-1)?.[1] ?? breakpoints[0][1];

function useColumns(breakpoints: [number, number][]) {
  const ref = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(breakpoints[0][1]);
  // Measured before the first paint: otherwise a list shown again (back, a tab switch) is painted in the default
  // columns first and then rearranged under the reader's eyes.
  useLayoutEffect(() => {
    const w = ref.current?.getBoundingClientRect().width;
    if (w) setCols(columnsFor(breakpoints, w));
  }, [breakpoints]);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setCols(columnsFor(breakpoints, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [breakpoints]);
  return { ref, cols };
}

const DEFAULT_BREAKPOINTS: [number, number][] = [[0, 2], [700, 3], [1000, 4], [1400, 5]];
/**
 * The same breakpoints as container queries, for the server HTML: the list's width is unknown until the browser
 * measures it, and rendering 2 columns that then become 4 shifted the whole page (CLS). Literal strings so Tailwind
 * generates them; custom breakpoints fall back to their first column count.
 */
const CSS_COLUMNS = "columns-2 @[700px]:columns-3 @[1000px]:columns-4 @[1400px]:columns-5";
const cssColumns = (breakpoints: [number, number][]) => (breakpoints === DEFAULT_BREAKPOINTS ? CSS_COLUMNS : undefined);

/** Items dealt to the columns: each goes to the currently shortest one (photos keep their proportions). */
function dealColumns(items: Card[], cols: number, extra: number, pending: number) {
  const columns = Array.from({ length: cols }, () => ({ items: [] as (Card | number)[], h: 0 }));
  // Append placeholder indices after real cards so loading another page never moves an existing item.
  for (let i = 0; i < items.length + pending; i++) {
    const item = i < items.length ? items[i] : i - items.length;
    const ratio = typeof item === "number" ? previewRatio(item) : item.cover ? item.cover.height / item.cover.width : 1.25;
    const target = columns.reduce((min, c) => (c.h < min.h ? c : min), columns[0]);
    target.items.push(item);
    target.h += ratio + extra;
  }
  return columns.map((c) => c.items);
}

/**
 * Masonry that keeps reading order: each item goes to the currently shortest column
 * (photos keep their original proportions — frame 07 "порядок результатов важен").
 *
 * One CSS multi-column box whose children are the cards, column after column, with a forced column break before the
 * first card of each column (globals.css, .masonry-break). Every card stays a child of the same box under its own key
 * whatever the column count, so a new count, a resize or hydration only moves cards: none is mounted again, and a
 * photo already on screen is never replaced by a fresh copy. (Before, the server's CSS columns were swapped for
 * per-column wrappers after hydration: every card and photo was created anew, and the largest paint waited for the
 * page's JavaScript.)
 *
 * The server can't measure the list, so its HTML deals the cards for the first breakpoint (two columns on the default
 * grid, a phone's) with breaks that hold only while the list is that narrow (.masonry-break-narrow); wider lists
 * balance the same order into their container-query column count until the measured layout takes over.
 */
export function Masonry({
  items,
  source,
  breakpoints = DEFAULT_BREAKPOINTS,
  gap = 16,
  overlay,
  overlayPos = "tr",
  eager = true,
  pending = 0,
}: {
  items: Card[];
  source?: "feed" | "search" | "wardrobe";
  breakpoints?: [number, number][];
  gap?: number;
  /** Extra control pinned to a card's top-right corner (the owner's menu in a wardrobe). */
  overlay?: (card: Card) => React.ReactNode;
  /** Which top corner the overlay pins to: "tl" keeps the right one free for a card's own seals. */
  overlayPos?: "tr" | "tl";
  /** The first cards of each column load first and at high priority. Off for a list that starts below the fold. */
  eager?: boolean;
  /** One row for pagination or a fixed count for the initial grid. */
  pending?: number | "row";
}) {
  const { ref, cols } = useColumns(breakpoints);
  const hydrated = useHydrated();
  // Detailed cards carry a caption: a little more room between rows, and the caption's height in the column balance.
  const detailed = usePrefs().prefs.cardStyle === "detailed";
  const rowGap = detailed ? gap * 1.5 : gap;
  // Text block under grid cards adds roughly the height of 0.45 of a square photo.
  const extra = detailed ? 0.45 : 0.08;
  // Server HTML and hydration: the first breakpoint's count, laid out by container queries; then the measured one.
  const responsive = !hydrated && !!cssColumns(breakpoints);
  const count = hydrated ? cols : breakpoints[0][1];
  const placeholders = pending === "row" ? count : pending;
  const columns = useMemo(() => dealColumns(items, count, extra, placeholders), [items, count, extra, placeholders]);
  const card = (item: Card, eager: boolean) =>
    overlay ? (
      <div className="relative">
        <ItemCard card={item} source={source} eager={eager} />
        <div className={clsx("absolute top-2.5", overlayPos === "tl" ? "left-2.5" : "right-2.5")}>{overlay(item)}</div>
      </div>
    ) : (
      <ItemCard card={item} source={source} eager={eager} />
    );
  return (
    <div ref={ref} className="@container">
      {placeholders > 0 && <span role="status" className="sr-only">Загружаем вещи…</span>}
      <div aria-busy={placeholders > 0} className={responsive ? CSS_COLUMNS : undefined} style={{ columnGap: gap, columnCount: responsive ? undefined : count }}>
        {/* One flat list: keys only hold inside their own array, so a card moving to another column's array would be
            created anew (photo downloaded and painted again) when the column count changes after hydration. */}
        {columns.flatMap((column, c) =>
          column.map((item, j) => (
            <div
              key={typeof item === "number" ? `placeholder-${item}` : item.id}
              className={clsx("break-inside-avoid", c > 0 && j === 0 && (responsive ? "masonry-break-narrow" : "masonry-break"))}
              style={{ marginBottom: rowGap }}
            >
              {typeof item === "number" ? (
                <CardSkeleton index={item} column={c} detailed={detailed} />
              ) : card(item, eager && j < 2)}
            </div>
          )),
        )}
      </div>
    </div>
  );
}

// Common portrait and square covers, fixed across server render and hydration.
const RATIOS = [5 / 4, 1, 4 / 3, 9 / 8, 4 / 3, 5 / 4, 1, 5 / 4, 9 / 8, 4 / 3, 5 / 4, 1];
const previewRatio = (index: number) => RATIOS[index % RATIOS.length];

function CardSkeleton({ index, column, detailed }: { index: number; column: number; detailed: boolean }) {
  const titleWidth = ["72%", "57%", "84%", "65%"][index % 4];
  return (
    <div aria-hidden="true">
      <div
        className="item-placeholder relative overflow-hidden rounded-[18px]"
        style={{ aspectRatio: `1 / ${previewRatio(index)}`, "--sweep-delay": `${column * 140}ms` } as React.CSSProperties}
      >
        {detailed ? (
          <span className="absolute right-2.5 top-2.5 size-10 rounded-full bg-surface/60" />
        ) : (
          <span className="placeholder-tag" style={{ width: [82, 68, 92][index % 3] }} />
        )}
      </div>
      {detailed ? (
        <div className="mt-1.5 flex h-[calc(1lh+3.625rem)] flex-col gap-2 px-1 pt-2 text-[15px]">
          <div className="h-3 w-1/3 rounded-full bg-line-strong/70" />
          <div className="h-2.5 rounded-full bg-line-strong/55" style={{ width: titleWidth }} />
          <div className="h-2 w-2/5 rounded-full bg-line-strong/40" />
          <div className="flex justify-between">
            <span className="h-2 w-1/4 rounded-full bg-line-strong/40" />
            <span className="h-2 w-1/5 rounded-full bg-line-strong/40" />
          </div>
        </div>
      ) : (
        <div className="mt-1 flex h-[calc(1lh+0.25rem)] items-center px-1 text-[13px] md:hidden">
          <span className="h-2.5 rounded-full bg-line-strong/60" style={{ width: titleWidth }} />
        </div>
      )}
    </div>
  );
}

export function MasonrySkeleton({ count = 12, breakpoints = DEFAULT_BREAKPOINTS }: { count?: number; breakpoints?: [number, number][] }) {
  return <Masonry items={[]} breakpoints={breakpoints} pending={count} />;
}
