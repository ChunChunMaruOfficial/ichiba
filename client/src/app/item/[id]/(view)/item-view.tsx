"use client";

import { ProductReviews } from "@/components/product-reviews";
import { SizeChart, SizeLabel } from "@/components/size-chart";
import { guestCart, useGuestCart } from "@/lib/guest-cart";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import useSWR from "swr";
import { fetchItem } from "@/lib/item-navigation";
import { carriers } from "@/components/shipping";
import { BuyButton, CartButton } from "@/components/buy-buttons";
import { Gallery } from "@/components/gallery";
import { LikersOfferButton } from "@/components/likers-offer";
import { MEASURE_LABEL } from "@/components/measure-guide";
import { CardRow, FollowButton, SectionHeader } from "@/components/sections";
import { PriceConvert } from "@/components/price-convert";
import { Nefuda } from "@/components/shop/nefuda";
import { useMeta, useSession } from "@/components/session";
import { usePrefsLive } from "@/lib/prefs";
import { useToast } from "@/components/toast";
import { AuctionPanel } from "@/components/auction";
import { AddToLook, LooksWithItem } from "@/components/looks";
import { VerifiedBrand } from "@/components/ui";
import { Avatar } from "@/components/avatar";
import { OfferSheet, OfferStatusPanel } from "@/components/offer";
import { ReportModal } from "@/components/report-modal";
import { BundleNote, SellerStats, FitProfilePrompt, ListingStatsCard, MadeToMeasureNote } from "@/components/trust";
import { Badge, Button, ButtonLink, DealBadge, EmptyState, ErrorState, Field, IconHeart, IconMessage, IconPin, IconShare, IconTruck, IconWallet, Modal, Skeleton, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { ApiError } from "@/lib/api";
import { reportZoom, useItemEngagement } from "@/lib/engagement";
import { useFavorite, useSentinel } from "@/lib/hooks";
import { conditionLabel, deliveryWays, listingPrice, plural, PRICE_ON_REQUEST, shownSize, timeAgo } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import { Restock } from "@/components/restock";
import { useListingActions } from "@/lib/listing-actions";
import { searchHref } from "@/lib/market";
import { Breadcrumbs, itemCrumbs } from "@/components/breadcrumbs";
import type { Card, ListingDetail, ListingResponse, Offer } from "@/lib/types";
import { itemHref } from "@/lib/item-path";
import { landingHref, type ItemLandings } from "@/lib/landing";
import { track } from "@/lib/analytics";

const measurementLabel = (k: string) => (MEASURE_LABEL[k as keyof typeof MEASURE_LABEL] ?? k).toLowerCase();

function ProductSkeleton() {
  return (
    <div className="page-standard grid grid-cols-1 gap-10 py-6 md:grid-cols-[minmax(0,58fr)_minmax(0,42fr)]">
      <Skeleton className="aspect-[4/5] rounded-3xl" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-10 w-1/3" />
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="mt-4 h-13 w-full rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Product page (client part). The server page passes the public listing so the HTML is complete for search
 * engines and the first paint; SWR then refetches with the viewer's session (♡, owner tools, fit hint).
 */
/** Literal class names (Tailwind only sees whole strings): how many columns the seller strip's last tile spans. */
const TILE_SPAN_PHONE: Record<number, string> = { 1: "col-span-1", 2: "col-span-2", 3: "col-span-3" };
const TILE_SPAN_WIDE: Record<number, string> = { 1: "md:col-span-1", 2: "md:col-span-2", 3: "md:col-span-3", 4: "md:col-span-4", 5: "md:col-span-5" };

export function ItemView({ id, initial, landings }: { id: string; initial?: ListingResponse | null; landings?: ItemLandings }) {
  // Цены в валюте посетителя: и главная бирка, и зачёркнутая старая, и «от цены в магазине» (lib/money.ts).
  // The anonymous server copy paints first. Use the viewer’s copy from the tap or fetch it on direct entry.
  const viewer = useSession().me?.id;
  const live = useSWR<ListingResponse>(`/listings/${encodeURIComponent(id)}`, () => fetchItem(id, viewer));
  const { error, mutate } = live;
  const data = live.data ?? initial ?? undefined;

  if (error) {
    if (error instanceof ApiError && error.status === 404) {
      return (
        <EmptyState title="Такой вещи нет" hint="Возможно, её удалили или ссылка неверная">
          <ButtonLink href="/">Смотреть новинки</ButtonLink>
        </EmptyState>
      );
    }
    return <ErrorState message="Не удалось загрузить вещь" onRetry={() => mutate()} />;
  }
  if (!data) return <ProductSkeleton />;

  if ("unavailable" in data) {
    return (
      <EmptyState
        title={data.unavailable === "hidden" ? "Вещь снята с продажи" : "Объявление недоступно"}
        hint={data.unavailable === "hidden" ? "Продавец скрыл её. Посмотрите другие вещи из гардероба" : undefined}
      >
        {data.unavailable === "hidden" && <ButtonLink href={`/u/${data.seller.username}`}>Гардероб @{data.seller.username}</ButtonLink>}
        <ButtonLink href="/" variant="secondary">
          На главную
        </ButtonLink>
      </EmptyState>
    );
  }

  // The server-rendered copy is anonymous; the viewer's own copy, when it arrives, updates the page in place.
  return <Product key={data.id} listing={data} refresh={() => mutate()} landings={landings} />;
}

function Product({ listing: l, refresh, landings }: { listing: ListingDetail; refresh: () => void; landings?: ItemLandings }) {
  // Start recommendations as the seller section approaches, after the product itself.
  const [nearSeller, setNearSeller] = useState(false);
  const sellerStart = useSentinel<HTMLElement>(() => setNearSeller(true), !nearSeller);
  const { data: related } = useSWR<{ similar: Card[]; fromSeller: Card[]; forYou: Card[] }>(
    nearSeller ? "/listings/" + l.id + "/related" : null,
  );
  const money = useMoney();
  const zone = l.market ?? (l.seller.brand ? "brands" : "resale");
  const router = useRouter();
  const meta = useMeta();
  const toast = useToast();
  const [lookOpen, setLookOpen] = useState(false);
  // «Не интересно»: the item leaves this person's feeds and search; the toast offers to undo.
  const [hiddenForMe, setHiddenForMe] = useState(false);
  const setHidden = async (on: boolean) => {
    setHiddenForMe(on);
    try {
      await api(`/listings/${l.id}/not-interested`, { method: on ? "POST" : "DELETE" });
      if (on) toast("Больше не покажем эту вещь в ленте", { action: { label: "Вернуть", onClick: () => void setHidden(false) } });
    } catch {
      setHiddenForMe(!on);
      toast("Не получилось, попробуйте ещё раз", { tone: "error" });
    }
  };
  const { requireAuth } = useSession();
  const [photo, setPhoto] = useState(0);
  // Opened by a card's photo flying in (photo-flight.tsx): the text fades in over the shell's skeletons.
  const [flightIn] = useState(() => typeof document !== "undefined" && document.documentElement.dataset.photoFlight === "open");
  const [showMeasurements, setShowMeasurements] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // The toggle shows whenever the five lines actually cut the text: line breaks or a narrow phone clamp a short one too.
  const [clamped, setClamped] = useState(false);
  const measureDescription = useCallback((p: HTMLParagraphElement | null) => {
    if (!p) return;
    // Measured only while clamped: expanded, the text never overflows, and dropping the toggle then lost its focus.
    const check = () => {
      if (p.classList.contains("line-clamp-5")) setClamped(p.scrollHeight > p.clientHeight + 1);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(p);
    return () => observer.disconnect();
  }, []);
  const [seller, setSeller] = useState(l.seller);
  const { isFavorite, toggle, count } = useFavorite(l, "product");
  const countBubble = useRef<HTMLSpanElement>(null);
  const actions = useListingActions(refresh);
  const { me, refresh: refreshMe } = useSession();
  function toggleFavorite() {
    toggle();
    const bubble = countBubble.current;
    if (!me || !bubble) return;
    bubble.getAnimations().forEach(animation => animation.cancel());
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bubble.animate([
      { opacity: 0, transform: still ? "none" : "translateX(12px) scale(.65)" },
      { opacity: 1, transform: still ? "none" : "translateX(-3px) scale(1.1)", offset: 0.14 },
      { opacity: 1, transform: "none", offset: 0.24 },
      { opacity: 1, transform: "none", offset: 0.78 },
      { opacity: 0, transform: still ? "none" : "translateY(-8px) scale(.95)" },
    ], { duration: 1350, easing: "linear" });
  }
  // Приватность продавца (uiPrefs): чипы и дата регистрации скрываются от посетителей, свои — видны все.
  // Hook unconditional: isOwnItem flips when the session arrives, and a hook appearing/disappearing between
  // renders crashes the whole page ("Rendered more/fewer hooks").
  const isOwnItem = me?.id === seller.id;
  const prefs = usePrefsLive();
  const hideStats = isOwnItem ? {} : prefs;
  // How long the page was looked at and how many photos: a long look and a quick exit both teach «Для вас».
  useItemEngagement(l.id, !!me && !l.isOwner, photo);
  const offerKey = me && !l.isOwner ? `/offers/listing/${l.id}` : null;
  const { data: offerData, mutate: mutateOffer } = useSWR<{ offer: Offer | null }>(offerKey);
  const offer = offerData?.offer && offerData.offer.status !== "CANCELLED" ? offerData.offer : null;
  const [offerOpen, setOfferOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [appealOpen, setAppealOpen] = useState(false);
  const [inCart, setInCart] = useState(l.inCart);
  const guestItems = useGuestCart();
  const shownInCart = me ? inCart : guestItems.some((i) => i.listingId === l.id);

  const color = meta?.colors.find((c) => c.value === l.color);
  const measurements = Object.entries(l.measurements ?? {}).filter(([, v]) => v);
  const defectPhoto = l.photos.findIndex((p) => p.isDefect);
  const reserved = l.status === "RESERVED";
  const sold = l.status === "SOLD";
  const activeRequest = l.myRequest && !["COMPLETED"].includes(l.myRequest.status);
  // Local copy so a bid updates the panel instantly.
  const [auction, setAuction] = useState(l.auction);
  // A fresh copy of the listing (the viewer's own after the anonymous server one, or after a refresh) resets the
  // state taken from it, in place: remounting the page would replay its entrance and reload the gallery.
  const [shown, setShown] = useState(l);
  if (shown !== l) {
    setShown(l);
    setSeller(l.seller);
    setInCart(l.inCart);
    setAuction(l.auction);
  }
  const auctionRunning = l.saleType === "AUCTION" && auction?.status === "ACTIVE";
  const showAuction = !!auction && (auctionRunning || auction.status === "SOLD" || (auction.status === "NO_SALE" && auction.bidsCount > 0));
  const canBuy = !l.isOwner && l.status === "PUBLISHED" && !activeRequest && !auctionRunning;
  // «Цена договорная» (buyers see «Цена по запросу»): no «Купить» — the buyer asks the price or names their own.
  const negotiable = !!l.priceNegotiable;

  // «Несколько размеров»: the buyer picks a size first; buying, the cart and offers carry it.
  const stock = l.stockSizes ?? [];
  const multiSize = stock.length > 1;
  const [pickedSize, setPickedSize] = useState<string | null>(null);
  const [sizeNudge, setSizeNudge] = useState(false);
  const needSize = () => {
    if (!multiSize || pickedSize) return false;
    setSizeNudge(true);
    toast("Выберите размер");
    return true;
  };
  const buy = () => !needSize() && requireAuth(() => router.push(`/buy/${l.id}${pickedSize ? `?size=${encodeURIComponent(pickedSize)}` : ""}`));
  // «Сшить по моим меркам»: no size to pick — the brand sews to the measurements in the buyer's profile, so a reserved
  // ready piece doesn't stop it.
  const canSew = !!l.madeToMeasure && !l.isOwner && (l.status === "PUBLISHED" || l.status === "RESERVED") && !activeRequest && !auctionRunning && !negotiable;
  const sew = () => requireAuth(() => router.push(`/buy/${l.id}?sewn=1`));
  const openOffer = () => !needSize() && requireAuth(() => setOfferOpen(true));
  // «Узнать цену»: the question the buyer would type anyway, with the size they picked or a question about sizes.
  const priceQuestion = `Здравствуйте! Подскажите, пожалуйста, цену на «${l.title}»${pickedSize ? `, размер ${pickedSize}` : ""}.${!pickedSize && !shownSize(l.size) ? " И какие размеры есть в наличии?" : ""}`;
  // `draft`: a question put in the chat's field (the composer's saved draft), never sent for the buyer.
  const ask = (draft?: string) =>
    requireAuth(
      async () => {
        try {
          const t = await api<{ id: string }>("/threads", { body: { listingId: l.id } });
          track("ask_seller", draft ? { kind: "price" } : undefined);
          if (draft) {
            try {
              const key = `ichiba:chat-draft:${t.id}`;
              // A draft the buyer already started in this chat stays theirs.
              if (!localStorage.getItem(key)) localStorage.setItem(key, draft);
            } catch {
              /* storage blocked: the chat opens with an empty field */
            }
          }
          router.push(`/messages/${t.id}`);
        } catch (e) {
          toast(e instanceof ApiError ? e.message : "Не удалось открыть чат", { tone: "error" });
        }
      },
    );
  const toggleCart = () => {
    if (!me) {
      // Guests keep the cart in the browser; it moves into the account when they sign in.
      if (shownInCart) return guestCart.remove(l.id);
      if (needSize()) return;
      guestCart.add(l.id, pickedSize);
      toast("В корзине", { action: { label: "Перейти", onClick: () => router.push("/cart") } });
      return;
    }
    return toggleSignedIn();
  };
  const toggleSignedIn = () =>
    !(!inCart && needSize()) &&
    requireAuth(
      async () => {
        const next = !inCart;
        setInCart(next);
        try {
          await api(`/cart/${l.id}`, next ? { body: { size: pickedSize ?? undefined } } : { method: "DELETE" });
          void refreshMe();
          if (next) toast("В корзине", { action: { label: "Перейти", onClick: () => router.push("/cart") } });
        } catch (e) {
          setInCart(!next);
          toast(e instanceof ApiError ? e.message : "Не удалось", { tone: "error" });
        }
      },
    );
  const offerOpenNegotiation = offer && (offer.status === "PENDING" || offer.status === "ACCEPTED");
  const canOffer = canBuy && (l.acceptsOffers || negotiable) && !offerOpenNegotiation;
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) await navigator.share({ title: l.title, url }).catch(() => {});
    else {
      await navigator.clipboard.writeText(url);
      toast("Ссылка скопирована");
    }
  };

  const discount = l.originalPrice && l.price && l.originalPrice > l.price ? Math.round((1 - l.price / l.originalPrice) * 100) : 0;
  const params: Array<[string, React.ReactNode]> = [
    ["Размер", l.size ? (
      <div>
        {multiSize ? (
          // One listing, several sizes in stock: the buyer picks one here.
          <span role={l.isOwner ? undefined : "radiogroup"} aria-label="Размер" className={clsx("inline-flex flex-wrap gap-1.5 rounded-lg align-middle transition-shadow", sizeNudge && !pickedSize && "shadow-[0_0_0_2px_var(--danger)]")}>
            {stock.map((s) =>
              l.isOwner || sold ? (
                <b key={s} className="rounded-lg border border-line-strong px-2.5 py-0.5 font-medium"><SizeLabel system={l.sizeSystem} value={s} /></b>
              ) : (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={pickedSize === s}
                  onClick={() => (setPickedSize(pickedSize === s ? null : s), setSizeNudge(false))}
                  className={clsx("ink-choice rounded-lg border px-2.5 py-0.5 transition-colors", pickedSize === s ? "border-ink text-accent-ink" : "border-line-strong hover:border-ink")}
                >
                  <SizeLabel system={l.sizeSystem} value={s} />
                </button>
              ),
            )}
          </span>
        ) : l.sizes ? (
          // Same item in several sizes: each size is its own listing.
          <span className="inline-flex flex-wrap gap-1.5 align-middle">
            {l.sizes.map((s) =>
              s.current ? (
                <b key={s.id} className="rounded-lg bg-ink px-2.5 py-0.5 text-accent-ink"><SizeLabel system={l.sizeSystem} value={s.size} /></b>
              ) : (
                <Link key={s.id} href={`/item/${s.id}`} className={clsx("rounded-lg border px-2.5 py-0.5", s.available ? "border-line-strong hover:border-ink" : "border-line text-muted line-through")}>
                  <SizeLabel system={l.sizeSystem} value={s.size} />
                </Link>
              ),
            )}
          </span>
        ) : shownSize(l.size) ? (
          <b className="inline-block rounded-xl border border-line-strong px-3 align-middle"><SizeLabel system={l.sizeSystem} value={l.size} /></b>
        ) : (
          // An import that found no size wrote «Уточняйте»: say who to ask instead.
          <span className="text-ink-2">уточните у продавца</span>
        )}
        {/* «48» alone could be read as a shoe size: Russian clothing sizes say so. */}
        {l.sizeSystem === "RU" && <span className="ml-1.5 text-sm text-muted">RU</span>}
        {measurements.length > 0 && (
          <button className="ml-2 text-sm text-ink-2 underline underline-offset-4" onClick={() => setShowMeasurements((v) => !v)} aria-expanded={showMeasurements}>
            Замеры
          </button>
        )}
      </div>
    ) : null],
    // The Russian spelling beside a Latin brand («Carhartt (Кархарт)»): people search both ways.
    ["Бренд", l.brand && (
      <>
        {/* The brand's own page when it has one (indexed, both markets), else a search in this item's market. */}
        <Link href={landings?.brand ? landingHref(landings.brand.path) : searchHref(`brand=${encodeURIComponent(l.brand)}`, zone)} className="hover:underline">{l.brand}</Link>
        {l.seo?.brandRu && <span className="text-muted"> ({l.seo.brandRu})</span>}
      </>
    )],
    ["Для кого", meta?.genders.find((g) => g.value === l.gender)?.label],
    ["Состояние", l.condition && conditionLabel(l.condition, l.hasTags)],
    ["Цвет", color?.label],
    ["Материал", l.material],
    ["Сезон", l.season],
    ["Категория", (l.subcategoryLabel ?? l.categoryLabel) && (
      <>
        {/* Клик ведёт в каталог этой категории: лендинг, когда он есть (индексируемый), иначе поиск по фильтру. */}
        {landings?.subcategory || landings?.category ? (
          <Link href={landingHref((landings.subcategory ?? landings.category!).path)} className="hover:underline">
            {l.subcategoryLabel ?? l.categoryLabel}
          </Link>
        ) : l.category ? (
          <Link href={searchHref(`category=${l.category}${l.subcategory ? `&subcategory=${l.subcategory}` : ""}`, zone)} className="hover:underline">
            {l.subcategoryLabel ?? l.categoryLabel}
          </Link>
        ) : (
          (l.subcategoryLabel ?? l.categoryLabel)
        )}
      </>
    )],
    ["Артикул", l.article && (
      <button type="button" className="select-all tabular underline decoration-dotted underline-offset-4 hover:text-accent" title="Скопировать артикул" onClick={async () => {
        try {
          await navigator.clipboard.writeText(String(l.article));
          toast("Артикул скопирован");
        } catch {
          toast("Скопируйте артикул вручную", { tone: "error" });
        }
      }}>{l.article}</button>
    )],
  ];

  const ownerPanel = l.isOwner && (
    <div className="flex flex-col gap-3">
      {showAuction && auction && <AuctionPanel auction={auction} listingId={l.id} title={l.title} isOwner onChange={(a) => (setAuction(a), a.status === "CANCELLED" && refresh())} />}
      {l.status === "DRAFT" ? (
        <ButtonLink href={`/sell?draft=${l.id}`} size="lg" block>
          Продолжить публикацию
        </ButtonLink>
      ) : (
        <ButtonLink href={`/item/${l.id}/edit`} size="lg" block>
          Редактировать
        </ButtonLink>
      )}
      {/* Two different exits, each with what it is for written under it: a pause (the ♡ wait, the return is announced
          and lifted) or a sale shown off (the item stays as proof and counts in the profile). */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        {l.status === "PUBLISHED" && (
          <Button variant="secondary" onClick={() => actions.hide(l.id)}>
            Снять с продажи
          </Button>
        )}
        {l.status === "HIDDEN" && (
          <Button variant="secondary" onClick={() => actions.unhide(l.id)}>
            Вернуть в продажу
          </Button>
        )}
        {(l.status === "PUBLISHED" || l.status === "HIDDEN") && (
          <Button variant="secondary" onClick={() => actions.markSold(l.id)}>
            Пометить проданным
          </Button>
        )}
      </div>
      {reserved && <p className="text-sm text-muted">Идёт сделка — завершите или отмените её в «Мои продажи».</p>}
      {(!!l.owner?.pendingRequests || !!l.owner?.pendingOffers) && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-accent-soft px-4 py-3 text-sm">
          {!!l.owner?.pendingRequests && (
            <Link href="/sales" className="font-medium text-accent hover:underline">
              Новые запросы: {l.owner.pendingRequests}
            </Link>
          )}
          {!!l.owner?.pendingOffers && (
            <Link href="/sales" className="font-medium text-accent hover:underline">
              Предложения цены: {l.owner.pendingOffers}
            </Link>
          )}
        </p>
      )}
      {l.status === "PUBLISHED" && l.saleType === "FIXED" && l.price != null && <LikersOfferButton listingId={l.id} price={l.price} />}
      {l.status !== "DRAFT" && <ListingStatsCard listingId={l.id} onBumped={refresh} />}
      {l.status === "BLOCKED" && (
        <div className="rounded-xl bg-danger-soft p-3 text-sm text-danger">
          <p>Заблокировано модератором{l.blockedReason ? `: ${l.blockedReason}` : ""}</p>
          {l.owner?.appealOpen ? (
            <p className="mt-2 font-medium">Обжалование на рассмотрении</p>
          ) : (
            <button className="mt-2 font-semibold underline underline-offset-4" onClick={() => setAppealOpen(true)}>
              Обжаловать
            </button>
          )}
        </div>
      )}
    </div>
  );

  const purchaseInfo = (
    <ul className="grid grid-cols-2 gap-2 text-xs sm:text-sm font-semibold text-ink">
      {!l.isOwner && !sold && (
        <li className="flex items-center gap-2">
          <InfoSeal><IconWallet className="size-[18px]" /></InfoSeal>
          {l.seller.eripAvailable ? "ЕРИП или при получении" : "Оплата при получении"}
        </li>
      )}
      {deliveryWays(l.deliveryOptions).filter(w => w !== "DELIVERY" || l.shipping?.carriers.length !== 0).map((w) => (
        <li key={w} className="last:odd:col-span-2 flex items-center gap-2">
          <InfoSeal>{w === "DELIVERY" ? <IconTruck className="size-[18px]" /> : <IconPin className="size-[18px]" />}</InfoSeal>
          {w === "DELIVERY" ? "Доставка по Беларуси" : l.city ? `Передача лично · ${l.city}` : "Передача лично"}
        </li>
      ))}
    </ul>
  );

  const buyerPanel = !l.isOwner && (
    <div className="flex flex-col gap-3">
      {reserved && <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">Зарезервировано — продавец принял запрос другого покупателя. Сохраните: если сделка сорвётся, мы сообщим.</p>}
      {activeRequest && l.myRequest && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-accent-soft px-4 py-3 text-sm">
          <span className="flex items-center gap-2">
            Ваш запрос <DealBadge status={l.myRequest.status} role="buyer" />
          </span>
          <Link href={`/deals/${l.myRequest.id}`} className="font-semibold text-accent hover:underline">
            Открыть переписку
          </Link>
        </div>
      )}
      {l.myRequest?.status === "COMPLETED" && (
        <Link href={`/deals/${l.myRequest.id}`} className="rounded-xl bg-accent-soft px-4 py-3 text-sm font-medium text-accent">
          Вы купили эту вещь · Открыть переписку
        </Link>
      )}
      {showAuction && auction && <AuctionPanel auction={auction} listingId={l.id} title={l.title} isOwner={false} onChange={setAuction} />}
      {seller.brand && l.saleType==="FIXED" && (sold || canBuy) && <Restock id={l.id} sold={sold} />}
      {auctionRunning ? null : sold ? (
        <div className="grid grid-cols-2 gap-3">
          <ButtonLink href={`/item/${l.id}/similar`} variant="secondary">
            Смотреть похожие
          </ButtonLink>
          <ButtonLink href={`/u/${l.seller.username}`} variant="secondary">
            Гардероб продавца
          </ButtonLink>
        </div>
      ) : (
        <>
          {offer && (
            <OfferStatusPanel
              offer={offer}
              listingId={l.id}
              onChange={(o) => (void mutateOffer(o ? { offer: o } : { offer: null }, { revalidate: true }), refresh())}
              onNewOffer={openOffer}
            />
          )}
          {negotiable ? (
            // An open price: first ask it (the chat opens with the question in the field), or name one's own.
            <>
              <Button size="lg" block onClick={() => ask(priceQuestion)}>
                <IconMessage className="size-5" /> Узнать цену
              </Button>
              <Button size="lg" variant="secondary" block onClick={openOffer} disabled={!canOffer}>
                Предложить свою цену
              </Button>
            </>
          ) : (
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            <BuyButton onClick={buy} disabled={!canBuy} />
            {(canBuy || shownInCart) && <CartButton inCart={shownInCart} onClick={toggleCart} />}
          </div>
          )}
          {!sold && !auctionRunning && <div className="mt-1">{purchaseInfo}</div>}
          {seller.brand && !sold && !auctionRunning && l.shipping?.carriers.length !== 0 && l.deliveryOptions.includes("DELIVERY") && (
            <div className="space-y-1 text-sm leading-snug text-ink-2 empty:hidden">
              {(l.shipping?.payer === "SELLER" || seller.freeShippingFrom != null) && (
                <p className="font-medium text-indigo">{seller.freeShippingFrom == null || l.shipping?.payer === "SELLER" || (l.price ?? 0) >= seller.freeShippingFrom
                  ? "Бесплатная доставка" : "Бесплатная доставка от " + money.format(seller.freeShippingFrom)}</p>
              )}
              {!!l.shipping?.carriers.length && <p>{l.shipping.carriers.map(code => carriers[code]).join(" · ")}</p>}
              {seller.deliveryNote && <p className="break-words">{seller.deliveryNote}</p>}
            </div>
          )}
          {canSew && (
            <Button size="lg" variant="secondary" block onClick={sew}>
              Сшить по моим меркам
            </Button>
          )}
          {/* Brands sell at their price: no haggling under «Купить» (a priceless item is still bought by an offer). */}
          {canOffer && !negotiable && !l.seller.brand && (
            <Button size="lg" variant="secondary" block onClick={openOffer}>
              Предложить цену
            </Button>
          )}
        </>
      )}
      {/* «Узнать цену» above already opens the same chat. */}
      {!(negotiable && !sold && !auctionRunning) && (
        <Button variant="secondary" onClick={() => ask()}>
          <IconMessage className="size-5" /> Задать вопрос
        </Button>
      )}
      {l.madeToMeasure && !sold && !auctionRunning && <MadeToMeasureNote days={l.madeToMeasure.days} />}
      {!sold && !auctionRunning && <BundleNote tiers={seller.bundleDiscounts ?? []} username={seller.username} />}
    </div>
  );

  return (
    <div className={clsx("page-standard pb-8 pt-4 md:pb-16", flightIn && "flight-in")}>
      {/* The way here (the category pages search engines index, or a search in the item's market), the item last. */}
      <Breadcrumbs className="mb-4" items={itemCrumbs(l, landings, zone)} />

      <div className="flight-keep grid grid-cols-1 gap-8 md:grid-cols-[minmax(0,58fr)_minmax(0,42fr)] md:gap-12">
        <Gallery
          photos={l.photos}
          video={l.video}
          title={l.title}
          index={photo}
          onIndex={setPhoto}
          onZoom={me && !l.isOwner ? () => reportZoom(l.id) : undefined}
          overlay={
            <>
              {(sold || l.status === "HIDDEN" || l.status === "DRAFT" || reserved) && (
                <span className="absolute left-3 top-3">
                  <Badge tone={sold ? "dark" : reserved ? "warn" : "outline"}>{sold ? seller.brand ? "Нет в наличии" : "Продано" : reserved ? "Зарезервировано" : l.status === "HIDDEN" ? "Скрыто" : "Черновик"}</Badge>
                </span>
              )}
            </>
          }
        />

        <div className="md:sticky md:top-24 md:self-start">
          {/* Share, ♡ and report (or delete, for the owner) hang in the corner without stretching the title row, so the price follows the title closely. */}
          <div className="relative pr-12">
            <h1 className="text-2xl font-semibold leading-tight tracking-tight">
            {auctionRunning && <Badge tone="warn" className="mb-2 block w-fit">Аукцион</Badge>}
            {l.title}
          </h1>
            <div className="absolute -right-2 -top-1.5 flex flex-col">
              <button aria-label="Поделиться" title="Поделиться" onClick={share} className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-ink/5">
                <IconShare />
              </button>
              {!l.isOwner && (
                <button aria-label={isFavorite ? "Убрать из избранного" : "В избранное"} title={isFavorite ? "Убрать из избранного" : "В избранное"} aria-pressed={isFavorite} onClick={toggleFavorite} className="relative grid size-10 place-items-center rounded-full text-ink-2 hover:bg-ink/5">
                  <IconHeart className={clsx("size-5", isFavorite && "text-heart")} filled={isFavorite} />
                  <span
                    ref={countBubble}
                    aria-hidden="true"
                    className="pointer-events-none absolute right-full z-10 mr-1 min-w-7 origin-right rounded-full bg-surface px-2 py-1 text-center text-sm font-semibold tabular text-heart opacity-0 shadow-md"
                  >
                    {count}
                  </span>
                </button>
              )}
              <button aria-label="Добавить в образ" title="Добавить в образ" onClick={() => requireAuth(() => setLookOpen(true))} className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-ink/5">
                <IconLook className="size-5" />
              </button>
              {/* The owner deletes from here; not while a deal is open (the deal is settled in «Мои продажи»). */}
              {l.isOwner && l.status !== "RESERVED" && (
                <button aria-label="Удалить вещь" title="Удалить" onClick={async () => (await actions.remove(l.id)) && router.push("/wardrobe")} className="grid size-10 place-items-center rounded-full text-danger hover:bg-danger-soft">
                  <IconTrash className="size-5" />
                </button>
              )}
              {!l.isOwner && (
                <button aria-label="Пожаловаться" title="Пожаловаться" onClick={() => requireAuth(() => setReportOpen(true))} className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-ink/5">
                  <IconFlag className="size-5" />
                </button>
              )}
              {!l.isOwner && (
                <button
                  aria-label={hiddenForMe ? "Снова показывать" : "Не интересно"}
                  title={hiddenForMe ? "Снова показывать в ленте" : "Не интересно — не показывать в ленте"}
                  aria-pressed={hiddenForMe}
                  onClick={() => requireAuth(() => void setHidden(!hiddenForMe))}
                  className={clsx("grid size-10 place-items-center rounded-full hover:bg-ink/5", hiddenForMe ? "text-ink" : "text-ink-2")}
                >
                  <IconEyeOff className="size-5" />
                </button>
              )}
            </div>
          </div>
          {/* The price on a paper tag tied with a cinnabar thread (値札); a price left open is a quiet line, no tag. */}
          {negotiable && !sold ? (
            <p className={clsx("mt-4 text-lg font-medium text-ink-2", auctionRunning && "hidden")}>{PRICE_ON_REQUEST}</p>
          ) : (
          <p className={clsx("mt-4 flex items-center gap-3 pl-5", auctionRunning && "hidden")}>
            <PriceConvert byn={sold ? null : l.price}>
              <Nefuda className={clsx("tabular text-[28px] font-bold leading-tight", sold && "opacity-60")}>
                <span className={clsx(l.previousPrice && l.price && l.previousPrice > l.price && "text-shu")}>{l.priceNegotiable ? listingPrice(l) : money.format(l.price)}</span>
              </Nefuda>
            </PriceConvert>
            {/* Старая цена — тоже с валютой. */}
            {l.previousPrice && l.price && l.previousPrice > l.price && <s className="text-lg text-muted">{money.format(l.previousPrice)}</s>}
          </p>
          )}
          {discount > 0 && !auctionRunning && (
            <p className="mt-1 text-sm text-ink-2">
              <span className="mr-1.5 rounded-md bg-ok-soft px-1.5 py-0.5 font-semibold text-ok">−{discount}%</span>
              от цены в магазине · {money.format(l.originalPrice)}
            </p>
          )}

          <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2 text-[15px]">
            {params
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className={clsx("text-muted", k === "Размер" && "self-center")}>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            <dt className="text-muted">Дефекты</dt>
            <dd className="flex items-start gap-2">
              <span className={clsx("mt-[0.45em] size-2 shrink-0 rounded-full", l.defectsPresent ? "bg-amber" : "bg-ok")} aria-hidden />
              {l.defectsPresent ? (
                <span>
                  {l.defectsDescription || "Есть"}
                  {defectPhoto >= 0 && (
                    <button className="ml-2 text-ink-2 underline underline-offset-4" onClick={() => setPhoto(defectPhoto)}>
                      Смотреть на фото
                    </button>
                  )}
                </span>
              ) : (
                "Нет"
              )}
            </dd>
          </dl>
          {l.size && (
            <div className="text-[15px] [&>button]:mt-3">
              <SizeChart system={l.sizeSystem} popup />
            </div>
          )}
          {showMeasurements && (
            <p className="mt-2 rounded-xl bg-surface px-4 py-3 text-sm text-ink-2">
              {measurements.map(([k, v]) => `${measurementLabel(k)} ${v} см`).join(" · ")}
              <span className="block text-xs text-muted">Замеры в разложенном виде</span>
            </p>
          )}
          {/* The description reads as part of the item's details: right under the list of characteristics. */}
          {l.description && (
            <div className="mt-5">
              <p ref={measureDescription} className={clsx("whitespace-pre-line text-[15px] leading-relaxed", !expanded && "line-clamp-5")}>{l.description}</p>
              {(l.description.length > 280 || clamped || expanded) && (
                <button className="mt-1 text-sm font-medium text-ink-2 underline underline-offset-4" onClick={() => setExpanded((v) => !v)}>
                  {expanded ? "Свернуть" : "Показать полностью"}
                </button>
              )}
            </div>
          )}
          {!l.isOwner && !sold && !l.fit && <FitProfilePrompt hasProfile={l.fitProfile} signedIn={!!me} hasSize={!!l.size} />}


          <div className="mt-6">{l.isOwner ? ownerPanel : buyerPanel}</div>

          {(l.isOwner || sold || auctionRunning) && <div className="mt-4">{purchaseInfo}</div>}

          <LooksWithItem listingId={l.id} />

          <p className="mt-6 text-xs text-muted">
            {/* «2 часа назад» is computed from the clock, which differs between the server render and hydration. */}
            <span suppressHydrationWarning>{l.publishedAt ? `Опубликовано ${timeAgo(l.publishedAt)}` : "Не опубликовано"}</span>
            {/* Small counts say nothing good about the item, so they wait until they are worth a word. */}
            {l.viewsCount >= 10 && <> · {l.viewsCount} {plural(l.viewsCount, "просмотр", "просмотра", "просмотров")}</>}
            {l.isOwner && <> · {l.favoritesCount} {plural(l.favoritesCount, "сохранение", "сохранения", "сохранений")}</>}
          </p>
        </div>
      </div>

      {/* The seller as a little profile card: photo, counts and their wardrobe in one piece, like opening their profile. */}
      <section ref={sellerStart} className="mt-16 overflow-hidden rounded-[28px] bg-surface shadow-[var(--shadow-paper)] ring-1 ring-line md:mt-24">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 p-5 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-6 md:p-7">
          <Link href={`/u/${seller.username}`} aria-label={seller.brand ? `Профиль бренда ${seller.brand}` : `Профиль @${seller.username}`} className="shrink-0 transition hover:brightness-95">
            <Avatar username={seller.username} avatar={seller.avatar} className="size-20 sm:size-24 md:size-36" />
          </Link>
          <div className="contents md:block">
            <div className="min-w-0">
            {/* A brand by its name, the nickname small beside the city; zero counts are left out (see the wardrobe cover). */}
            <Link href={`/u/${seller.username}`} className="flex items-center gap-2 text-xl font-bold hover:underline md:text-2xl">
              <span className="truncate">{seller.brand || seller.displayName || seller.username}</span>
              {seller.brand && <VerifiedBrand />}
            </Link>
            <p className="text-sm text-muted [overflow-wrap:anywhere]">
              {[
                (seller.brand || seller.displayName) && `@${seller.username}`,
                seller.city,
                ...(hideStats.hideRegistrationDate ? [] : [`на ichiba с ${new Date(seller.createdAt).getFullYear()}`]),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            </div>
            <SellerStats
              active={hideStats.hideListingsCount ? 0 : seller.activeCount}
              sold={hideStats.hideSoldCount ? 0 : seller.soldCount}
              followers={hideStats.hideFollowers ? 0 : seller.followers}
              rating={seller.rating}
              username={seller.username}
              className="col-span-2 md:mt-3"
            />
          </div>
          {!l.isOwner && (
            <div className="hidden shrink-0 md:block">
              <FollowButton seller={seller} onChange={(v) => setSeller((s) => ({ ...s, isFollowing: v, followers: s.followers + (v ? 1 : -1) }))} />
            </div>
          )}
        </div>
        {seller.bio && <p className="-mt-1 px-5 pb-4 text-[15px] leading-relaxed text-ink-2 md:px-7">{seller.bio}</p>}
        {related && related.fromSeller.length > 0 && (
          // Their wardrobe right inside the card, as a photo grid; the last tile leads to the rest.
          <ul className="grid grid-cols-3 gap-0.5 md:grid-cols-6">
            {related.fromSeller.slice(0, 5).map((c) => (
              <li key={c.id}>
                <Link href={itemHref(c)} className="group relative block aspect-[4/5] overflow-hidden bg-skeleton">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {c.cover && <img src={c.cover.urls.m} alt={c.title} loading="lazy" className="size-full object-cover transition duration-500 group-hover:brightness-95" />}
                  {/* Only a real price gets a tag on these small photos; an open one is asked on the item's page. */}
                  {!c.priceNegotiable && <span className="absolute bottom-1.5 left-1.5 rounded-md bg-kraft/95 px-1.5 py-0.5 text-[11px] font-bold tabular text-kraft-ink shadow-sm">{money.format(c.price)}</span>}
                </Link>
              </li>
            ))}
            {/* The last tile takes the rest of its row (3 columns on phones, 6 wider up): a seller with two items
                doesn't leave half the card empty. Alone on its row, it becomes a slim bar. */}
            <li className={clsx(TILE_SPAN_PHONE[3 - (Math.min(5, related.fromSeller.length) % 3)], TILE_SPAN_WIDE[6 - Math.min(5, related.fromSeller.length)])}>
              <Link href={`/u/${seller.username}`} className="relative isolate grid h-full min-h-14 place-items-center overflow-hidden bg-paper px-1 py-3 text-center text-sm font-semibold text-ink-2 transition-colors hover:text-ink">
                <span aria-hidden className="wardrobe-print absolute inset-0 -z-10" />
                {(() => {
                  // In sale besides this item and the five shown.
                  const rest = seller.activeCount - Math.min(5, related.fromSeller.length) - 1;
                  return rest > 0 ? (
                    <span>
                      Ещё {rest}
                      <span className="block text-xs font-normal text-muted">в гардеробе →</span>
                    </span>
                  ) : (
                    <span>Весь гардероб →</span>
                  );
                })()}
              </Link>
            </li>
          </ul>
        )}
        {!l.isOwner && (
          <div className="flex p-4 md:hidden [&>*]:flex-1">
            <FollowButton seller={seller} onChange={(v) => setSeller((s) => ({ ...s, isFollowing: v, followers: s.followers + (v ? 1 : -1) }))} />
          </div>
        )}
      </section>

      {/* Отзывы — сразу под продавцом: прочитал, кто продаёт, — читает, что говорят купившие. */}
      {nearSeller && <ProductReviews id={l.id} />}

      {related && related.similar.length > 0 && (
        <section className="mt-16">
          <SectionHeader kanji="類似" title="Похожие вещи" href={`/item/${l.id}/similar`} />
          <CardRow items={related.similar} />
        </section>
      )}
      {related && related.forYou.length > 0 && (
        <section className="mt-16">
          <SectionHeader kanji="お薦め" title="Возможно, вам понравится" />
          <CardRow items={related.forYou} />
        </section>
      )}

      {(l.price != null || negotiable) && (
        <OfferSheet
          open={offerOpen}
          onClose={() => setOfferOpen(false)}
          listing={{ id: l.id, title: l.title, price: l.price, cover: l.photos[0]?.urls.s }}
          size={pickedSize}
          onSent={(o) => void mutateOffer({ offer: o }, { revalidate: false })}
        />
      )}
      {lookOpen && <AddToLook card={{ id: l.id, title: l.title, price: l.price, status: l.status, cover: l.photos[0] ? { urls: l.photos[0].urls, width: l.photos[0].width, height: l.photos[0].height } : null } as unknown as Card} open onClose={() => setLookOpen(false)} />}
      <ReportModal open={reportOpen} onClose={() => setReportOpen(false)} targetType="LISTING" targetId={l.id} title={l.title} />
      {l.isOwner && <AppealModal open={appealOpen} onClose={() => setAppealOpen(false)} listingId={l.id} onDone={refresh} />}

    </div>
  );
}

/** A small round seal for an icon in the «how buying goes» lines under the buttons. */
function InfoSeal({ children }: { children: React.ReactNode }) {
  return <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface text-ink-2 ring-1 ring-line">{children}</span>;
}

function AppealModal({ open, onClose, listingId, onDone }: { open: boolean; onClose: () => void; listingId: string; onDone: () => void }) {
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Modal open={open} onClose={onClose} title="Обжаловать блокировку">
      <Field label="Почему блокировка ошибочна" htmlFor="appeal" error={error ?? undefined} hint="Например: это оригинал, бирка на третьем фото">
        <Textarea id="appeal" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} />
      </Field>
      <Button
        block
        className="mt-5"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api(`/listings/${listingId}/appeal`, { body: { comment } });
            toast("Обжалование отправлено модератору");
            onDone();
            onClose();
          } catch (e) {
            setError(e instanceof ApiError ? (Object.values(e.fields)[0] ?? e.message) : "Не удалось отправить");
          } finally {
            setBusy(false);
          }
        }}
      >
        Отправить
      </Button>
    </Modal>
  );
}

/** A hanger with a plus: «add to a look». */
function IconLook({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 7.5a2 2 0 1 1 2-2c0 1-.8 1.5-2 2.3v1.2" />
      <path d="m12 9-8.5 6.2A1 1 0 0 0 4 17h9" />
      <path d="M18 14v6M15 17h6" />
    </svg>
  );
}

function IconEyeOff({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-2.7 3.9M6.6 6.6C4.5 8 3.1 10.1 2.5 12c1 2.5 4.5 7 9.5 7 1.7 0 3.2-.5 4.5-1.3" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

function IconFlag({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 21V4" />
      <path d="M5 4h11l-2 4 2 4H5" />
    </svg>
  );
}

function IconTrash({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7h16" />
      <path d="M9 7V4.5h6V7" />
      <path d="M6.5 7l.8 12.5h9.4L17.5 7" />
      <path d="M10 11v5M14 11v5" />
    </svg>
  );
}
