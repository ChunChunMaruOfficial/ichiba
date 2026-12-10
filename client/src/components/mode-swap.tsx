"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";

/**
 * Animated handover between the feed and the swipe deck (both home and resale). When the mode flips, the whole
 * view replays its entrance: the deck arrives the way a card lands on the pile — a touch large, tilted a hair,
 * settling flat; the feed rises softly like a page turning back. Reduced motion: no animation, instant swap.
 */
export function ModeSwap({ mode, children }: { mode: "feed" | "swipe"; children: React.ReactNode }) {
  // Remounting on mode change is what plays the entrance: each view is born rising, not teleporting.
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [anim, setAnim] = useState(false);
  useEffect(() => setAnim(true), []);
  return (
    <div
      key={mode}
      aria-live="polite"
      className={clsx(
        anim && !reduce && (mode === "swipe" ? "mode-in-deck" : "mode-in-feed"),
        mode === "swipe" && "[transform-origin:50%_30%] motion-reduce:transform-none",
      )}
    >
      {children}
    </div>
  );
}
