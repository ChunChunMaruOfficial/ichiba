"use client";

import { useLayoutEffect } from "react";

let locks = 0;
let saved: { x: number; y: number; href: string } | undefined;
let frame = 0;

function keepDocumentStill() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const scroller = document.scrollingElement;
    if (!saved || !scroller || saved.href !== window.location.href) return;
    // Guard the document scroll only. Safari's separate visual viewport must be free to move with the keyboard.
    if (Math.abs(scroller.scrollTop - saved.y) > 1) scroller.scrollTop = saved.y;
    if (Math.abs(scroller.scrollLeft - saved.x) > 1) scroller.scrollLeft = saved.x;
  });
}

/** Overlapping dialogs share the lock, and closing one cannot unlock another. */
export function usePageScrollLock(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    if (locks++ === 0) {
      saved = { x: window.scrollX, y: window.scrollY, href: window.location.href };
      root.setAttribute("data-scroll-locked", "");
      window.addEventListener("scroll", keepDocumentStill, { passive: true });
    }
    return () => {
      if (--locks > 0) return;
      window.removeEventListener("scroll", keepDocumentStill);
      cancelAnimationFrame(frame);
      frame = 0;
      root.removeAttribute("data-scroll-locked");
      // Safari may pan the document while focusing a field despite the lock. Restore it on the same page only.
      if (saved && saved.href === window.location.href && (window.scrollX !== saved.x || window.scrollY !== saved.y)) {
        window.scrollTo(saved.x, saved.y);
      }
      saved = undefined;
    };
  }, [active]);
}
