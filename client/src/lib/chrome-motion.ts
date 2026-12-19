"use client";

import { useLayoutEffect, type RefObject } from "react";

type Direction = -1 | 0 | 1;
export interface ChromeMotion {
  progress: number;
  direction: Direction;
  distance: number;
  intent: Direction;
}

const DEAD_ZONE = 6;
const IDLE_MS = 120;
const clamp = (value: number, max = 1) => Math.min(max, Math.max(0, value));

export function advanceChrome(motion: ChromeMotion, delta: number, travel: number): ChromeMotion {
  if (!delta) return motion;
  const direction = delta > 0 ? 1 : -1;
  const before = direction === motion.direction ? motion.distance : 0;
  const distance = before + Math.abs(delta);
  // Ignore small direction changes at the end of a gesture and from rubber-band scrolling.
  const movement = Math.max(0, distance - DEAD_ZONE) - Math.max(0, before - DEAD_ZONE);
  return { progress: clamp(motion.progress + direction * movement / travel), direction, distance, intent: movement > 0 ? direction : motion.intent };
}

export function settleChrome(motion: ChromeMotion): number {
  if (motion.intent === 1) return motion.progress >= 0.24 ? 1 : 0;
  if (motion.intent === -1) return motion.progress <= 0.84 ? 0 : 1;
  return motion.progress >= 0.5 ? 1 : 0;
}

/** Both bars and the sticky filter rows follow a single scroll progress, without rendering React on scroll. */
export function useChromeMotion(header: RefObject<HTMLElement | null>, pathname: string) {
  useLayoutEffect(() => {
    const element = header.current;
    if (!element) return;
    const root = document.documentElement;
    let motion: ChromeMotion = { progress: 0, direction: 0, distance: 0, intent: 0 };
    let painted = 0;
    let headerHeight = 0;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = window.scrollY;
    let width = window.innerWidth;
    let blocked = false;

    const paint = (progress: number) => {
      if (painted === progress) return;
      painted = progress;
      root.style.setProperty("--chrome-shift", String(progress));
    };
    const clearIdle = () => {
      clearTimeout(timer);
      root.removeAttribute("data-chrome-tracking");
    };
    const settle = (progress: number) => {
      clearIdle();
      motion = { progress, direction: 0, distance: 0, intent: 0 };
      paint(progress);
    };
    const scrollBounds = () => Math.max(0, root.scrollHeight - root.clientHeight);
    const position = () => clamp(window.scrollY, scrollBounds());
    const headerFocused = () => {
      const active = document.activeElement;
      return !!active && element.contains(active) && active.matches("input, textarea, [contenteditable=true], :focus-visible");
    };
    const isBlocked = () => root.hasAttribute("data-scroll-locked") || root.hasAttribute("data-typing") || root.hasAttribute("data-keyboard") || root.hasAttribute("data-photo-flight") || root.style.overflowAnchor === "none";

    const sync = () => {
      last = position();
      blocked = isBlocked();
      clearIdle();
      motion = { ...motion, direction: 0, distance: 0, intent: 0 };
      if (!headerHeight || headerFocused() || root.hasAttribute("data-immersive")) {
        root.removeAttribute("data-chrome-at-end");
        settle(0);
      } else if (!blocked) {
        settle(settleChrome(motion));
      }
    };

    const measure = () => {
      const height = element.offsetHeight;
      if (headerHeight === height) return;
      headerHeight = height;
      root.style.setProperty("--header-h", `${height}px`);
      if (!height) settle(0);
    };

    const apply = () => {
      frame = 0;
      const max = scrollBounds();
      const y = clamp(window.scrollY, max);
      const delta = y - last;
      last = y;
      // A keyboard, a scroll-locked sheet or a focused search field must not drive the page chrome.
      const nowBlocked = isBlocked();
      if (nowBlocked !== blocked) {
        sync();
        return;
      }
      if (!headerHeight || root.hasAttribute("data-immersive") || headerFocused()) {
        root.removeAttribute("data-chrome-at-end");
        settle(0);
        return;
      }
      if (blocked) return;
      if (y <= 4) {
        root.removeAttribute("data-chrome-at-end");
        settle(0);
        return;
      }
      if (max > 4 && y >= max - 2) {
        // At the end of the footer the mobile tabs are available again, even with the header tucked away.
        root.setAttribute("data-chrome-at-end", "");
        settle(1);
        return;
      }
      if (!delta) return;

      const before = motion.progress;
      motion = advanceChrome(motion, delta, Math.max(76, headerHeight));
      if (motion.direction === 1 && motion.distance > DEAD_ZONE) root.removeAttribute("data-chrome-at-end");
      if (motion.progress === 0 || motion.progress === 1) {
        // A fast flick may reach the edge in one event. Complete that travel with the longer easing too.
        if (before !== motion.progress) settle(motion.progress);
        return;
      }
      root.setAttribute("data-chrome-tracking", "");
      paint(motion.progress);
      clearTimeout(timer);
      timer = setTimeout(() => settle(settleChrome(motion)), IDLE_MS);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onResize = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        sync();
      }
      measure();
      if (isBlocked()) last = position();
    };

    root.style.setProperty("--chrome-shift", "0");
    root.removeAttribute("data-chrome-at-end");
    root.removeAttribute("data-chrome-tracking");
    // The header may be display:none in an admin area or a phone conversation.
    root.style.setProperty("--header-h", `${element.offsetHeight}px`);
    measure();
    last = position();
    blocked = isBlocked();

    const size = new ResizeObserver(measure);
    size.observe(element);
    const attributes = new MutationObserver(sync);
    attributes.observe(root, { attributes: true, attributeFilter: ["data-scroll-locked", "data-typing", "data-keyboard", "data-immersive", "data-photo-flight"] });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("pageshow", sync);
    element.addEventListener("focusin", sync);
    return () => {
      size.disconnect();
      attributes.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pageshow", sync);
      element.removeEventListener("focusin", sync);
      cancelAnimationFrame(frame);
      clearIdle();
    };
  }, [header, pathname]);
}
