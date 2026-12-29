"use client";

import clsx from "clsx";
import { usePrefs } from "@/lib/prefs";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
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
    const element = ref.current;
    if (!element) return;
    const measure = (width: number) => {
      // A temporarily hidden grid has no measurable width. Keep its last layout until it becomes visible again.
      if (width > 0) setCols(columnsFor(breakpoints, width));
    };
    measure(element.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => measure(e.contentRect.width));
    ro.observe(element);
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
const CSS_COLUMNS = "@[700px]:block @[700px]:columns-3 @[1000px]:columns-4 @[1400px]:columns-5";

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
 * Each measured column is a separate flex stack. CSS multi-column layout can fragment and rebalance its contents
 * independently of the calculated column boundaries, particularly when cards change after hydration.
 * The server doesn't know the container width, so on wider screens only, its two stacks become display: contents
 * and the browser balances the cards into responsive columns until the measured layout is ready.
 * Cards stay mounted on data refresh and pagination as long as they stay in their original stack.
 */
export function Masonry({
  items,
  source,
  hideOwnerActions,
  breakpoints = DEFAULT_BREAKPOINTS,
  gap = 16,
  overlay,
  overlayPos = "tr",
  eager = true,
  pending = 0,
}: {
  items: Card[];
  hideOwnerActions?: boolean;
  source?: "feed" | "search" | "wardrobe";
  breakpoints?: [number, number][];
  gap?: number;
  /** Extra control pinned to a card's top-right corner (the owner's menu in a wardrobe). */
  overlay?: (card: Card) => React.ReactNode;
  /** Which top corner the overlay pins to: "tl" keeps the right one free for a card's own seals. */
  overlayPos?: "tr" | "tl" | "row";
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
  const responsive = !hydrated && breakpoints === DEFAULT_BREAKPOINTS;
  const count = hydrated ? cols : breakpoints[0][1];
  const placeholders = pending === "row" ? count : pending;
  const columns = useMemo(() => dealColumns(items, count, extra, placeholders), [items, count, extra, placeholders]);
  // Compare positions relative to the grid so scrolling never triggers a move.
  const positions = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid || !hydrated || !window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches) return;
    const next = new Map<string, { x: number; y: number }>();
    const moves: Array<{ node: HTMLElement; dx: number; dy: number }> = [];
    for (const node of grid.querySelectorAll<HTMLElement>("[data-grid-item]")) {
      const id = node.dataset.gridItem!;
      const x = node.offsetLeft;
      const y = node.offsetTop;
      next.set(id, { x, y });
      const previous = positions.current.get(id);
      if (!previous || (previous.x === x && previous.y === y)) continue;
      const bounds = node.getBoundingClientRect();
      if (bounds.bottom > 0 && bounds.top < window.innerHeight) {
        moves.push({ node, dx: previous.x - x, dy: previous.y - y });
      }
    }
    positions.current = next;
    for (const { node, dx, dy } of moves) {
      node.animate?.([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 270, easing: "cubic-bezier(.2,.8,.2,1)",
      });
    }
  }, [columns, hydrated, ref]);

  const card = (item: Card, eager: boolean) =>
    overlay && overlayPos === "row" ? (
      <ItemCard hideOwnerActions={hideOwnerActions} card={item} source={source} eager={eager} photoControls={overlay(item)} />
    ) : overlay ? (
      <div className="relative">
        <ItemCard hideOwnerActions={hideOwnerActions} card={item} source={source} eager={eager} />
        <div className={clsx("absolute", overlayPos === "tl" ? "left-2.5 top-2.5" : "right-2.5 top-2.5")}>{overlay(item)}</div>
      </div>
    ) : (
      <ItemCard hideOwnerActions={hideOwnerActions} card={item} source={source} eager={eager} />
    );
  return (
    <div ref={ref} className="@container relative">
      {placeholders > 0 && <span role="status" className="sr-only">Загружаем вещи…</span>}
      <div
        data-feed-loading={placeholders > 0 && !items.length ? "" : undefined}
        aria-busy={placeholders > 0}
        className={clsx("grid items-start", responsive && CSS_COLUMNS)}
        style={{ columnGap: gap, gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      >
        {columns.map((column, c) => (
          <div key={c} className={clsx("flex min-w-0 flex-col", responsive && "@[700px]:contents")}>
            {column.map((item, j) => (
              <div
                key={typeof item === "number" ? `placeholder-${item}` : item.id}
                data-grid-item={typeof item === "number" ? undefined : item.id}
                className="break-inside-avoid"
                style={{ marginBottom: rowGap }}
              >
                {typeof item === "number" ? (
                  <CardSkeleton index={item} column={c} detailed={detailed} />
                ) : card(item, eager && j < 2)}
              </div>
            ))}
          </div>
        ))}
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
