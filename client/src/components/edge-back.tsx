"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Edge-swipe back on phones: a swipe from the left edge drags the page itself to the right — content follows the
 * finger, a soft shade and a chevron grow from the edge — and letting go past a third of the screen (or a flick)
 * goes back in history with the same outward glide. Released short, the page springs home.
 *
 * The idea deliberately mirrors the native iOS/Android back gesture: where the browser claims the edge first
 * (full-screen Safari and Chrome outside the page), it takes the touch over — the component then sees pointercancel
 * and stays out of the way, so the two never double-fire. Where there is no system gesture — Telegram mini app,
 * in-app browsers, installed PWAs — this one answers, and everywhere it makes back feel physical rather than abrupt.
 *
 * Exclusions: interactive elements and text fields (a slide from an input is a caret move), Embla rows (their own
 * drag), the swipe deck (a flick at the edge is a verdict), dialogs, and anything the page marks data-no-edge-back.
 * Transform on <main> only: the fixed bars of the chrome stay put (a transform on a page carrier would trap them).
 */

/** The edge zone (px from the left, plus a little for grip), claim distance and completion criteria. */
const START = 36;
const CLAIM = 14;
const COMPLETE_FRACTION = 0.3;
const FLICK = 0.5;
/** How far the page may travel, as a share of the screen. */
const SHIFT = 0.78;

const coarse = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function EdgeBack() {
  const [on, setOn] = useState(false);
  const shade = useRef<HTMLDivElement>(null);
  const chevron = useRef<HTMLDivElement>(null);
  // Жест целиком живёт в refs: ни одного ре-рендера, пока палец на экране.
  const armed = useRef(false);
  const claimed = useRef(false);
  const id = useRef(-1);
  const x0 = useRef(0);
  const y0 = useRef(0);
  const main = useRef<HTMLElement | null>(null);
  const tx = useRef(0);
  const dy = useRef(0);
  const samples = useRef<Array<{ x: number; t: number }>>([]);
  const raf = useRef(0);

  useEffect(() => {
    setOn(coarse());
  }, []);

  useEffect(() => {
    if (!on) return;

    const paint = (progress: number) => {
      const m = main.current;
      if (m) {
        const w = window.innerWidth;
        m.style.transform = `translate3d(${Math.round(progress * w * SHIFT)}px, 0, 0)`;
        m.style.boxShadow = progress > 0.01 ? "-28px 0 56px rgb(28 26 23 / 0.30)" : "";
      }
      if (shade.current) shade.current.style.opacity = (progress * 0.45).toFixed(3);
      if (chevron.current) {
        chevron.current.style.opacity = Math.min(1, progress * 3).toFixed(2);
        chevron.current.style.transform = `translate(${Math.round(14 + progress * 26)}px, ${Math.round(dy.current)}px)`;
      }
    };

    const clear = () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      if (main.current) {
        main.current.style.transform = "";
        main.current.style.boxShadow = "";
      }
      if (shade.current) shade.current.style.opacity = "0";
      if (chevron.current) chevron.current.style.opacity = "0";
    };

    const claim = () => {
      claimed.current = true;
      main.current = document.getElementById("main");
      // Никаких плавных переходов на время жеста:transform пишется каждым кадром напрямую.
      if (main.current) main.current.style.willChange = "transform";
      document.body.style.cursor = "grabbing";
    };

    const release = () => {
      if (main.current) main.current.style.willChange = "";
      document.body.style.cursor = "";
    };

    const detach = () => {
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
      armed.current = false;
      claimed.current = false;
      id.current = -1;
    };

    const settleBack = () => {
      release();
      const from = tx.current;
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 200);
        const eased = 1 - Math.pow(1 - k, 3);
        tx.current = from * (1 - eased);
        paint(tx.current / (window.innerWidth * SHIFT));
        if (k < 1) raf.current = requestAnimationFrame(step);
        else {
          clear();
          detach();
        }
      };
      raf.current = requestAnimationFrame(step);
    };

    const flyOut = () => {
      release();
      const from = tx.current;
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 200);
        const eased = 1 - Math.pow(1 - k, 3);
        const w = window.innerWidth;
        const cur = from + (w * SHIFT - from) * eased;
        tx.current = cur;
        paint(cur / (w * SHIFT));
        if (shade.current) shade.current.style.opacity = "0.45";
        if (k < 1) raf.current = requestAnimationFrame(step);
        else {
          // Страница уехала: история уходит назад; <main> — тот же узел, инлайн-стили обязательно снять.
          window.history.back();
          setTimeout(clear, 60);
          detach();
        }
      };
      raf.current = requestAnimationFrame(step);
    };

    function onTouchStart(e: TouchEvent) {
      if (armed.current || claimed.current) return;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.clientX > START) return;
      if (window.history.length <= 1) return;
      const el = e.target as HTMLElement | null;
      if (!el || el.closest("input, textarea, select, [contenteditable], [role=dialog], [data-no-edge-back]")) return;
      // Карусельные ряды и колода свайпов сами владеют горизонтальными жестами — не спорим с ними.
      if (el.closest("[data-embla-drag], [data-swipe-stage]")) return;
      armed.current = true;
      id.current = t.identifier;
      x0.current = t.clientX;
      y0.current = t.clientY;
      samples.current = [{ x: t.clientX, t: performance.now() }];
      window.addEventListener("touchmove", onTouchMove, { passive: false });
      window.addEventListener("touchend", onTouchEnd);
      window.addEventListener("touchcancel", onTouchCancel);
    }

    function onTouchMove(e: TouchEvent) {
      if (!armed.current) return;
      const t = [...e.touches].find((x) => x.identifier === id.current);
      if (!t) return;
      const dx = t.clientX - x0.current;
      const ddyy = t.clientY - y0.current;
      if (!claimed.current) {
        // Вертикаль доминирует — это обычный скролл, отпускаем (и перестаём мешать щипку).
        if (e.touches.length > 1 || (Math.abs(ddyy) > 12 && Math.abs(ddyy) > Math.abs(dx) * 1.2)) {
          detach();
          return;
        }
        if (dx > CLAIM) {
          claim();
          // Страница дальше останется в нашей власти: горизонтальная панорама браузера не нужна.
          e.preventDefault();
        } else if (dx < -8) {
          detach();
          return;
        } else return;
      } else e.preventDefault();
      const w = window.innerWidth;
      const max = w * SHIFT;
      // Резинка за пределом хода: пальцы ведет мягче, чем дальше тянешь сверх.
      tx.current = dx <= max ? dx : max + (dx - max) * 0.25;
      dy.current = Math.max(-220, Math.min(220, ddyy));
      const now = performance.now();
      const arr = samples.current;
      arr.push({ x: t.clientX, t: now });
      while (arr.length > 2 && now - arr[0].t > 100) arr.shift();
      if (!raf.current) raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        paint(tx.current / max);
      });
    }

    function onTouchEnd(e: TouchEvent) {
      if (!armed.current) return;
      const t = [...e.changedTouches].find((x) => x.identifier === id.current);
      if (!t) return;
      const arr = samples.current;
      const a = arr[0];
      const b = arr[arr.length - 1];
      const vx = a && b && b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
      const w = window.innerWidth;
      const done = tx.current > w * COMPLETE_FRACTION || vx > FLICK;
      if (!claimed.current) {
        detach();
        return;
      }
      detach();
      if (done) flyOut();
      else settleBack();
    }

    function onTouchCancel() {
      if (!armed.current) return;
      detach();
      if (claimed.current) {
        release();
        const from = tx.current;
        const t0 = performance.now();
        const step = (now: number) => {
          const k = Math.min(1, (now - t0) / 180);
          tx.current = from * (1 - k);
          paint(tx.current / (window.innerWidth * SHIFT));
          if (k < 1) raf.current = requestAnimationFrame(step);
          else {
            clear();
          }
        };
        raf.current = requestAnimationFrame(step);
      }
    }

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
      cancelAnimationFrame(raf.current);
    };
  }, [on]);

  // Переход по маршруту тем же <main>: снимаем возможные инлайн-стили жеста.
  const pathname = usePathname();
  useEffect(() => {
    const m = document.getElementById("main");
    if (m) {
      m.style.transform = "";
      m.style.boxShadow = "";
    }
  }, [pathname]);

  if (!on) return null;
  return (
    <>
      <div ref={shade} aria-hidden className="pointer-events-none fixed inset-0 z-[45] bg-black opacity-0 transition-opacity duration-150 md:hidden" />
      <div
        ref={chevron}
        aria-hidden
        className="pointer-events-none fixed left-0 top-0 z-[45] grid size-11 -translate-x-2 place-items-center rounded-full bg-surface text-ink shadow-[0_4px_14px_rgb(0_0_0/0.25)] opacity-0 md:hidden"
        style={{ marginTop: "50svh" }}
      >
        <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </div>
    </>
  );
}
