"use client";

import { UmeBranch } from "./shop/ume-branch";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { guestCart } from "@/lib/guest-cart";
import { conditionLabel, listingPrice, shownSize } from "@/lib/labels";
import type { Card } from "@/lib/types";
import { itemHref } from "@/lib/item-path";
import { springStep } from "@/lib/swipe-motion";
import { useSession } from "./session";
import { useToast } from "./toast";
import { Button, EmptyState, IconHeart, IconX } from "./ui";
import { SwipeLoading } from "./search-loading";

/** Distance (px; phones also scale with the card) or flick speed (px/ms) that commits a swipe. */
const FLICK = 0.55;
const INTENT_X = 24;
const MAX_TILT = 12;
const tilt = (x: number) => Math.max(-MAX_TILT, Math.min(MAX_TILT, x / 240 * MAX_TILT));
/** Height of the price/title strip under the photo. */
const INFO_H = 96;
/** The top card and two behind it (the third waits mounted with its photo loaded, so promotion never pops). */
const STACK = 3;

const GUEST_SKIPS = "ichiba:guest-skips";
/** How many of a guest's skips are sent with the deck request (≈2.3 KB of ids). */
const URL_SKIPS = 60;
const readSkips = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(GUEST_SKIPS) ?? "[]");
  } catch {
    return [];
  }
};
const writeSkips = (ids: string[]) => {
  try {
    localStorage.setItem(GUEST_SKIPS, JSON.stringify(ids.slice(-300)));
  } catch {}
};

type Dir = "left" | "right";
type Phase = "idle" | "drag" | "fly" | "spring";

interface Pose {
  x: number;
  y: number;
  rot: number;
  vx: number;
  vy: number;
}

const zero = (): Pose => ({ x: 0, y: 0, rot: 0, vx: 0, vy: 0 });
const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Fits the deck between its top edge and the bottom of the viewport (minus the mobile bottom nav). */
function useFitHeight() {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      if (!ref.current) return;
      const top = ref.current.getBoundingClientRect().top + window.scrollY;
      // Room for the bottom tabs when they are shown (not in the immersive swipe mode).
      const nav = document.querySelector<HTMLElement>('[data-chrome="bottom-nav"]');
      const reserve = nav && nav.offsetParent !== null ? nav.offsetHeight + 16 : 28;
      setHeight((prev) => {
        const next = Math.max(420, window.innerHeight - top - reserve);
        return prev === next ? prev : next;
      });
    };
    measure();
    // The page switches immersive mode on after this mounts: measure again once that has applied.
    const raf = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
    };
  }, []);
  return { ref, height };
}

/** Live size of the space the cards sit in. Updates only when the dimensions actually change: a fresh object on
    every measure would re-render the deck, the cards' new layout could fire the observer again — an update loop. */
function useBoxSize() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    observer.current = new ResizeObserver(measure);
    observer.current.observe(el);
  }, []);
  return { ref, ...size };
}

/** Формат всех карт колоды один (3:4): подложка обязана совпадать с верхней картой, иначе карта с другим
    соотношением сторон торчит из-под неё по краям (фото кадрируется object-cover — без полос и искажений). */
const DECK_RATIO = 3 / 4;

/**
 * Единый размер карт: вписывает один колодный формат 3:4 в доступное место; инфо-полоса — под фото.
 */
function cardBox(_card: Card, boxW: number, boxH: number) {
  const ratio = DECK_RATIO;
  const photoH = Math.max(160, boxH - INFO_H);
  const w = Math.min(boxW, photoH * ratio);
  return { w, h: w / ratio + INFO_H };
}

/**
 * Tinder-style deck (decision D2). Drag or flick the top card, or use the buttons / ← → / Backspace.
 * Right = ♡ (a guest's ♡ goes to the cart in their browser), left = "не моё", ↶ brings the last card back.
 *
 * Motion: one rAF kernel owns the top card. While a finger drags, the card follows it 1:1 (direct transform
 * writes, zero React renders); released past the threshold — or flicked — it completes its exit and only
 * then the deck advances; released short, it settles back on a slightly underdamped spring (a gentle overshoot,
 * no jerk). Phone: flies fully off-screen opaque; desktop: a shorter exit that fades. The stamps, the tint and
 * the next card's rise are driven by CSS variables the kernel writes each frame (`--p/--pr/--pl`), and the
 * buttons light up from `data-intent` on the group frame.
 */
export function SwipeDeck({
  context,
  market,
  limit = 20,
  onSwipe,
  onDone,
  onEmpty,
}: {
  context: "onboarding" | "swipe_mode";
  market?: "brands" | "resale";
  limit?: number;
  onSwipe?: (count: number) => void;
  onDone?: () => void;
  onEmpty?: () => void;
}) {
  const { me, requireAuth } = useSession();
  const router = useRouter();
  const toast = useToast();
  const [skips] = useState(() => (typeof window === "undefined" ? [] : readSkips()));
  // Only the most recent skips go in the query: 300 ids made an ~11 KB URL, past what proxies and the API accept.
  const recentSkips = skips.slice(-URL_SKIPS);
  const deckKey = `/swipe/deck?context=${context}${market ? `&market=${market}` : ""}&limit=${limit}${!me && recentSkips.length ? `&skip=${recentSkips.join(",")}` : ""}`;
  const { data, mutate, isLoading, error } = useSWR<{ items: Card[] }>(deckKey, { revalidateOnFocus: false });

  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<Array<{ card: Card; dir: Dir }>>([]);
  /** A fly-out or an undo is under way: inputs that would fight it wait. */
  const busy = useRef(false);
  const phase = useRef<Phase>("idle");
  const raf = useRef(0);
  const pose = useRef<Pose>(zero());
  const gesture = useRef<{ id: number; x0: number; y0: number; moved: boolean } | null>(null);
  const samples = useRef<Array<{ x: number; t: number }>>([]);
  /** Карта улетела, индекс сдвинут: сбросить ядро можно только ПОСЛЕ коммита React — иначе поднимающаяся
      карта на кадр провалится в исходный масштаб (тот самый «моргающий» переход между карточками). */
  const needsReset = useRef(false);
  const pendingUndo = useRef<Dir | null>(null);
  /** Хост с CSS-переменными, элемент верхней карты и рамка-группа (для data-intent). */
  const stage = useRef<HTMLDivElement | null>(null);
  const topEl = useRef<HTMLElement | null>(null);
  const frameEl = useRef<HTMLDivElement | null>(null);
  const { ref: frame, height } = useFitHeight();
  const { ref: box, w: boxW, h: boxH } = useBoxSize();

  const cards = data?.items ?? [];
  const top = cards[index];

  const coarse = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;
  /** Порог комита: на телефонах шире (масштабируется с картой). Один для драга, прогресса и полёта —
      чтобы печати/тонировка не щёлкали в момент отпускания из-за разных знаменателей. */
  const commitDist = useCallback(() => (coarse() ? Math.max(90, boxW * 0.26) : 110), [boxW]);

  /** Записывает текущую позу в DOM: верхняя карта — напрямую, сцена — переменными для печати/тонировки/следующей. */
  const render = useCallback((intent: Dir | null) => {
    const p = pose.current;
    const el = topEl.current;
    if (el) el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) rotate(${p.rot.toFixed(2)}deg)`;
    const st = stage.current;
    if (st) {
      // Прогресс считается от порога комита: на телефоне он шире, карта успевает «доехать» до полного масштаба.
      const k = Math.min(1, Math.abs(p.x) / commitDist());
      st.style.setProperty("--p", k.toFixed(3));
      st.style.setProperty("--pr", intent === "right" ? k.toFixed(3) : "0");
      st.style.setProperty("--pl", intent === "left" ? k.toFixed(3) : "0");
    }
    if (frameEl.current) {
      if (intent) frameEl.current.dataset.intent = intent;
      else delete frameEl.current.dataset.intent;
    }
  }, [commitDist]);

  const stopLoop = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
  }, []);

  const resetVisual = useCallback(() => {
    raf.current = 0;
    pose.current = zero();
    phase.current = "idle";
    const st = stage.current;
    if (st) {
      st.style.setProperty("--p", "0");
      st.style.setProperty("--pr", "0");
      st.style.setProperty("--pl", "0");
    }
    if (frameEl.current) delete frameEl.current.dataset.intent;
    const el = topEl.current;
    if (el) {
      el.style.transform = "";
      el.style.opacity = "";
    }
  }, []);

  /** A committed exit has a fixed destination and starts at the current drag pose. */
  const fly = useCallback(
    (dir: Dir, onFinish: () => void) => {
      let start = 0;
      const p = pose.current;
      const dirSign = dir === "right" ? 1 : -1;
      const from = { ...p };
      const mobile = coarse();
      const exit = mobile ? Math.max(window.innerWidth / 2 + (boxW || 360) / 2 + 100, dirSign * from.x + 80) : Math.max(0, dirSign * from.x) + 48;
      const targetX = dirSign * exit;
      const duration = mobile ? Math.max(240, Math.min(450, Math.abs(targetX - from.x) / Math.max(1.5, Math.abs(from.vx)))) : 300;
      const initialProgress = Math.min(1, Math.abs(from.x) / commitDist());
      if (frameEl.current) frameEl.current.dataset.intent = dir;
      const step = (now: number) => {
        if (!start) start = now;
        const t = Math.min(1, (now - start) / duration);
        const k = 1 - (1 - t) ** 3;
        p.x = from.x + (targetX - from.x) * k;
        p.y = from.y + (mobile ? -24 : 0) * k;
        p.rot = from.rot + ((mobile ? dirSign * MAX_TILT : from.rot * 0.5) - from.rot) * k;
        const el = topEl.current;
        if (el) {
          el.style.opacity = mobile ? "1" : (1 - t * t * (3 - 2 * t)).toFixed(3);
          el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) rotate(${p.rot.toFixed(2)}deg)`;
        }
        // Тот же знаменатель, что у драга: в момент отпускания печати не перепрыгивают, а доезжают.
        const st2 = stage.current;
        if (st2) {
          const progress = (initialProgress + (1 - initialProgress) * k).toFixed(3);
          st2.style.setProperty("--p", progress);
          st2.style.setProperty("--pr", dir === "right" ? progress : "0");
          st2.style.setProperty("--pl", dir === "left" ? progress : "0");
        }
        if (t === 1) {
          onFinish();
          return;
        }
        raf.current = requestAnimationFrame(step);
      };
      raf.current = requestAnimationFrame(step);
    },
    [boxW, commitDist],
  );

  /** Пружинный возврат к нулю с лёгким перелётом через центр (или въезд после «вернуть»). */
  const settle = useCallback(
    (onDone?: () => void) => {
      if (reduced()) {
        resetVisual();
        onDone?.();
        return;
      }
      let last = 0;
      const step = (now: number) => {
        const dt = Math.min(34, last ? now - last : 16.7);
        last = now;
        const p = pose.current;
        // Semi-implicit Euler: устойчиво при любом dt, слегка недодемпфировано — красивый микро-перелёт.
        // Вращение не пружинит само, а следует за x, как при перетаскивании.
        springStep(p, dt);
        p.rot = tilt(p.x);
        render(Math.abs(p.x) > INTENT_X ? (p.x > 0 ? "right" : "left") : null);
        if (Math.hypot(p.x, p.y) < 0.6 && Math.hypot(p.vx, p.vy) < 0.02) {
          resetVisual();
          onDone?.();
          return;
        }
        raf.current = requestAnimationFrame(step);
      };
      raf.current = requestAnimationFrame(step);
    },
    [render, resetVisual],
  );

  const commit = useCallback(
    (dir: Dir) => {
      if (!top || busy.current || gesture.current || phase.current === "fly") return;
      const card = top;
      busy.current = true;
      phase.current = "fly";
      stopLoop();
      const finish = () => {
        setHistory((h) => [...h, { card, dir }]);
        setIndex((i) => i + 1);
        // Сброс визуала — после того как React поставит новую верхнюю карту (useLayoutEffect ниже):
        // раньше здесь был мгновенный сброс, и поднимающаяся карта проваливалась в масштабе на кадр.
        needsReset.current = true;
        onSwipe?.(history.length + 1);
      };
      if (me) api("/swipe", { body: { listingId: card.id, direction: dir, context } }).catch(() => toast("Не удалось сохранить", { tone: "error" }));
      else {
        // A guest has no profile to tune: ♡ puts the item in the cart kept in this browser, and nothing is sent.
        writeSkips([...readSkips(), card.id]);
        if (dir === "right") {
          guestCart.add(card.id);
          toast("Добавлено в корзину");
        }
      }
      if (reduced()) finish();
      else fly(dir, finish);
    },
    [top, me, context, toast, onSwipe, history.length, fly, stopLoop],
  );

  const undo = useCallback(async () => {
    const prev = history.at(-1);
    if (!prev || busy.current || gesture.current) return;
    stopLoop();
    busy.current = true;
    pendingUndo.current = prev.dir;
    setHistory((h) => h.slice(0, -1));
    setIndex((i) => Math.max(0, i - 1));
    if (me) await api("/swipe/last", { method: "DELETE" }).catch(() => {});
    else {
      writeSkips(readSkips().filter((id) => id !== prev.card.id));
      if (prev.dir === "right") guestCart.remove(prev.card.id);
    }
  }, [history, me, stopLoop]);

  // The rAF kernel dies with the component.
  useEffect(() => stopLoop, [stopLoop]);

  // После коммита React (новая верхняя карта в DOM) обнуляем ядро: сцена (--p, печати) переходит к новому
  // составу колоды без скачков — поднимавшаяся карта уже была в полном масштабе и просто становится верхом.
  useLayoutEffect(() => {
    const dir = pendingUndo.current;
    if (dir) {
      pendingUndo.current = null;
      resetVisual();
      if (reduced()) {
        busy.current = false;
        return;
      }
      const off = (dir === "right" ? 1 : -1) * (coarse() ? Math.max(320, (boxW || 360) * 0.9) : 48);
      pose.current = { x: off, y: -14, rot: tilt(off), vx: -off * 0.0016, vy: 0 };
      phase.current = "spring";
      render(null);
      settle(() => (busy.current = false));
      return;
    }
    if (!needsReset.current) return;
    needsReset.current = false;
    resetVisual();
    busy.current = false;
  }, [index, boxW, render, settle, resetVisual]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, [role=dialog]")) return;
      if (e.key === "ArrowRight") commit("right");
      if (e.key === "ArrowLeft") commit("left");
      if (e.key === "Backspace") void undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit, undo]);

  useEffect(() => {
    if (data && cards.length > 0 && index >= cards.length) onDone?.();
  }, [index, cards.length, data, onDone]);
  const empty = !!data && !top;
  useEffect(() => {
    if (empty) onEmpty?.();
  }, [empty, onEmpty]);

  if (error && !data) {
    return <div ref={frame}><EmptyState title="Не удалось загрузить вещи">
      <Button variant="secondary" onClick={() => void mutate()}>Повторить</Button>
    </EmptyState></div>;
  }
  if (isLoading || !data) {
    return (
      <div ref={frame} style={{ height: height ?? 480 }}>
        <SwipeLoading />
      </div>
    );
  }
  if (!top) {
    if (onEmpty) return null;
    return (
      <div ref={frame}>
        <EmptyState art={<UmeBranch className="mb-2 w-56" />} title={cards.length ? "Вы посмотрели все вещи" : "Пока нечего показать"} hint="Новые вещи появляются каждый день">
          <Button
            variant="secondary"
            onClick={() => {
              setIndex(0);
              setHistory([]);
              void mutate();
            }}
          >
            Показать ещё
          </Button>
          {me && <Button onClick={() => router.push("/favorites")}>Открыть избранное</Button>}
        </EmptyState>
      </div>
    );
  }

  const visible = cards.slice(index, index + STACK);

  return (
    <div
      ref={(el) => {
        (frame as React.MutableRefObject<HTMLDivElement | null>).current = el;
        frameEl.current = el;
      }}
      className="group/stage mx-auto flex w-full max-w-[520px] flex-col items-center"
      style={{ height: height ?? undefined }}
    >
      {/* Each card takes its photo's proportions, centred in the space between the header and the buttons. */}
      <div
        ref={(el) => {
          box(el);
          stage.current = el;
        }}
        className="relative min-h-0 w-full flex-1 [--p:0] [--pr:0] [--pl:0]"
        data-swipe-stage=""
      >
        {visible
          .map((card, depth) => {
            const isTop = depth === 0;
            const { w, h } = cardBox(card, boxW, boxH);
            return (
              <article
                key={card.id}
                ref={isTop ? (el) => { topEl.current = el; } : undefined}
                aria-hidden={!isTop}
                aria-label={isTop ? `${card.title}, ${listingPrice(card)}` : undefined}
                className={clsx(
                  "absolute left-1/2 top-1/2 flex flex-col overflow-hidden rounded-[28px] bg-surface shadow-[0_18px_40px_-18px_rgb(28_26_23/0.45)]",
                  isTop ? "z-20 cursor-grab select-none active:cursor-grabbing" : depth === 1 ? "z-10" : "z-0",
                )}
                style={{
                  width: w,
                  height: h,
                  marginLeft: -w / 2,
                  marginTop: -h / 2,
                  touchAction: isTop ? "none" : undefined,
                  // Свой слой композитора: перетаскивание и полёт не перекрашивают тени/текст, только сдвигают битовую карту.
                  willChange: "transform, opacity",
                  ...(isTop ? { transformOrigin: "50% 86%" } : {}),
                  ...(isTop
                    ? {}
                    : {
                        transform: "scale(calc(0.92 + 0.08 * var(--p)))",
                        opacity: "clamp(0, calc(var(--p) * 1.6), 1)",
                      }),
                }}
                onPointerDown={
                  isTop
                    ? (e) => {
                        if (e.target !== e.currentTarget && !!(e.target as HTMLElement).closest("button, a")) return;
                        if (busy.current || gesture.current || !e.isPrimary || e.button !== 0) return;
                        // Повторный захват в середине пружины: пружина отменяется, карта принимает позу пальца.
                        if (phase.current === "spring") {
                          stopLoop();
                          phase.current = "idle";
                        }
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        // x0 хранит стартовое положение пальца с учётом уже имеющегося смещения карты:
                        // захват в середине пружины продолжает движение с текущей позы, без рывка.
                        gesture.current = { id: e.pointerId, x0: e.clientX - pose.current.x, y0: e.clientY - pose.current.y / 0.35, moved: Math.abs(pose.current.x) > 1 || Math.abs(pose.current.y) > 1 };
                        pose.current.vx = 0;
                        pose.current.vy = 0;
                        samples.current = [{ x: e.clientX, t: performance.now() }];
                        phase.current = "drag";
                      }
                    : undefined
                }
                onPointerMove={
                  isTop
                    ? (e) => {
                        const g = gesture.current;
                        if (!g || g.id !== e.pointerId) return;
                        const nx = e.clientX - g.x0;
                        const ny = (e.clientY - g.y0) * 0.35;
                        const p = pose.current;
                        p.x = nx;
                        p.y = ny;
                        if (Math.abs(nx) > 6 || Math.abs(ny) > 6) gesture.current!.moved = true;
                        p.rot = tilt(nx);
                        // Keep the latest pointer position, even when events arrive faster than the display refreshes.
                        if (!raf.current) raf.current = requestAnimationFrame(() => {
                          raf.current = 0;
                          const x = pose.current.x;
                          render(x > INTENT_X ? "right" : x < -INTENT_X ? "left" : null);
                        });
                        const now = performance.now();
                        const arr = samples.current;
                        arr.push({ x: e.clientX, t: now });
                        while (arr.length > 2 && now - arr[0].t > 100) arr.shift();
                      }
                    : undefined
                }
                onPointerUp={
                  isTop
                    ? (e) => {
                        const g = gesture.current;
                        if (!g || g.id !== e.pointerId) return;
                        gesture.current = null;
                        stopLoop();
                        const arr = samples.current;
                        const now = performance.now();
                        arr.push({ x: e.clientX, t: now });
                        while (arr.length > 1 && now - arr[0].t > 100) arr.shift();
                        const a = arr[0];
                        const b = arr[arr.length - 1];
                        const vx = a && b && b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
                        const p = pose.current;
                        p.x = e.clientX - g.x0;
                        p.y = (e.clientY - g.y0) * 0.35;
                        p.rot = tilt(p.x);
                        g.moved ||= Math.abs(p.x) > 6 || Math.abs(p.y) > 6;
                        render(p.x > INTENT_X ? "right" : p.x < -INTENT_X ? "left" : null);
                        const dist = commitDist();
                        const pastRight = p.x > dist || (p.x > 36 && vx > FLICK);
                        const pastLeft = p.x < -dist || (p.x < -36 && vx < -FLICK);
                        if (pastRight || pastLeft) {
                          // Скорость жеста определяет длительность вылета на телефоне.
                          p.vx = Number.isFinite(vx) ? Math.max(-3.5, Math.min(3.5, vx)) : 0;
                          commit(pastRight ? "right" : "left");
                          return;
                        }
                        if (!g.moved) {
                          resetVisual();
                          router.push(itemHref(card));
                          return;
                        }
                        // Недотянул — пружина возвращает: скорость пальца передаётся карте, возврат «живой».
                        phase.current = "spring";
                        p.vx = Number.isFinite(vx) ? Math.max(-2, Math.min(2, vx)) : 0;
                        settle();
                      }
                    : undefined
                }
                onPointerCancel={(e) => {
                  const g = gesture.current;
                  if (!g || g.id !== e.pointerId) return;
                  gesture.current = null;
                  stopLoop();
                  pose.current.vx = 0;
                  pose.current.vy = 0;
                  phase.current = "spring";
                  settle();
                }}
                onLostPointerCapture={(e) => {
                  if (gesture.current?.id !== e.pointerId) return;
                  gesture.current = null;
                  stopLoop();
                  pose.current.vx = 0;
                  pose.current.vy = 0;
                  phase.current = "spring";
                  settle();
                }}
              >
                <div className="relative min-h-0 flex-1 bg-skeleton">
                  {card.cover && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={card.cover.urls.l} alt={isTop ? card.title : ""} draggable={false} className="pointer-events-none absolute inset-0 size-full object-cover" />
                  )}
                  {isTop && (
                    <>
                      {/* Тонировка и печати проявляются по мере намерения — из CSS-переменных, без re-render. */}
                      <div className="pointer-events-none absolute inset-0 bg-heart" style={{ opacity: "calc(var(--pr) * 0.16)" }} />
                      <div className="pointer-events-none absolute inset-0 bg-ink" style={{ opacity: "calc(var(--pl) * 0.16)" }} />
                      <span
                        className="pointer-events-none absolute left-5 top-5 -rotate-12 rounded-xl border-[3px] border-heart bg-surface/85 px-3 py-1 text-lg font-bold text-heart"
                        style={{ opacity: "var(--pr)" }}
                      >
                        ♡ Нравится
                      </span>
                      <span
                        className="pointer-events-none absolute right-5 top-5 rotate-12 rounded-xl border-[3px] border-ink bg-surface/85 px-3 py-1 text-lg font-bold text-ink"
                        style={{ opacity: "var(--pl)" }}
                      >
                        Не моё
                      </span>
                    </>
                  )}
                </div>
                <div className="flex shrink-0 items-end justify-between gap-3 px-5 pb-4 pt-3" style={{ height: INFO_H }}>
                  <div className="min-w-0">
                    {/* An open price is a quiet line, not the card's biggest words; a brand signs with its name. */}
                    <p className={clsx("leading-tight", card.priceNegotiable ? "text-lg font-medium text-ink-2" : "tabular text-2xl font-semibold")}>{listingPrice(card)}</p>
                    <p className="truncate text-[15px]">{card.title}</p>
                    <p className="truncate text-sm text-muted">{[shownSize(card.size), card.condition && conditionLabel(card.condition, card.hasTags), card.seller.brand || `@${card.seller.username}`].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
              </article>
            );
          })
          .reverse()}
      </div>

      <div className="mt-5 flex shrink-0 items-center justify-center gap-5">
        <button aria-label="Вернуть предыдущую" title="Вернуть (Backspace)" disabled={!history.length} onClick={() => void undo()} className="grid size-11 place-items-center rounded-full bg-surface text-xl text-ink-2 shadow-sm transition hover:brightness-95 disabled:opacity-30 disabled:hover:brightness-100">
          ↶
        </button>
        <button
          aria-label="Не моё"
          title="Не моё (←)"
          onClick={() => commit("left")}
          className="grid size-16 place-items-center rounded-full bg-surface shadow-md transition hover:brightness-95 group-data-[intent=left]/stage:scale-110 group-data-[intent=left]/stage:bg-ink group-data-[intent=left]/stage:text-accent-ink"
        >
          <IconX className="size-7" />
        </button>
        <button
          aria-label="Нравится"
          title="Нравится (→)"
          onClick={() => commit("right")}
          className="grid size-16 place-items-center rounded-full bg-surface text-heart shadow-md transition hover:brightness-95 group-data-[intent=right]/stage:scale-110 group-data-[intent=right]/stage:bg-heart group-data-[intent=right]/stage:text-on-danger"
        >
          <IconHeart className="size-7" filled />
        </button>
        {context === "swipe_mode" && top.status === "PUBLISHED" && me?.id !== top.seller.id && (
          <button
            onClick={() => requireAuth(() => router.push(`/buy/${top.id}`))}
            className="h-11 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink shadow-sm transition hover:brightness-95 hover:bg-accent-hover"
          >
            Купить
          </button>
        )}
      </div>
    </div>
  );
}
