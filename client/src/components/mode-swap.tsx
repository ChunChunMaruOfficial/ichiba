"use client";

import clsx from "clsx";
import { useState } from "react";

/**
 * Animated handover between the feed and the swipe deck (both home and resale). When the mode flips, the whole
 * view replays its entrance: the deck arrives the way a card lands on the pile — a touch large, tilted a hair,
 * settling flat; the feed rises softly like a page turning back. Reduced motion: no animation, instant swap.
 */
export function ModeSwap({ mode, children }: { mode: "feed" | "swipe"; children: React.ReactNode }) {
  // Hydration and replacing a skeleton must never fade an already visible price back to zero.
  // After the first real switch, the key starts the animation only when the mode changes.
  const [initialMode, setInitialMode] = useState<typeof mode | null>(mode);
  if (initialMode !== null && initialMode !== mode) setInitialMode(null);
  return (
    <div
      key={mode}
      aria-live="polite"
      className={clsx(
        initialMode === null && (mode === "swipe" ? "mode-in-deck" : "mode-in-feed"),
        mode === "swipe" && "[transform-origin:50%_30%] motion-reduce:transform-none",
      )}
    >
      {children}
    </div>
  );
}
