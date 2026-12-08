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
import { useSession } from "./session";
import { useToast } from "./toast";
import { Button, EmptyState, IconHeart, IconX, Spinner } from "./ui";

/** Distance (px) or flick speed (px/ms) that commits a swipe. */
const THRESHOLD = 110;
const FLICK_SPEED = 0.5;
/** Flight time off the screen (ms); the return settle is a spring of about the same length. */
const FLY_MS = 380;
/** The top card and the next one, which shows only while the top card is being moved away. */
const STACK = 2;
/** Height of the price/title strip under the photo. */
const INFO_H = 96;
/** Max tilt in degrees while dragging, and the stamp opacity ramp. */
const MAX_TILT = 12;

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
      setHeight(Math.max(420, window.innerHeight - top - reserve));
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

/** Live size of the space the cards sit in. */
function useBoxSize() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    observer.current = new ResizeObserver(measure);
    observer.current.observe(el);
  }, []);
  return { ref, ...size };
}

/**
 * The card takes the photo's own proportions (no bands around it): as large as fits the box, the info strip under it.
 * Extreme proportions are clamped and the photo crops to them instead.
 */
function cardBox(card: Card, boxW: number, boxH: number) {
  const ratio = Math.min(1.3, Math.max(0.56, card.cover ? card.cover.width / card.cover.height : 3 / 4));
  const photoH = Math.max(160, boxH - INFO_H);
  const w = Math.min(boxW, photoH * ratio);
  return { w, h: w / ratio + INFO_H };
}

/* ------------------------------------------------------------------ */
/* Анимационное ядро: вся геометрия карты живёт в ref и CSS-переменных */
/* контейнера — ни одного re-render на движение, только композитор.    */
/* ------------------------------------------------------------------ */

/** Скольжение с отпусканием: как далеко и быстро карта летит при флике. */
interface Pose {
  x: number;
  y: number;
  rot: number;
}

const setVars = (host: HTMLElement, p: Pose, progress: number, intent: Dir | null) => {
  host.style.setProperty("--dx", `${p.x.toFixed(1)}px`);
  host.style.setProperty("--dy", `${p.y.toFixed(1)}px`);
  host.style.setProperty("--rot", `${p.rot.toFixed(2)}deg`);
  host.style.setProperty("--p", progress.toFixed(3));
  host.style.setProperty("--pr", intent === "right" ? progress.toFixed(3) : "0");
  host.style.setProperty("--pl", intent === "left" ? progress.toFixed(3) : "0");
  if (intent) host.dataset.intent = intent;
  else delete host.dataset.intent;
};

/** Пружинный возврат к нулю ( Web Animations API ): лёгкий перелёт через центр, без дребезга. */
const springBack = (el: HTMLElement, from: Pose) => {
  const back: Pose = { x: -from.x * 0.09, y: -from.y * 0.09, rot: -from.rot * 0.28 };
  el.animate(
    [
      { transform: `translate(${from.x}px, ${from.y}px) rotate(${from.rot}deg)` },
      { transform: `translate(${back.x}px, ${back.y}px) rotate(${back.rot}deg)`, offset: 0.72 },
      { transform: "translate(0px, 0px) rotate(0deg)" },
    ],
    { duration: FLY_MS, easing: "cubic-bezier(0.22, 0.61, 0.36, 1)", composite: "replace" },
  ).finished.catch(() => {});
};

/**
 * Tinder-style deck (decision D2). Drag or flick the top card, or use the buttons / ← → / Backspace.
 * Right = ♡ (a guest's ♡ goes to the cart in their browser), left = "не моё", ↶ brings the last card back.
 *
 * Анимация: палец водит карту напрямую через transform (без re-render), отпускание улетает через
 * WAAPI — на телефоне карта сходит за край экрана (исчезает, только когда невидима), на десктопе
 * короткий вылет с плавным затуханием. Верние печати/тонировка и рост следующей карты идут от
 * CSS-переменных (`--pr/--pl/--p`), подсветка кнопок — от `data-intent`.
 */
/**
 * `onEmpty`: called instead of showing the "nothing left" screen when the deck has no card to show.
 * `market`: brands (home) or the second-hand market («Вторичка»); the two are never shuffled into one deck.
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
  // The older ones are unlikely to come round again in a deck of `limit` cards.
  const recentSkips = skips.slice(-URL_SKIPS);
  const deckKey = `/swipe/deck?context=${context}${market ? `&market=${market}` : ""}&limit=${limit}${!me && recentSkips.length ? `&skip=${recentSkips.join(",")}` : ""}`;
  const { data, mutate, isLoading } = useSWR<{ items: Card[] }>(deckKey, { revalidateOnFocus: false });

  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<Array<{ card: Card; dir: Dir }>>([]);
  /** В полёте ли верхняя карта (кнопки/клавиши/повторный жест ждать конца полёта). */
  const busy = useRef(false);
  /** Хост с CSS-переменными и элемент верхней карты. */
  const stage = useRef<HTMLDivElement | null>(null);
  const topEl = useRef<HTMLElement | null>(null);
  /** Геометрия текущего жеста и последние отсчёты скорости. */
  const gesture = useRef<{ id: number; x0: number; y0: number } | null>(null);
  const samples = useRef<Array<{ x: number; t: number }>>([]);
  const pose = useRef<Pose>({ x: 0, y: 0, rot: 0 });
  /** Тап без движения открывает вещь. */
  const movedFar = useRef(false);
  const { ref: frame, height } = useFitHeight();
  const { ref: box, w: boxW, h: boxH } = useBoxSize();

  const cards = data?.items ?? [];
  const top = cards[index];

  const commit = useCallback(
    (dir: Dir, fromPose?: Pose, velocityX?: number) => {
      if (!top || busy.current) return;
      busy.current = true;
      const card = top;
      const host = stage.current;
      const el = topEl.current;
      const base = fromPose ?? pose.current;
      if (host && el) {
        // Палец тянул? Начинаем полёт с текущего положения (два нулевых кадра подряд дрожат).
        const coarse = matchMedia("(pointer: coarse)").matches;
        const w = host.clientWidth || boxW || 360;
        const vx = velocityX ?? 0;
        const dirSign = dir === "right" ? 1 : -1;
        // Телефон: полный вылет за край (карточка исчезает, только оказавшись за экраном).
        // Десктоп: короткий полуторный ширины вынос с затуханием — ловится взглядом, не убегает.
        const travelX = coarse ? w * 0.75 + Math.abs(base.x) + 140 : w * 0.55 + 80;
        const tilt = dirSign * Math.min(MAX_TILT + 6, 8 + Math.abs(vx) * 14);
        const exit: Keyframe[] = [
          { transform: `translate(${base.x}px, ${base.y}px) rotate(${base.rot}deg)`, opacity: 1 },
          { transform: `translate(${dirSign * travelX}px, ${base.y * 0.6 - 30}px) rotate(${tilt}deg)`, opacity: coarse ? 1 : 0 },
        ];
        const anim = el.animate(exit, {
          duration: FLY_MS,
          easing: "cubic-bezier(0.25, 0.9, 0.35, 1)",
          fill: "forwards",
        });
        void anim.finished.catch(() => {});
        host.dataset.intent = dir;
        host.style.setProperty("--pr", dir === "right" ? "1" : "0");
        host.style.setProperty("--pl", dir === "left" ? "1" : "0");
      }
      if (me) api("/swipe", { body: { listingId: card.id, direction: dir, context } }).catch(() => toast("Не удалось сохранить", { tone: "error" }));
      else {
        // A guest has no profile to tune: ♡ puts the item in the cart kept in this browser, and nothing is sent.
        writeSkips([...readSkips(), card.id]);
        if (dir === "right") {
          guestCart.add(card.id);
          toast("Добавлено в корзину");
        }
      }
      window.setTimeout(() => {
        setHistory((h) => [...h, { card, dir }]);
        setIndex((i) => i + 1);
        busy.current = false;
        pose.current = { x: 0, y: 0, rot: 0 };
        movedFar.current = false;
        if (host) {
          delete host.dataset.intent;
          host.style.setProperty("--dx", "0px");
          host.style.setProperty("--dy", "0px");
          host.style.setProperty("--rot", "0deg");
          host.style.setProperty("--p", "0");
          host.style.setProperty("--pr", "0");
          host.style.setProperty("--pl", "0");
        }
        onSwipe?.(history.length + 1);
      }, FLY_MS);
    },
    [top, me, context, toast, onSwipe, history.length, boxW],
  );

  const undo = useCallback(async () => {
    const prev = history.at(-1);
    if (!prev || busy.current) return;
    setHistory((h) => h.slice(0, -1));
    setIndex((i) => Math.max(0, i - 1));
    // The card slides back in from the side it left (a short glide in, indexed after the state flips).
    busy.current = true;
    requestAnimationFrame(() => {
      const el = topEl.current;
      if (el) {
        const inX = (prev.dir === "right" ? 1 : -1) * -(typeof window === "undefined" ? 400 : window.innerWidth) * 0.55 - 60;
        const anim = el.animate(
          [
            { transform: `translate(${inX}px, -10px) rotate(${prev.dir === "right" ? -10 : 10}deg)`, opacity: 0 },
            { transform: "translate(0px, 0px) rotate(0deg)", opacity: 1 },
          ],
          { duration: FLY_MS, easing: "cubic-bezier(0.22, 0.9, 0.3, 1)" },
        );
        void anim.finished.catch(() => {});
      }
      window.setTimeout(() => (busy.current = false), FLY_MS);
    });
    if (me) await api("/swipe/last", { method: "DELETE" }).catch(() => {});
    else {
      writeSkips(readSkips().filter((id) => id !== prev.card.id));
      if (prev.dir === "right") guestCart.remove(prev.card.id);
    }
  }, [history, me]);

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

  if (isLoading || !data) {
    return (
      <div ref={frame} className="flex items-center justify-center text-muted" style={{ height: height ?? 480 }}>
        <Spinner />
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
    <div ref={frame} className="group/stage mx-auto flex w-full max-w-[520px] flex-col items-center" style={{ height: height ?? undefined }}>
      {/* Each card takes its photo's proportions, centred in the space between the header and the buttons. */}
      <div
        ref={(el) => {
          box(el);
          stage.current = el;
        }}
        className="relative min-h-0 w-full flex-1 [--p:0] [--pr:0] [--pl:0]"
        style={{ "--dx": "0px", "--dy": "0px", "--rot": "0deg" } as React.CSSProperties}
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
                  "absolute left-1/2 top-1/2 flex flex-col overflow-hidden rounded-[28px] bg-surface shadow-[0_18px_40px_-18px_rgb(28_26_23/0.45)] will-change-transform",
                  isTop ? "z-20 cursor-grab touch-none select-none active:cursor-grabbing" : depth === 1 ? "z-10" : "z-0",
                )}
                style={
                  isTop
                    ? {
                        width: w,
                        height: h,
                        marginLeft: -w / 2,
                        marginTop: -h / 2,
                        transform: "translate(var(--dx), var(--dy)) rotate(var(--rot))",
                      }
                    : {
                        width: w,
                        height: h,
                        marginLeft: -w / 2,
                        marginTop: -h / 2,
                        transform: "scale(calc(0.92 + 0.08 * var(--p)))",
                        transition: "transform 90ms linear, opacity 90ms linear",
                        opacity: "clamp(0, calc(var(--p) * 1.6), 1)",
                      }
                }
                onPointerDown={
                  isTop
                    ? (e) => {
                        if (busy.current || (e.target as HTMLElement).closest("button, a")) return;
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        gesture.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
                        samples.current = [{ x: e.clientX, t: performance.now() }];
                        movedFar.current = false;
                      }
                    : undefined
                }
                onPointerMove={
                  isTop
                    ? (e) => {
                        const g = gesture.current;
                        if (!g || g.id !== e.pointerId) return;
                        const x = e.clientX - g.x0;
                        const y = (e.clientY - g.y0) * 0.35;
                        if (Math.abs(x) > 6 || Math.abs(y) > 6) movedFar.current = true;
                        const p = Math.min(1, Math.abs(x) / THRESHOLD);
                        const next: Pose = { x, y, rot: (x / 260) * MAX_TILT };
                        pose.current = next;
                        if (stage.current) setVars(stage.current, next, p, x > 26 ? "right" : x < -26 ? "left" : null);
                        const now = performance.now();
                        const arr = samples.current;
                        arr.push({ x: e.clientX, t: now });
                        while (arr.length > 2 && now - arr[0].t > 90) arr.shift();
                      }
                    : undefined
                }
                onPointerUp={
                  isTop
                    ? (e) => {
                        const g = gesture.current;
                        if (!g || g.id !== e.pointerId) return;
                        gesture.current = null;
                        const arr = samples.current;
                        const a = arr[0];
                        const b = arr[arr.length - 1];
                        const vx = a && b && b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
                        const px = pose.current;
                        if (px.x > THRESHOLD || (px.x > 34 && vx > FLICK_SPEED)) commit("right", px, vx);
                        else if (px.x < -THRESHOLD || (px.x < -34 && vx < -FLICK_SPEED)) commit("left", px, vx);
                        else {
                          const el = e.currentTarget as HTMLElement;
                          if (px.x || px.y || px.rot) springBack(el, px);
                          pose.current = { x: 0, y: 0, rot: 0 };
                          if (stage.current) {
                            setVars(stage.current, { x: 0, y: 0, rot: 0 }, 0, null);
                          }
                          if (!movedFar.current) router.push(itemHref(card));
                        }
                      }
                    : undefined
                }
                onPointerCancel={() => {
                  gesture.current = null;
                  const el = topEl.current;
                  if (el && (pose.current.x || pose.current.y)) springBack(el, pose.current);
                  pose.current = { x: 0, y: 0, rot: 0 };
                  if (stage.current) setVars(stage.current, { x: 0, y: 0, rot: 0 }, 0, null);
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
                        style={{ opacity: "var(--pr)", transition: "opacity 60ms linear" }}
                      >
                        ♡ Нравится
                      </span>
                      <span
                        className="pointer-events-none absolute right-5 top-5 rotate-12 rounded-xl border-[3px] border-ink bg-surface/85 px-3 py-1 text-lg font-bold text-ink"
                        style={{ opacity: "var(--pl)", transition: "opacity 60ms linear" }}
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
        <button aria-label="Вернуть предыдущую" title="Вернуть (Backspace)" disabled={!history.length} onClick={() => void undo()} className="grid size-11 place-items-center rounded-full bg-surface text-xl text-ink-2 shadow-sm transition hover:scale-105 disabled:opacity-30 disabled:hover:scale-100">
          ↶
        </button>
        <button
          aria-label="Не моё"
          title="Не моё (←)"
          onClick={() => commit("left")}
          className="grid size-16 place-items-center rounded-full bg-surface shadow-md transition hover:scale-105 group-data-[intent=left]/stage:scale-110 group-data-[intent=left]/stage:bg-ink group-data-[intent=left]/stage:text-accent-ink"
        >
          <IconX className="size-7" />
        </button>
        <button
          aria-label="Нравится"
          title="Нравится (→)"
          onClick={() => commit("right")}
          className="grid size-16 place-items-center rounded-full bg-surface text-heart shadow-md transition hover:scale-105 group-data-[intent=right]/stage:scale-110 group-data-[intent=right]/stage:bg-heart group-data-[intent=right]/stage:text-on-danger"
        >
          <IconHeart className="size-7" filled />
        </button>
        {context === "swipe_mode" && top.status === "PUBLISHED" && me?.id !== top.seller.id && (
          <button
            onClick={() => requireAuth(() => router.push(`/buy/${top.id}`))}
            className="h-11 rounded-full bg-accent px-5 text-sm font-semibold text-accent-ink shadow-sm transition hover:scale-105 hover:bg-accent-hover"
          >
            Купить
          </button>
        )}
      </div>
    </div>
  );
}
