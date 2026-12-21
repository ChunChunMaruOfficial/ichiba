"use client";

import { CardGallery } from "./card-gallery";
import { BlurBackdrop } from "./blur-backdrop";
import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { usePinchZoom } from "@/lib/pinch-zoom";
import type { Card } from "@/lib/types";
import { IconCamera } from "./ui";

type PhotoProps = { card: Pick<Card, "cover" | "title" | "status" | "previews">; sizes?: string; className?: string; eager?: boolean; uniform?: number; onZoom?: () => void };

/** A closed eye and overlapping waves, printed on a slightly tilted paper seal. */
function HiddenSeal() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center bg-black/15">
      <svg viewBox="0 0 120 120" className="h-[58%] max-h-32 w-[58%] max-w-32 -rotate-12 text-shu drop-shadow-md" fill="none" stroke="currentColor" strokeLinecap="round">
        <circle cx="60" cy="60" r="56" fill="var(--paper)" fillOpacity=".96" strokeWidth="4" />
        <circle cx="60" cy="60" r="50" strokeWidth="1.5" />
        <path d="M40 31q20 19 40 0M43 34l-5 5m14-1-2 6m10-3v5m8-8 2 6m7-10 5 5" strokeWidth="3" />
        <path d="M17 49h86M17 76h86" strokeWidth="2" />
        <text x="60" y="69" textAnchor="middle" fill="currentColor" stroke="none" fontFamily="Georgia, serif" fontSize="18" fontWeight="bold" letterSpacing=".5">СКРЫТО</text>
        <path d="M33 90q13-18 27 0 14-18 27 0M37 93q7-10 15-5m16 0q8-5 15 5M45 98q15-17 30 0M51 100q9-10 18 0" strokeWidth="2.4" />
      </svg>
    </span>
  );
}

export function ItemPhoto(props: PhotoProps) {
  const urls = props.card.cover?.urls;
  if (urls && props.card.status==="PUBLISHED" && props.card.previews?.length) {
    return <CardGallery key={urls.m} photos={props.card.previews}>
      {active => <PhotoFrame {...props} preview={active}/>}
    </CardGallery>;
  }
  return <PhotoFrame key={urls && JSON.stringify([urls.s, urls.m, urls.l])} {...props} />;
}

/**
 * Photo that fades in when loaded and keeps its real aspect ratio (no forced crop). Two fingers lift it out of the
 * card for a closer look (lib/pinch-zoom.ts); `onZoom` hears of it.
 */
function PhotoFrame({ card, sizes = "(min-width: 1024px) 25vw, 50vw", className, eager, uniform, onZoom, preview }: PhotoProps & {preview?:string}) {
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const urls = card.cover?.urls;
  const fallback = urls && [urls.m, urls.s, urls.l].find(url => !errors.includes(url));
  const failed = !fallback;
  const img = useRef<HTMLImageElement>(null);
  const hidden = card.status === "HIDDEN";
  const pinch = usePinchZoom<HTMLDivElement>({ hiRes: preview || card.cover?.urls.l, onZoom, enabled: !!card.cover && !failed && !hidden });
  // A server-rendered photo can finish loading before React attaches onLoad: it would then stay invisible.
  useEffect(() => {
    const el = img.current;
    if (!el?.complete || !el.naturalWidth) return;
    const t = setTimeout(() => setLoaded(true), 0);
    return () => clearTimeout(t);
  }, [fallback]);
  // Masonry keeps each photo's own shape; rows (`uniform`: the row's height-to-width) use one frame, as tall as
  // the row's tallest photo, and fit the whole photo inside it.
  const ratio = uniform ? `1 / ${uniform}` : card.cover ? `${card.cover.width} / ${card.cover.height}` : "4 / 5";
  return (
    <div ref={pinch} className={clsx("relative overflow-hidden bg-skeleton", card.cover && !loaded && !failed && "item-placeholder", className)} style={{ aspectRatio: ratio }}>
      {/* A fixed frame (rows) leaves bands around the photo: they get its own blurred colours. Masonry keeps the
          photo's shape, so there is nothing to fill. */}
      {uniform && card.cover && !failed && <BlurBackdrop src={card.cover.urls.s} />}
      {card.cover && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- variants are pre-sized WebP from our own storage
        <img
          key={errors.length}
          ref={img}
          src={fallback}
          srcSet={errors.length ? undefined : `${card.cover.urls.s} 320w, ${card.cover.urls.m} 640w, ${card.cover.urls.l} 1280w`}
          sizes={sizes}
          alt={card.title}
          loading={eager ? "eager" : "lazy"}
          // The first cards are the page's largest paint: fetched first and shown at once, without the fade-in that waits
          // for scripts (a server-rendered photo would stay invisible until hydration).
          fetchPriority={eager ? "high" : undefined}
          decoding={eager ? "sync" : "async"}
          onLoad={() => setLoaded(true)}
          onError={({ currentTarget }) => {
            const source = currentTarget.currentSrc || currentTarget.src;
            const broken = [card.cover!.urls.m, card.cover!.urls.s, card.cover!.urls.l]
              .find(url => new URL(url, document.baseURI).href === source) ?? fallback;
            setLoaded(false);
            setErrors([...errors, broken]);
          }}
          className={clsx(
            "absolute inset-0 size-full object-contain transition-[opacity,transform] duration-300",
            loaded || eager ? "opacity-100" : "opacity-0",
            hidden && "scale-115 blur-[9px] saturate-50",
            card.status === "SOLD" && "opacity-60 grayscale-[30%]",
          )}
        />
      ) : (
        <div role="img" aria-label={card.cover ? "Фото недоступно" : "Нет фото"} className="absolute inset-0 grid place-items-center text-muted">
          <IconCamera className="size-6 opacity-50" />
        </div>
      )}
      {preview && <div key={preview} className="card-preview pointer-events-none absolute inset-0 bg-skeleton" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="" className="size-full object-contain" draggable={false}/>
      </div>}
      {hidden && <HiddenSeal />}
    </div>
  );
}
