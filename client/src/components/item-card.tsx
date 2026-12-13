"use client";

import { BlurBackdrop } from "./blur-backdrop";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { reportZoom, useImpression } from "@/lib/engagement";
import { useFavorite } from "@/lib/hooks";
import { usePinchZoom } from "@/lib/pinch-zoom";
import { conditionLabel, shownSize, PRICE_ON_REQUEST } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import type { Card } from "@/lib/types";
import { itemHref } from "@/lib/item-path";
import { AuctionTimer, auctionPrice } from "./auction";
import { scheduleLabel } from "./schedule-picker";
import { useSession } from "./session";
import { usePrefs } from "@/lib/prefs";
import { OwnerActions } from "./owner-stats";
import { Nefuda } from "./shop/nefuda";
import { Hanko, IconHeart, Seal, StatusBadge } from "./ui";

/**
 * Photo that fades in when loaded and keeps its real aspect ratio (no forced crop). Two fingers lift it out of the
 * card for a closer look (lib/pinch-zoom.ts); `onZoom` hears of it.
 */
function ItemPhoto({ card, sizes = "(min-width: 1024px) 25vw, 50vw", className, eager, uniform, onZoom }: { card: Pick<Card, "cover" | "title" | "status">; sizes?: string; className?: string; eager?: boolean; uniform?: number; onZoom?: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const pinch = usePinchZoom<HTMLDivElement>({ hiRes: card.cover?.urls.l, onZoom, enabled: !!card.cover && !failed });
  // A server-rendered photo can finish loading before React attaches onLoad: it would then stay invisible.
  useEffect(() => {
    const el = img.current;
    if (!el?.complete) return;
    const t = setTimeout(() => (el.naturalWidth ? setLoaded(true) : setFailed(true)), 0);
    return () => clearTimeout(t);
  }, []);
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
          ref={img}
          src={card.cover.urls.m}
          srcSet={`${card.cover.urls.s} 320w, ${card.cover.urls.m} 640w, ${card.cover.urls.l} 1280w`}
          sizes={sizes}
          alt={card.title}
          loading={eager ? "eager" : "lazy"}
          // The first cards are the page's largest paint: fetched first and shown at once, without the fade-in that waits
          // for scripts (a server-rendered photo would stay invisible until hydration).
          fetchPriority={eager ? "high" : undefined}
          decoding={eager ? "sync" : "async"}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={clsx(
            "absolute inset-0 size-full object-contain transition-[opacity,transform] duration-300",
            loaded || eager ? "opacity-100" : "opacity-0",
            card.status === "SOLD" && "opacity-60 grayscale-[30%]",
          )}
        />
      ) : (
        <div className="absolute inset-0 grid place-items-center text-xs text-ink-2">Нет фото</div>
      )}
    </div>
  );
}

function BuyButton({ card, className }: { card: Card; className?: string }) {
  const router = useRouter();
  const { me, requireAuth } = useSession();
  if (me?.id === card.seller.id || card.status === "SOLD") return null;
  if (card.auction) {
    return (
      <Link href={itemHref(card)} className={clsx("btn-wa btn-wa-ink rounded-xl px-3 py-2 text-center text-sm font-semibold", className)}>
        Сделать ставку
      </Link>
    );
  }
  const reserved = card.status === "RESERVED";
  return (
    <button
      disabled={reserved}
      onClick={(e) => {
        e.preventDefault();
        // A negotiable price or a size to pick is settled on the item page (offer, chat, size picker), not in the buy form.
        if (card.priceNegotiable || card.multiSize) router.push(itemHref(card));
        else requireAuth(() => router.push(`/buy/${card.id}`));
      }}
      className={clsx("btn-wa btn-wa-ink rounded-xl px-3 py-2 text-sm font-semibold disabled:bg-ink/10 disabled:text-ink-2", className)}
    >
      {/* An open price is asked for on the item page (a chat with the question ready), so the button says so. */}
      {card.priceNegotiable ? "Узнать цену" : "Купить"}
    </button>
  );
}

/** Round «Нравится» on the photo; the heart lands like a stamp and fills with cinnabar. */
function HeartButton({ card, source, className }: { card: Card; source: "feed" | "search" | "wardrobe"; className?: string }) {
  const { isFavorite, toggle } = useFavorite(card, source);
  return (
    <button
      aria-label={isFavorite ? "Убрать из избранного" : "В избранное"}
      aria-pressed={isFavorite}
      onClick={(e) => {
        e.preventDefault();
        toggle();
      }}
      className={clsx("on-photo grid size-10 place-items-center rounded-full transition-transform duration-200 hover:scale-105", isFavorite ? "text-heart" : "text-ink", className)}
    >
      <IconHeart key={String(isFavorite)} className={clsx("size-5", isFavorite && "stamp")} filled={isFavorite} />
    </button>
  );
}

/** Seal on the photo for sold/reserved items; other non-live statuses keep the word badge. */
function StatusMark({ card, className }: { card: Card; className?: string }) {
  if (card.status === "SOLD") return <Hanko kind="sold" className={className} />;
  if (card.status === "RESERVED") return <Hanko kind="reserved" className={className} />;
  if (card.status !== "PUBLISHED") return <StatusBadge status={card.status} className={className} />;
  if (card.auction) return <AuctionTimer endsAt={card.auction.endsAt} className={className} />;
  return null;
}

const seals = (card: Card) => (card.status === "PUBLISHED" && !card.auction ? (card.labels ?? []) : []);
const hasSeal = (card: Card) => seals(card).length > 0;
/** Each seal in a row leans its own way, like stamps pressed one after another. */
const TILTS = [7, -4, 5, -6];

/**
 * The seals the brand chose, in a row. In rows (`grid`) they are pressed over the photo's bottom-right corner and
 * hang past it; in the home feed they stay inside its top-right corner (clear of the price tag), stuck on askew with
 * faint tape. They step aside while the desktop hover panel / «Купить» covers the photo.
 */
function CardSeal({ card, stuck }: { card: Card; stuck?: boolean }) {
  const list = seals(card);
  return list.length ? (
    <span className={clsx("pointer-events-none absolute z-10 flex flex-row-reverse items-start gap-1 transition-opacity md:group-focus-within:opacity-0 md:group-hover:opacity-0", stuck ? "right-3 top-3.5" : "-bottom-3 -right-2 items-end")}>
      {list.map((kind, i) => (
        <Seal key={kind} kind={kind} stuck={stuck} tilt={stuck ? TILTS[i % TILTS.length] : -TILTS[i % TILTS.length]} />
      ))}
    </span>
  ) : null;
}

/** Price on a paper tag tied on with a cinnabar thread (値札); a price cut shows the new price in cinnabar and the old one struck. */
function PriceTag({ price, previous, className }: { price: string; previous?: string | null; className?: string }) {
  return (
    <span className={clsx("pl-1.5 drop-shadow-[0_2px_5px_rgb(0_0_0/0.28)]", className)}>
      <Nefuda className="tabular text-[15px] font-bold leading-6">
        <span className={previous ? "text-shu" : undefined}>{price}</span>
        {/* Старая цена — с валютой (как у новой): «1 200 BYN» или «$85»; struck keeps 5.3:1 on the kraft tag. */}
        {previous && <s className="ml-1.5 text-xs font-medium opacity-85">{previous}</s>}
      </Nefuda>
    </span>
  );
}

/**
 * Item card. `feed` (Home) keeps the photo clean — only a price tag — and reveals details on hover
 * (frame 06). `grid` (Search, Favorites, Wardrobe) always shows price, size, title, condition, seller (frame 07).
 */
/** "−70%" against the shop price, and a play mark when the listing has a video. */
function CardMarks({ card, discount, sealsBelow }: { card: Card; discount: number; sealsBelow?: boolean }) {
  if (!discount && !card.hasVideo) return null;
  return (
    // Where the seals take the bottom-right corner (rows), the marks move to the left one.
    <span className={clsx("pointer-events-none absolute bottom-2.5 flex gap-1", sealsBelow && hasSeal(card) ? "left-2.5" : "right-2.5")}>
      {card.hasVideo && (
        <span className="on-photo grid size-7 place-items-center rounded-full text-ink" title="Есть видео">
          <svg viewBox="0 0 24 24" className="ml-0.5 size-3.5" fill="currentColor" aria-label="Есть видео">
            <path d="M7 4.5v15l12-7.5Z" />
          </svg>
        </span>
      )}
      {discount > 0 && <span className="on-photo rounded-full px-2 py-1 text-[11px] font-bold leading-none text-shu">−{discount}%</span>}
    </span>
  );
}

/**
 * One card for every list on the site; its look is the person's choice (settings → «Оформление», lib/prefs.ts):
 * «minimal» is the photo with the price tag, the rest on hover; «detailed» has price, size, title, condition and the
 * seller under the photo. `source` says what the list is (for likes and impressions), never how the card looks.
 */
export function ItemCard({ card, source = "search", eager, uniform }: { card: Card; source?: "feed" | "search" | "wardrobe"; eager?: boolean; uniform?: number }) {
  const minimal = usePrefs().prefs.cardStyle === "minimal";
  // Цена в валюте посетителя (настройки); курс не пришёл — в BYN (lib/money.ts).
  const money = useMoney();
  // One reference price per card: the higher of the shop's own price (originalPrice) and the price before a cut on
  // ichiba (previousPrice). The struck number and the «−N%» mark both come from it: a card used to strike 65 and say
  // −31%, counted from 84.
  const higher = !card.auction && card.price ? Math.max(card.originalPrice ?? 0, card.previousPrice ?? 0) : 0;
  const reference = card.price && higher > card.price ? higher : null;
  const discount = reference ? Math.round((1 - card.price! / reference) * 100) : 0;
  // A price left open is a quiet line, never the paper tag: «Цена по запросу» was the loudest thing on the card.
  const negotiable = !card.auction && !!card.priceNegotiable;
  const price = card.auction ? auctionPrice(card.auction, money) : negotiable ? PRICE_ON_REQUEST : card.price == null ? "Без цены" : money.format(card.price);
  const referenceShown = reference != null ? money.format(reference) : null;
  const size = shownSize(card.size);
  const { me } = useSession();
  // One's own items (drafts included) can't be liked, and only live items have «Похожие».
  const mine = me?.id === card.seller.id;
  const live = card.status === "PUBLISHED" || card.status === "RESERVED" || card.status === "SOLD";
  // Feed cards a signed-in person scrolls past shape their «Для вас» (lib/engagement.ts).
  const shownRef = useImpression(source === "feed" && me && !mine ? card.id : null);
  // So does pinching its photo open: a closer look than scrolling past.
  const onZoom = me && !mine ? () => reportZoom(card.id) : undefined;

  if (minimal) {
    return (
      <article ref={shownRef} className="reveal group relative">
        {/* relative: the tag and marks sit on the photo, not on the photo + caption below it (phones). */}
        <Link href={itemHref(card)} className="relative block overflow-hidden rounded-[18px]">
          <ItemPhoto card={card} eager={eager} uniform={uniform} onZoom={onZoom} className="rounded-[18px] transition-transform duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover:scale-[1.03]" />
          {!negotiable && <PriceTag price={price} previous={referenceShown} className="absolute bottom-2.5 left-0 transition-opacity md:group-hover:opacity-0 md:[@media(hover:none)]:opacity-0" />}
          <span className="transition-opacity md:group-hover:opacity-0 md:[@media(hover:none)]:opacity-0">
            <CardMarks card={card} discount={discount} />
          </span>
          <StatusMark card={card} className="absolute left-3 top-3" />
          <CardSeal card={card} stuck />
        </Link>
        {/* Desktop hover / keyboard focus panel; on tablets (no hover) it is always shown, else Buy and ♡ are out of reach. */}
        <div className="panel pointer-events-none absolute inset-x-2 bottom-2 hidden translate-y-1 rounded-[20px] p-3 opacity-0 transition-[opacity,transform] duration-200 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 md:block [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100">
          {/* The title opens the item too: the panel covers the photo's lower part, and a click on the name did nothing.
              Out of the tab order: the photo link above already is this card's link for keyboards and screen readers. */}
          <Link href={itemHref(card)} tabIndex={-1} className="block truncate text-sm font-medium hover:underline hover:underline-offset-4">
            {card.title}
          </Link>
          {negotiable ? (
            <p className="mt-0.5 text-sm font-medium text-ink-2">{price}</p>
          ) : (
            <p className="tabular mt-0.5 text-lg font-bold">
              <span className={reference ? "text-shu" : undefined}>{price}</span>
              {reference && <s className="ml-2 text-sm font-normal text-muted">{referenceShown}</s>}
            </p>
          )}
          <p className="truncate text-xs text-ink-2">
            {[size, card.condition && conditionLabel(card.condition, card.hasTags)].filter(Boolean).join(" · ")}
          </p>
          {mine ? (
            <OwnerActions card={card} className="mt-2.5" />
          ) : (
            <div className="mt-2.5 flex items-center gap-2">
              <BuyButton card={card} className="flex-1" />
              <HeartButton card={card} source={source === "search" ? "feed" : source} className="!bg-surface !shadow-[inset_0_0_0_1px_var(--line-strong)]" />
            </div>
          )}
        </div>
        <div className="card-info -mx-1 mt-1 rounded-lg px-1.5 py-0.5 text-[13px] text-ink-2 md:hidden">
          <p className="truncate">
            {card.title}
            {size && <span className="text-muted"> · {size}</span>}
          </p>
          {/* Phones: no tag on the photo for an open price, so the caption says it. */}
          {negotiable && <p className="text-xs text-muted">{price}</p>}
        </div>
      </article>
    );
  }

  return (
    <article ref={shownRef} className="reveal group relative">
      <div className="relative">
        <Link href={itemHref(card)} className="block overflow-hidden rounded-[18px]" tabIndex={-1} aria-hidden>
          <ItemPhoto card={card} eager={eager} uniform={uniform} onZoom={onZoom} className="rounded-[18px] transition-transform duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover:scale-[1.03]" />
        </Link>
        <StatusMark card={card} className="absolute left-3 top-3" />
        <CardSeal card={card} />
        {!mine && <HeartButton card={card} source={source} className="absolute right-2.5 top-2.5" />}
        <span className={clsx("transition-opacity md:group-hover:opacity-0", !mine && "md:[@media(hover:none)]:opacity-0")}>
          <CardMarks card={card} discount={discount} sealsBelow />
        </span>
        {!mine && (
          // Shown on hover or focus; on tablets (no hover) always, as there is no other way to reach it.
          <div className="absolute inset-x-2.5 bottom-2.5 hidden translate-y-1 opacity-0 transition-[opacity,transform] group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:translate-y-0 group-hover:opacity-100 md:flex [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100">
            <BuyButton card={card} className="flex-1 shadow-md" />
          </div>
        )}
      </div>
      {/* Frosted so the text stays readable over the footer's sakura (and anything else behind the page). */}
      <div className="card-info -mx-1 mt-1.5 rounded-xl px-1.5 pb-1 pt-0.5">
        <Link href={itemHref(card)} className="block">
          <div className={clsx("px-0.5", hasSeal(card) && "pr-10")}>
            <p className="tabular text-[15px] font-bold">
              {negotiable ? <span className="text-sm font-medium text-ink-2">{price}</span> : <span className={reference ? "text-shu" : undefined}>{price}</span>}
              {reference && <s className="ml-1.5 text-sm font-normal text-muted">{referenceShown}</s>}
              {size && <span className="ml-2 text-sm font-normal text-ink-2">{size}</span>}
            </p>
            <p className="truncate text-sm">{card.title}</p>
            {card.scheduledAt ? (
              <p className="truncate text-xs font-medium text-indigo">Опубликуется {scheduleLabel(card.scheduledAt)}</p>
            ) : (
              card.condition && <p className="truncate text-xs text-muted">{conditionLabel(card.condition, card.hasTags)}</p>
            )}
          </div>
        </Link>
        {/* One's own item: edit it, and its numbers under the button. */}
        {mine && <OwnerActions card={card} className="mt-2 px-0.5" />}
        {!mine && (
          <div className="flex items-center justify-between gap-2 px-0.5">
            {/* -my-1 py-1: a 24 px tap height (WCAG 2.5.8) for these two small links, without moving the row. */}
            {/* A brand signs its items with its name («MIRARWEAR»), not with its account's nickname. */}
            <Link href={`/u/${card.seller.username}`} className="-my-1 truncate py-1 text-xs text-muted hover:text-ink">
              {card.seller.brand || `@${card.seller.username}`}
            </Link>
            {/* "Похожие" as on Wildberries: the closest matches to this card. */}
            {live && (
              <Link href={`/item/${card.id}/similar`} className="-my-1 shrink-0 py-1 text-xs font-medium text-ink-2 hover:text-ink">
                Похожие
              </Link>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
