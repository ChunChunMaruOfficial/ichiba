"use client";

import { BlurBackdrop } from "./blur-backdrop";
import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePinchZoom } from "@/lib/pinch-zoom";
import { usePresence } from "@/lib/presence";
import { usePageScrollLock } from "@/lib/scroll-lock";
import type { Photo, VideoView } from "@/lib/types";
import { IconChevronLeft, IconChevronRight, IconExpand, IconX, useModalFocus } from "./ui";

function VideoSlide({ video, className, style }: { video: VideoView; className?: string; style?: React.CSSProperties }) {
  return <video src={video.url} poster={video.poster} controls playsInline preload="metadata" className={clsx("bg-black object-contain", className)} style={style} />;
}

function PlayBadge() {
  return (
    <span className="absolute inset-0 grid place-items-center bg-black/25" aria-hidden>
      <span className="grid size-7 place-items-center rounded-full bg-white/90 text-[11px] text-ink">▶</span>
    </span>
  );
}

/** The desktop frame of the main photo: shaped like the widest photo (within sane bounds), at most 80vh tall. */
export function desktopFrame(photos: Array<{ width: number; height: number }>): React.CSSProperties {
  const widest = photos.length ? Math.max(...photos.map((p) => p.width / p.height)) : 0.8;
  const aspect = Math.min(Math.max(widest, 0.6), 2);
  return { aspectRatio: aspect, width: `min(100%, calc(80vh * ${aspect}))` };
}

/** A phone carousel slide: tap opens the viewer, two fingers lift the photo for a quick closer look (lib/pinch-zoom.ts). */
function StripSlide({ frame, onOpen, onZoom, label, children }: { frame: number; onOpen: () => void; onZoom?: () => void; label: string; children: React.ReactNode }) {
  const pinch = usePinchZoom<HTMLButtonElement>({ onZoom });
  return (
    <button ref={pinch} className="relative w-full shrink-0 snap-center overflow-hidden bg-skeleton" style={{ aspectRatio: frame }} onClick={onOpen} aria-label={label}>
      {children}
    </button>
  );
}

/** Marks the cover as the place a card's photo flies to and from (photo-flight.tsx); its size, for before it loads. */
const flyProps = (p: Photo) => ({ "data-fly-target": "", "data-fly-w": p.width, "data-fly-h": p.height });

/**
 * Product gallery: main photo + thumbnails (desktop), swipe carousel (mobile), fullscreen viewer (frame 08).
 * A listing video, if any, is the last slide.
 */
/** Every photo is described for image search: «Чёрная куртка Carhartt — фото 2». */
const photoAlt = (title: string, i: number) => (i === 0 ? title : `${title} — фото ${i + 1}`);

export function Gallery({ photos, video, title, index, onIndex, overlay, onZoom }: { photos: Photo[]; video?: VideoView | null; title: string; index: number; onIndex: (i: number) => void; overlay?: React.ReactNode; onZoom?: () => void }) {
  const [fullscreen, setFullscreen] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const thumbnails = useRef<HTMLDivElement>(null);
  const count = photos.length + (video ? 1 : 0);
  const onVideo = !!video && index === photos.length;
  const viewer = usePresence(fullscreen && !onVideo);
  const go = useCallback((i: number) => onIndex((i + count) % count), [onIndex, count]);

  // Keep the mobile carousel in sync when the index changes from outside (e.g. "Смотреть на фото" for defects).
  // Во весь экран карусель за вьюером замирает: она скрыта, но её плавный скролл виден сквозь блюр, а её
  // промежуточные позиции onScroll гоняли индекс туда-сюда — тот самый «свайп по нескольку фото».
  // Флаг syncing отделяет программный скролл от жеста пальца (иначе цикл index → scroll → onScroll → index).
  const syncing = useRef(false);
  useEffect(() => {
    const el = strip.current;
    if (!el || fullscreen) return;
    if (Math.round(el.scrollLeft / el.clientWidth) === index) return;
    syncing.current = true;
    el.scrollTo({ left: index * el.clientWidth, behavior: "smooth" });
    const done = () => (syncing.current = false);
    el.addEventListener("scrollend", done, { once: true });
    const t = setTimeout(done, 450); // fallback, где scrollend не поддержан
    return () => {
      clearTimeout(t);
      el.removeEventListener("scrollend", done);
      syncing.current = false;
    };
  }, [index, fullscreen]);

  // When the main photo changes (arrows, fullscreen or a defect link), keep its thumbnail in the visible row.
  useEffect(() => {
    const row = thumbnails.current;
    const selected = row?.children[index] as HTMLElement | undefined;
    if (!row?.clientWidth || !selected) return;
    const left = selected.offsetLeft;
    const right = left + selected.offsetWidth;
    if (left < row.scrollLeft) row.scrollLeft = left;
    else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
  }, [index, count]);

  if (!count) return <div className="aspect-[4/5] rounded-3xl bg-skeleton" />;
  const current = photos[index] ?? photos[0];
  // Phone carousel: one frame for every slide, shaped like the cover (within sane bounds); each photo is shown whole.
  const first = photos[0];
  const frame = first ? Math.min(Math.max(first.width / first.height, 0.6), 1.5) : 0.8;
  const dots = [...photos.map((p) => p.id), ...(video ? [video.id] : [])];

  return (
    <div>
      {/* Mobile: swipe carousel */}
      <div className="relative -mx-4 md:hidden">
        <div
          ref={strip}
          className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
          onScroll={(e) => {
            const el = e.currentTarget;
            // Только жест пальца листает: программная прокрутка и карусель под вьюером молчат.
            if (syncing.current || fullscreen) return;
            const i = Math.round(el.scrollLeft / el.clientWidth);
            if (i !== index) onIndex(i);
          }}
        >
          {photos.map((p, i) => (
            <StripSlide key={p.id} frame={frame} onOpen={() => setFullscreen(true)} onZoom={onZoom} label={`Фото ${i + 1} из ${count}, открыть во весь экран`}>
              <BlurBackdrop src={p.urls.s} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.urls.l} alt={photoAlt(title, i)} className="relative size-full object-contain" loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : undefined} {...(i === 0 && flyProps(p))} />
            </StripSlide>
          ))}
          {video && (
            <div className="w-full shrink-0 snap-center">
              <VideoSlide video={video} className="w-full" style={{ aspectRatio: frame }} />
            </div>
          )}
        </div>
        {overlay}
        {count > 1 && (
          <div className={clsx("pointer-events-none absolute inset-x-0 flex justify-center gap-1.5", onVideo ? "top-3" : "bottom-3")} aria-hidden>
            {dots.map((id, i) => (
              <span key={id} className={clsx("size-1.5 rounded-full", i === index ? "bg-white" : "bg-white/50")} />
            ))}
          </div>
        )}
      </div>

      {/* Desktop: main photo + thumbnails. One frame for every photo, shaped like the widest of them and at most
          80% of the screen tall, so the photos don't sit between bands they don't need. */}
      <div className="hidden md:block">
        <div className="group relative mx-auto overflow-hidden rounded-3xl bg-skeleton" style={desktopFrame(photos)}>
          {onVideo ? (
            <VideoSlide video={video} className="absolute inset-0 size-full" />
          ) : (
            <button className="absolute inset-0 block cursor-zoom-in" onClick={() => setFullscreen(true)} aria-label="Открыть во весь экран">
              <BlurBackdrop key={`b-${current.id}`} src={current.urls.s} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={current.id} src={current.urls.l} alt={photoAlt(title, index)} className="fade-in relative size-full object-contain" fetchPriority={index === 0 ? "high" : undefined} {...(index === 0 && flyProps(current))} />
            </button>
          )}
          {overlay}
          {count > 1 && (
            <>
              <button aria-label="Предыдущее фото" onClick={() => go(index - 1)} className="absolute left-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 opacity-0 shadow transition group-hover:opacity-100 focus:opacity-100">
                <IconChevronLeft />
              </button>
              <button aria-label="Следующее фото" onClick={() => go(index + 1)} className="absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 opacity-0 shadow transition group-hover:opacity-100 focus:opacity-100">
                <IconChevronRight />
              </button>
            </>
          )}
          {!onVideo && (
            <span className="tabular absolute bottom-3 right-3 flex items-center gap-2 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white">
              {index + 1} / {count}
              <IconExpand className="size-3.5" />
            </span>
          )}
        </div>
        {count > 1 && (
          <div ref={thumbnails} className="relative mx-auto mt-3 flex flex-nowrap items-start gap-2 overflow-x-auto" style={{ width: desktopFrame(photos).width }}>
            {photos.map((p, i) => (
              <button
                key={p.id}
                onMouseEnter={() => onIndex(i)}
                onClick={() => onIndex(i)}
                aria-label={`Фото ${i + 1}${p.isDefect ? ", дефект" : ""}`}
                aria-current={i === index}
                className={clsx("relative aspect-square min-w-0 max-w-18 flex-[1_0_3rem] overflow-hidden rounded-xl border-2", i === index ? "border-ink" : "border-transparent opacity-80 hover:opacity-100")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.urls.s} alt="" className="size-full object-contain" />
                {p.isDefect && <span className="absolute inset-x-0 bottom-0 bg-warn-soft py-0.5 text-[10px] font-semibold text-warn">дефект</span>}
              </button>
            ))}
            {video && (
              <button
                onClick={() => onIndex(photos.length)}
                aria-label="Видео"
                aria-current={onVideo}
                className={clsx("relative aspect-square min-w-0 max-w-18 flex-[1_0_3rem] overflow-hidden rounded-xl border-2", onVideo ? "border-ink" : "border-transparent opacity-80 hover:opacity-100")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={video.poster} alt="" className="size-full object-contain" />
                <PlayBadge />
              </button>
            )}
          </div>
        )}
      </div>

      {viewer.mounted && <Fullscreen photos={photos} title={title} index={Math.min(index, photos.length - 1)} onIndex={(i) => onIndex((i + photos.length) % photos.length)} onClose={() => setFullscreen(false)} closing={viewer.closing} />}
    </div>
  );
}

/** How long the slide between two photos lasts (keep in sync with viewer-slide-* in globals.css). */
const SLIDE_MS = 320;

/**
 * Photo on its own over the blurred page. Phones: swipe sideways for the next photo, pull down to close (the photo
 * follows the finger and the page shows through more as it goes). Tap or wheel zooms.
 */
function Fullscreen({ photos, title, index, onIndex, onClose, closing }: { photos: Photo[]; title: string; index: number; onIndex: (i: number) => void; onClose: () => void; closing: boolean }) {
  const [zoom, setZoom] = useState(1);
  const [zoomFor, setZoomFor] = useState(index);
  // Offset of a zoomed photo, so the parts outside the screen can be reached (dragged with a finger or the mouse).
  const [pan, setPan] = useState({ x: 0, y: 0 });
  // Фото в слайде: прежнее (уезжает) и направление (1 — вперёд, новое въезжает справа; -1 — назад, слева).
  const [slide, setSlide] = useState<{ from: Photo; dir: 1 | -1; fromX: number } | null>(null);
  const slideTimer = useRef<number | null>(null);
  const animating = slide !== null;
  if (zoomFor !== index) {
    setZoomFor(index);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }
  if (zoom === 1 && (pan.x || pan.y)) setPan({ x: 0, y: 0 });
  const touch = useRef<{ x: number; y: number; t: number; axis: "x" | "y" | null } | null>(null);
  /** Траектория горизонтального жеста: старт по X и последние точки для скорости флика. */
  const track = useRef<{ x0: number; s: Array<{ x: number; t: number }> } | null>(null);
  const [pull, setPull] = useState(0);
  const [dragging, setDragging] = useState(false);
  const panDrag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const img = useRef<HTMLImageElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const p = photos[index];
  // Page behind is inert, Tab stays on the viewer's buttons, focus goes back to the photo on close.
  usePageScrollLock(true);
  useModalFocus(!closing, root);
  /** Keeps the zoomed photo covering the screen: it can move at most by the part that sticks out on each side. */
  const clampPan = (x: number, y: number) => {
    const el = img.current;
    if (!el) return { x: 0, y: 0 };
    const mx = Math.max(0, (el.offsetWidth * zoom - window.innerWidth) / 2);
    const my = Math.max(0, (el.offsetHeight * zoom - window.innerHeight) / 2);
    return { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
  };
  /** Перелистывает на соседнее фото со слайдом; fromX — с какого места стартует уходящее фото (жест пальцем). */
  const startSlide = (delta: 1 | -1, fromX = 0) => {
    if (animating || photos.length < 2) return;
    if (slideTimer.current) window.clearTimeout(slideTimer.current);
    setSlide({ from: p, dir: delta, fromX });
    setDragging(false);
    onIndex((index + delta + photos.length) % photos.length);
    slideTimer.current = window.setTimeout(() => {
      setSlide(null);
      slideTimer.current = null;
    }, SLIDE_MS);
  };
  useEffect(() => () => {
    if (slideTimer.current) window.clearTimeout(slideTimer.current);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") startSlide(-1);
      if (e.key === "ArrowRight") startSlide(1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, onIndex, onClose]);
  // How far the photo is pulled down, 0…1: drives the backdrop's fade.
  const share = Math.min(1, Math.max(0, pull) / 320);

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр фото"
      data-closing={closing || undefined}
      className="fade-in fixed inset-0 z-[80] flex touch-none items-center justify-center overscroll-none"
      onWheel={(e) => {
        if (!animating) setZoom((z) => Math.min(3, Math.max(1, z - e.deltaY * 0.002)));
      }}
      onTouchStart={(e) => {
        if (animating || e.touches.length !== 1) {
          track.current = null;
          touch.current = null;
          return;
        }
        track.current = { x0: e.touches[0].clientX, s: [{ x: e.touches[0].clientX, t: performance.now() }] };
        touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), axis: null };
      }}
      onTouchMove={(e) => {
        const t = touch.current;
        if (!t || zoom > 1 || e.touches.length > 1) return;
        const x = e.touches[0].clientX;
        const dx = x - t.x;
        const dy = e.touches[0].clientY - t.y;
        // The first clear direction wins: sideways pages, down closes.
        if (!t.axis && Math.hypot(dx, dy) > 8) t.axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x";
        if (t.axis === "y") {
          setDragging(true);
          setPull(dy > 0 ? dy : dy / 4);
          return;
        }
        if (t.axis !== "x" || !track.current) return;
        setDragging(true);
        track.current.s.push({ x, t: performance.now() });
        while (track.current.s.length > 2 && performance.now() - track.current.s[0].t > 100) track.current.s.shift();
        // Фото живо следует за пальцем: прямая запись трансформа, без ре-рендеров и лагов.
        const el = img.current;
        if (el) el.style.transform = `translate(${(x - track.current.x0).toFixed(1)}px, 0) scale(1)`;
      }}
      onTouchCancel={() => {
        // Система забрала касание (край экрана, шторка, второй палец): вернуть фото на место, не листать.
        touch.current = null;
        track.current = null;
        setDragging(false);
        setPull(0);
        const el = img.current;
        if (el) {
          el.style.transition = "transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1)";
          el.style.transform = "";
          window.setTimeout(() => (el.style.transition = ""), 260);
        }
      }}
      onTouchEnd={(e) => {
        const t = touch.current;
        const tr = track.current;
        touch.current = null;
        track.current = null;
        setDragging(false);
        if (!t || zoom > 1) return setPull(0);
        const changed = e.changedTouches[0];
        const dy = changed.clientY - t.y;
        if (t.axis === "y") {
          const speed = dy / Math.max(1, Date.now() - t.t);
          if (dy > 110 || (dy > 40 && speed > 0.5)) onClose();
          else setPull(0);
          return;
        }
        if (!tr) return;
        const dx = changed.clientX - tr.x0;
        const a = tr.s[0];
        const b = tr.s[tr.s.length - 1];
        const vx = a && b && b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
        const el = img.current;
        if (Math.abs(dx) > 60 || (Math.abs(dx) > 24 && Math.abs(vx) > 0.5)) {
          // Сбросить живой сдвиг ДО смены фото: React отрисует новую позу, остатков не останется.
          if (el) {
            el.style.transition = "";
            el.style.transform = "";
          }
          // Уходящее фото стартует с того места, где его оставил палец, и доезжает до края.
          startSlide(dx < 0 ? 1 : -1, dx);
        } else if (el && Math.abs(dx) > 2) {
          // Недотянул — плавно заводится обратно на место.
          el.style.transition = "transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1)";
          el.style.transform = "";
          window.setTimeout(() => (el.style.transition = ""), 260);
        }
      }}
    >
      {/* The page, blurred and washed in its own paper colour. */}
      <div aria-hidden className="absolute inset-0 bg-paper/75 backdrop-blur-2xl" style={{ opacity: 1 - share * 0.7 }} onClick={onClose} />
      {/* Уходящее фото: доезжает до края, пока новое въезжает с другой стороны. */}
      {slide && (
        <div
          key={`out-${slide.from.id}`}
          aria-hidden
          className="viewer-slide-out pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform"
          style={{ "--slide-from": `${slide.fromX}px`, "--slide-to": slide.dir > 0 ? "-100%" : "100%" } as React.CSSProperties}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={slide.from.urls.l} alt="" draggable={false} className="relative max-h-full max-w-full object-contain shadow-[var(--shadow-float)]" />
        </div>
      )}
      <div
        key={p.id}
        className={clsx("absolute inset-0 flex items-center justify-center will-change-transform", slide && "viewer-slide-in")}
        style={{ "--slide-from": slide?.dir === -1 ? "-100%" : "100%" } as React.CSSProperties}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={img}
          src={p.urls.l}
          alt={photoAlt(title, index)}
          draggable={false}
          onPointerDown={(e) => {
            if (animating || zoom <= 1 || !e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            panDrag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
            setDragging(true);
          }}
          onPointerMove={(e) => {
            const d = panDrag.current;
            if (!d) return;
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (Math.hypot(dx, dy) > 4) d.moved = true;
            setPan(clampPan(d.px + dx, d.py + dy));
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => {
            panDrag.current = null;
            setDragging(false);
          }}
          onClick={() => {
            if (animating) return;
            // A drag that moved the photo is not a tap: it must not zoom out.
            const moved = panDrag.current?.moved;
            panDrag.current = null;
            if (!moved) setZoom((z) => (z > 1 ? 1 : 2));
          }}
          className={clsx("relative max-h-full max-w-full object-contain shadow-[var(--shadow-float)]", !dragging && !animating && "transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]", zoom > 1 ? "cursor-zoom-out" : "cursor-zoom-in")}
          style={{ transform: `translate(${pan.x}px, ${pan.y + pull}px) scale(${zoom * (1 - share * 0.15)})` }}
        />
      </div>
      <button data-modal-close aria-label="Закрыть" onClick={onClose} className="absolute right-4 top-[calc(1rem+env(safe-area-inset-top))] grid size-11 place-items-center rounded-full bg-surface/80 text-ink shadow-sm hover:bg-surface" style={{ opacity: 1 - share }}>
        <IconX />
      </button>
      {photos.length > 1 && (
        <>
          <button aria-label="Предыдущее фото" onClick={() => startSlide(-1)} className="absolute left-4 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-surface/80 text-ink shadow-sm hover:bg-surface md:grid">
            <IconChevronLeft />
          </button>
          <button aria-label="Следующее фото" onClick={() => startSlide(1)} className="absolute right-4 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-surface/80 text-ink shadow-sm hover:bg-surface md:grid">
            <IconChevronRight />
          </button>
          <span className="tabular absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 rounded-full bg-surface/80 px-3 py-1 text-sm text-ink-2" style={{ opacity: 1 - share }}>
            {index + 1} / {photos.length}
          </span>
        </>
      )}
    </div>
  );
}

/** The same photo, blurred, filling the frame around a photo shown whole (as Instagram and Telegram do). */

export { BlurBackdrop };
