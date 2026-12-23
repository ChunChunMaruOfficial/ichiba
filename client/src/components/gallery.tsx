"use client";

import { productSizes, productSrcSet } from "@/lib/product-photo";
import { BlurBackdrop } from "./blur-backdrop";
import useEmblaCarousel from "embla-carousel-react";
import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePinchZoom } from "@/lib/pinch-zoom";
import { usePresence } from "@/lib/presence";
import { usePageScrollLock } from "@/lib/scroll-lock";
import type { Photo, VideoView } from "@/lib/types";
import { IconChevronLeft, IconChevronRight, IconExpand, IconX, useModalFocus } from "./ui";

function VideoSlide({ video, className, style }: { video: VideoView; className?: string; style?: React.CSSProperties }) {
  return <video src={video.url} poster={video.poster} controls playsInline preload="none" className={clsx("bg-black object-contain", className)} style={style} />;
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
  const returning = useRef(false);
  useEffect(() => {
    const el = strip.current;
    if (!el?.clientWidth) return;
    if (fullscreen) {
      returning.current = true;
      return;
    }
    if (returning.current) {
      returning.current = false;
      el.scrollLeft = index * el.clientWidth;
      return;
    }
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
              <img src={p.urls.l} srcSet={productSrcSet(p.urls)} sizes={productSizes} alt={photoAlt(title, i)} className="relative size-full object-contain" loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : undefined} {...(i === 0 && flyProps(p))} />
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
              <img key={current.id} src={current.urls.l} srcSet={productSrcSet(current.urls)} sizes={productSizes} alt={photoAlt(title, index)} className="fade-in relative size-full object-contain" fetchPriority={index === 0 ? "high" : undefined} {...(index === 0 && flyProps(current))} />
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
                <img src={p.urls.s} alt="" loading="lazy" decoding="async" fetchPriority="low" className="size-full object-contain" />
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
                <img src={video.poster} alt="" loading="lazy" fetchPriority="low" className="size-full object-contain" />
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

/**
 * Photo on its own over the blurred page. Phones: swipe sideways for the next photo, pull down to close (the photo
 * follows the finger and the page shows through more as it goes). Tap or wheel zooms.
 */
function Fullscreen({ photos, title, index: initialIndex, onIndex, onClose: dismiss, closing }: { photos: Photo[]; title: string; index: number; onIndex: (i: number) => void; onClose: () => void; closing: boolean }) {
  const [startIndex] = useState(initialIndex);
  const [index, setIndex] = useState(startIndex);
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  const pan = useRef({ x: 0, y: 0 });
  const root = useRef<HTMLDivElement>(null);
  const applyPan = useCallback((point: { x: number; y: number }) => {
    pan.current = point;
    root.current?.style.setProperty("--pan-x", point.x + "px");
    root.current?.style.setProperty("--pan-y", point.y + "px");
  }, []);
  const touch = useRef<{ x: number; y: number; time: number; vertical?: boolean } | null>(null);
  const [viewport, carousel] = useEmblaCarousel({
    startIndex,
    loop: photos.length > 1,
    duration: 24,
    watchDrag: (api) => photos.length > 1 && !api.rootNode().hasAttribute("data-zoomed"),
    breakpoints: { "(prefers-reduced-motion: reduce)": { duration: 0 } },
  });

  useEffect(() => {
    if (!carousel) return;
    const select = () => {
      setIndex(carousel.selectedScrollSnap());
      setZoom(1);
      applyPan({ x: 0, y: 0 });
    };
    carousel.on("select", select);
    return () => { carousel.off("select", select); };
  }, [carousel, applyPan]);

  // Commit once on close so the gallery behind the blur stays still during swipes.
  const onClose = useCallback(() => {
    if (closing) return;
    onIndex(carousel?.selectedScrollSnap() ?? index);
    dismiss();
  }, [carousel, closing, dismiss, index, onIndex]);
  const panDrag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const img = useRef<HTMLImageElement>(null);

  // Page behind is inert, Tab stays on the viewer's buttons, focus goes back to the photo on close.
  usePageScrollLock(true);
  useModalFocus(!closing, root);
  /** Keeps the zoomed photo covering the screen: it can move at most by the part that sticks out on each side. */
  const clampPan = (x: number, y: number, scale = zoom) => {
    const el = img.current;
    if (!el) return { x: 0, y: 0 };
    const mx = Math.max(0, (el.offsetWidth * scale - window.innerWidth) / 2);
    const my = Math.max(0, (el.offsetHeight * scale - window.innerHeight) / 2);
    return { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") carousel?.scrollPrev();
      if (event.key === "ArrowRight") carousel?.scrollNext();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [carousel, onClose]);

  function pull(distance: number) {
    const el = root.current;
    if (!el) return;
    const share = Math.min(1, Math.max(0, distance) / 320);
    el.style.setProperty("--pull-y", distance + "px");
    el.style.setProperty("--pull-scale", String(1 - share * 0.15));
    el.style.setProperty("--veil-opacity", String(1 - share * 0.7));
    el.style.setProperty("--controls-opacity", String(1 - share));
  }

  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр фото"
      data-closing={closing || undefined}
      className="fade-in fixed inset-0 z-[80] flex touch-none items-center justify-center overscroll-none"
      onWheel={(e) => {
        const next = Math.min(3, Math.max(1, zoom - e.deltaY * 0.002));
        applyPan(clampPan(pan.current.x, pan.current.y, next));
        setZoom(next);
      }}
      onTouchStart={(e) => {
        if (zoom > 1 || e.touches.length !== 1) {
          touch.current = null;
          setDragging(false);
          pull(0);
          return;
        }
        const point = e.touches[0];
        touch.current = { x: point.clientX, y: point.clientY, time: performance.now() };
      }}
      onTouchMove={(e) => {
        const start = touch.current;
        if (!start || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - start.x;
        const dy = e.touches[0].clientY - start.y;
        if (start.vertical === undefined && Math.hypot(dx, dy) > 5) {
          start.vertical = !e.defaultPrevented && Math.abs(dy) > Math.abs(dx);
          if (start.vertical) setDragging(true);
        }
        if (start.vertical) pull(dy > 0 ? dy : dy / 4);
      }}
      onTouchCancel={() => {
        touch.current = null;
        setDragging(false);
        pull(0);
      }}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        if (!start?.vertical) return;
        setDragging(false);
        const dy = e.changedTouches[0].clientY - start.y;
        const speed = dy / Math.max(1, performance.now() - start.time);
        if (dy > 110 || (dy > 40 && speed > 0.5)) onClose();
        else pull(0);
      }}
    >
      <div aria-hidden className="absolute inset-0 bg-paper/75 backdrop-blur-2xl" style={{ opacity: "var(--veil-opacity, 1)" }} />
      <div ref={viewport} data-zoomed={zoom > 1 || undefined} className="absolute inset-0 overflow-hidden">
        <div className="flex h-full transform-[var(--initial-slide)]" style={{ "--initial-slide": `translateX(-${startIndex * 100}%)` } as React.CSSProperties}>
          {photos.map((p, i) => {
            const active = i === index;
            const distance = Math.abs(i - index);
            const nearby = Math.min(distance, photos.length - distance) <= 1;
            return (
              <div
                key={p.id}
                aria-hidden={!active}
                className="relative flex h-full min-w-0 flex-[0_0_100%] items-center justify-center overflow-hidden"
                onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={active ? img : undefined}
                  src={p.urls.l}
                  alt={active ? photoAlt(title, i) : ""}
                  loading={nearby ? "eager" : "lazy"}
                  decoding="async"
                  fetchPriority={active ? "high" : "auto"}
                  draggable={false}
                  onPointerDown={(e) => {
                    if (!active || zoom <= 1 || !e.isPrimary) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    panDrag.current = { x: e.clientX, y: e.clientY, px: pan.current.x, py: pan.current.y, moved: false };
                    setDragging(true);
                  }}
                  onPointerMove={(e) => {
                    const d = panDrag.current;
                    if (!d || !e.buttons) return;
                    const dx = e.clientX - d.x;
                    const dy = e.clientY - d.y;
                    if (Math.hypot(dx, dy) > 4) d.moved = true;
                    applyPan(clampPan(d.px + dx, d.py + dy));
                  }}
                  onPointerUp={() => setDragging(false)}
                  onPointerCancel={() => {
                    panDrag.current = null;
                    setDragging(false);
                  }}
                  onClick={() => {
                    if (!active) return;
                    // A drag that moved the photo is not a tap: it must not zoom out.
                    const moved = panDrag.current?.moved;
                    panDrag.current = null;
                    if (!moved) {
                      applyPan({ x: 0, y: 0 });
                      setZoom((z) => (z > 1 ? 1 : 2));
                    }
                  }}
                  className={clsx("relative max-h-full max-w-full object-contain shadow-[var(--shadow-float)]", active && !dragging && "transition-transform duration-300 ease-out", zoom > 1 ? "cursor-zoom-out" : "cursor-zoom-in")}
                  style={active ? { transform: `translate3d(var(--pan-x, 0px), calc(var(--pan-y, 0px) + var(--pull-y, 0px)), 0) scale(${zoom}) scale(var(--pull-scale, 1))` } : undefined}
                />
              </div>
            );
          })}
        </div>
      </div>
      <button data-modal-close aria-label="Закрыть" onClick={onClose} className="absolute right-4 top-[calc(1rem+env(safe-area-inset-top))] grid size-11 place-items-center rounded-full bg-surface/80 text-ink shadow-sm hover:bg-surface" style={{ opacity: "var(--controls-opacity, 1)" }}>
        <IconX />
      </button>
      {photos.length > 1 && (
        <>
          <button aria-label="Предыдущее фото" onClick={() => carousel?.scrollPrev()} className="absolute left-4 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-surface/80 text-ink shadow-sm hover:bg-surface md:grid">
            <IconChevronLeft />
          </button>
          <button aria-label="Следующее фото" onClick={() => carousel?.scrollNext()} className="absolute right-4 top-1/2 hidden size-12 -translate-y-1/2 place-items-center rounded-full bg-surface/80 text-ink shadow-sm hover:bg-surface md:grid">
            <IconChevronRight />
          </button>
          <span className="tabular absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 rounded-full bg-surface/80 px-3 py-1 text-sm text-ink-2" style={{ opacity: "var(--controls-opacity, 1)" }}>
            {index + 1} / {photos.length}
          </span>
        </>
      )}
    </div>
  );
}

/** The same photo, blurred, filling the frame around a photo shown whole (as Instagram and Telegram do). */

export { BlurBackdrop };
