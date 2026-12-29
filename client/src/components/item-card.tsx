"use client";

import { CartButton } from "./cart-button";
import { ItemPhoto } from "./item-photo";
import clsx from "clsx";
import Link from "next/link";
import { reportZoom, useImpression } from "@/lib/engagement";
import { useFavorite } from "@/lib/hooks";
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

function BuyButton({ card, className }: { card: Card; className?: string }) {
  const { me } = useSession();
  if (me?.id === card.seller.id || !["PUBLISHED", "RESERVED"].includes(card.status)) return null;
  if (card.auction) {
    return (
      <Link href={itemHref(card)} className={clsx("btn-wa btn-wa-ink rounded-xl px-3 py-2 text-center text-sm font-semibold", className)}>
        Сделать ставку
      </Link>
    );
  }
  const style = clsx("btn-wa btn-wa-ink rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-60", className);
  if (card.status === "RESERVED") return <button disabled className={style}>В резерве</button>;
  if (card.priceNegotiable || (card.multiSize && !card.stockSizes?.length)) {
    return <Link className={style} href={itemHref(card)}>{card.priceNegotiable ? "Узнать цену" : "Выбрать размер"}</Link>;
  }
  return <CartButton items={[card]} className={style} />;
}

/** Round «Нравится» on the photo; the heart lands like a stamp and fills with cinnabar. */
function HeartButton({ card, source, className, showCount = true }: { showCount?: boolean; card: Card; source: "feed" | "search" | "wardrobe"; className?: string }) {
  const { isFavorite, toggle, count } = useFavorite(card, source);
  return (
    <button
      aria-label={isFavorite ? "Убрать из избранного" : "В избранное"}
      aria-pressed={isFavorite}
      onClick={(e) => {
        e.preventDefault();
        toggle();
      }}
      className={clsx("on-photo flex h-10 min-w-10 shrink-0 items-center justify-center gap-1 px-2 rounded-full transition duration-200 hover:brightness-95", isFavorite ? "text-heart" : "text-ink", className)}
    >
      <IconHeart key={String(isFavorite)} className={clsx("size-5", isFavorite && "stamp")} filled={isFavorite} />
      {showCount && <span className="tabular text-xs font-semibold">{count}</span>}
    </button>
  );
}

/** Seal on the photo for sold/reserved items; other non-live statuses keep the word badge. */
function StatusMark({ card, className }: { card: Card; className?: string }) {
  // The visual stamp lives inside ItemPhoto, which is aria-hidden in the detailed layout.
  if (card.status === "HIDDEN") return <span className="sr-only">Скрыто</span>;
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
 * faint tape. They step aside while the desktop hover panel / «В корзину» covers the photo.
 */
function CardSeal({ card, stuck }: { card: Card; stuck?: boolean }) {
  const list = seals(card);
  return list.length ? (
    <span className={clsx("pointer-events-none z-10 flex flex-row-reverse items-start gap-1 transition-opacity md:group-focus-within:opacity-0 md:group-hover:opacity-0", stuck ? "mr-0.5 mt-1" : "absolute -bottom-3 -right-2 items-end")}>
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
    // Detailed cards reserve the top right for the heart. Feed cards stack marks above seals.
    <span className={clsx("pointer-events-none flex items-center gap-1", sealsBelow && ["absolute bottom-2.5", hasSeal(card) ? "left-2.5" : "right-2.5"])}>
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
export function ItemCard({ card, source = "search", eager, uniform, photoControls, hideOwnerActions }: { hideOwnerActions?: boolean; photoControls?: React.ReactNode; card: Card; source?: "feed" | "search" | "wardrobe"; eager?: boolean; uniform?: number }) {
  const inCart = card.cartSizes !== undefined;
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
  const size = photoControls || (card.cartSizes && card.stockSizes?.length) ? null : shownSize(card.size);
  const { me } = useSession();
  // One's own items (drafts included) can't be liked, and only live items have «Похожие».
  const mine = me?.id === card.seller.id;
  const live = card.status === "PUBLISHED" || card.status === "RESERVED" || card.status === "SOLD";
  // Feed cards a signed-in person scrolls past shape their «Для вас» (lib/engagement.ts).
  const shownRef = useImpression(source === "feed" && me && !mine ? card.id : null);
  // So does pinching its photo open: a closer look than scrolling past.
  const onZoom = me && !mine ? () => reportZoom(card.id) : undefined;

  const unavailable = !mine && (card.status === "HIDDEN" || card.status === "BLOCKED" || card.status === "DELETED");

  if (minimal) {
    return (
      <article ref={shownRef} data-unavailable-item={unavailable ? card.id : undefined} className="reveal group relative">
        <Link href={itemHref(card)} className="relative block overflow-hidden rounded-[18px]">
          <ItemPhoto card={card} eager={eager} uniform={uniform} onZoom={onZoom} className="rounded-[18px] transition duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover:brightness-95" />
          {!negotiable && <PriceTag price={price} previous={referenceShown} className={clsx("absolute bottom-2.5 left-0", !inCart && "transition-opacity md:group-hover:opacity-0 md:[@media(hover:none)]:opacity-0")} />}
          {!inCart && <span className="pointer-events-none absolute right-2.5 top-2.5 flex flex-col items-end gap-1 transition-opacity md:group-hover:opacity-0 md:[@media(hover:none)]:opacity-0">
            <CardMarks card={card} discount={discount} />
            <CardSeal card={card} stuck />
          </span>}
          <StatusMark card={card} className={inCart ? "absolute left-3 top-14" : "absolute left-3 top-3"} />
        </Link>
        {photoControls}
        {/* Desktop hover / keyboard focus panel; on tablets (no hover) it is always shown, else Buy and ♡ are out of reach. */}
        <div style={inCart ? { bottom: "3.25rem" } : undefined} className="bg-[#fffaf2]/85 text-black shadow-lg backdrop-blur-md pointer-events-none absolute inset-x-2 bottom-2 hidden translate-y-1 rounded-[20px] p-3 opacity-0 transition-[opacity,transform] duration-200 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 md:block [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <Link href={itemHref(card)} tabIndex={-1} className="min-w-0 flex-1 basis-20 truncate text-sm font-medium hover:underline">
              {card.title}
            </Link>
            <span className={clsx("tabular whitespace-nowrap", negotiable ? "text-sm" : "text-lg font-bold")}>{price}</span>
          </div>
          <p className="truncate text-xs text-black/75">
            {reference && <s className="mr-2">{referenceShown}</s>}
            {[size, card.condition && conditionLabel(card.condition, card.hasTags)].filter(Boolean).join(" · ")}
          </p>
          {inCart || (mine && hideOwnerActions) ? null : mine ? (
            <OwnerActions card={card} className="mt-2.5" />
          ) : (
            <div className="mt-2.5 flex items-center gap-2">
              <BuyButton card={card} className="flex-1" />
              <HeartButton card={card} showCount={false} source={source === "search" ? "feed" : source} className="!bg-surface !shadow-[inset_0_0_0_1px_var(--line-strong)]" />
            </div>
          )}
        </div>
        {negotiable && <p className="mt-1 text-xs text-muted md:hidden">{price}</p>}
      </article>
    );
  }

  return (
    <article ref={shownRef} data-unavailable-item={unavailable ? card.id : undefined} className="reveal group relative">
      <div className="relative">
        <Link href={itemHref(card)} className="block overflow-hidden rounded-[18px]" tabIndex={-1} aria-hidden>
          <ItemPhoto card={card} eager={eager} uniform={uniform} onZoom={onZoom} className="rounded-[18px] transition duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover:brightness-95" />
        </Link>
        {photoControls}
        <StatusMark card={card} className={inCart ? "absolute left-3 top-14" : "absolute left-3 top-3"} />
        {!inCart && <>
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
        </>}
      </div>
      {/* Frosted so the text stays readable over the footer's sakura (and anything else behind the page). */}
      <div className="card-info -mx-1 mt-1.5 rounded-xl px-1.5 pb-1 pt-0.5">
        <Link href={itemHref(card)} className="block">
          <div className={clsx("px-0.5", !inCart && hasSeal(card) && "pr-10")}>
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
        {mine && !hideOwnerActions && <OwnerActions card={card} className="mt-2 px-0.5" />}
        {!mine && !inCart && (
          <div className="flex items-center justify-between gap-2 px-0.5">
            {/* -my-1 py-1: a 24 px tap height (WCAG 2.5.8) for these two small links, without moving the row. */}
            {/* A brand signs its items with its name («MIRARWEAR»), not with its account's nickname. */}
            <Link href={`/u/${card.seller.username}`} className="-my-1 flex min-w-0 items-center gap-1 py-1 text-xs text-muted hover:text-ink">
              <span className="truncate">{card.seller.brand || card.seller.displayName || `@${card.seller.username}`}</span>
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
