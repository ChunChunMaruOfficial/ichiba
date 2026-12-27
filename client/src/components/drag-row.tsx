"use client";

import clsx from "clsx";
import useEmblaCarousel from "embla-carousel-react";
import { useRef } from "react";
import { WheelGesturesPlugin } from "embla-carousel-wheel-gestures";

/**
 * A sideways row (cards, wardrobes, looks, chips) with native touch scrolling and Embla on desktop: dragged with the mouse as smoothly as a finger swipes it,
 * with momentum; a trackpad's sideways swipe and Shift + wheel scroll it too. A drag never clicks what it started on.
 * `snap`: card rows settle on a card; chip rows (the default) stop wherever they are let go.
 * The outer element clips (pass the bleed, e.g. -mx-4, there); the inner one lays the items out (gap, padding).
 */
export function DragRow({
  children,
  className,
  viewportClassName,
  snap = false,
  ...rest
}: { children: React.ReactNode; className?: string; viewportClassName?: string; snap?: boolean } & Omit<React.HTMLAttributes<HTMLDivElement>, "className" | "children">) {
  const [ref] = useEmblaCarousel({
    align: "start", containScroll: "trimSnaps", dragFree: !snap, skipSnaps: true,
    dragThreshold: 6,
    breakpoints: { "(pointer: coarse)": { active: false } },
  }, [WheelGesturesPlugin()]);
  // Mark movement before the document-level photo flight sees a click, even if
  // the pointer returns to its starting point before release.
  const start = useRef<{ id: number; x: number } | null>(null);
  return (
    <div
      ref={ref}
      data-embla-drag=""
      data-snap={snap || undefined}
      className={clsx("no-scrollbar overflow-hidden", viewportClassName)}
      onPointerDownCapture={(e) => {
        delete e.currentTarget.dataset.dragged;
        start.current = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX } : null;
      }}
      onPointerMoveCapture={(e) => {
        const from = start.current;
        if (from?.id === e.pointerId && e.buttons && Math.abs(e.clientX - from.x) > 6) {
          e.currentTarget.dataset.dragged = "";
          start.current = null;
        }
      }}
      onPointerCancelCapture={() => { start.current = null; }}
      onPointerUpCapture={(e) => {
        start.current = null;
        const row = e.currentTarget;
        if (row.hasAttribute("data-dragged")) setTimeout(() => delete row.dataset.dragged, 0);
      }}
      {...rest}
    >
      <div className={clsx("flex touch-pan-y *:shrink-0", className)}>{children}</div>
    </div>
  );
}
