"use client";
import layout from "./seller-layout.module.css";
import { ClosetOverview } from "./closet-overview";
import { SellerOverview } from "./seller-overview";
import { shopLabel, profileTitle } from "@/lib/public-name";


import { useWardrobeSelection } from "./wardrobe-selection";
import { RollingNumber } from "@/components/live-count";
import { DragRow } from "./drag-row";
import { Noren } from "@/components/shop/noren";
import { Daruma } from "@/components/shop/daruma";
import clsx from "clsx";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { ItemPhoto } from "./item-photo";
import { editHref } from "./owner-stats";
import { scheduleLabel } from "./schedule-picker";
import { plural } from "@/lib/labels";
import { usePrefsLive } from "@/lib/prefs";
import { api, ApiError } from "@/lib/api";
import { useListingActions } from "@/lib/listing-actions";
import { usePresence } from "@/lib/presence";
import { usePageScrollLock } from "@/lib/scroll-lock";
import type { Card, Deal, Meta, Offer, SellerSummary } from "@/lib/types";
import { DealCard } from "./deal-actions";
import { LookEditor, LookHighlights } from "./looks";
import { ReviewsSection } from "./reviews";
import { BundleNote, SellerStats, SyncSeal } from "./trust";
import { OfferCard } from "./offer";
import { Avatar } from "./avatar";
import { Masonry, MasonrySkeleton } from "./masonry";
import { useWardrobeView, ViewSwitch, WardrobeList, type WardrobeView } from "./wardrobe-list";
import { FollowButton, KanjiLabel } from "./sections";
import { useSession } from "./session";
import { useToast } from "./toast";
import { IconTrash } from "./chat/icons";
import { IconPencil, IconCheckCircle, IconEye, IconEyeOff, VerifiedBrand, Button, ButtonLink, Chip, EmptyState, ErrorState, IconMore, IconPlus, IconSettings, IconShare, IconX, Modal, SheetHandle, Skeleton, Spinner, useSheetDrag } from "./ui";
import { SortSelect } from "./select";

export interface WardrobeData {
  seller: SellerSummary;
  isOwner: boolean;
  counts: Record<"all" | "top" | "bottom" | "shoes" | "accessories" | "new" | "selling" | "sold", number>;
  /** The page in the order asked for. Missing from an older server: then the groups, joined, stand in for it. */
  items?: Card[];
  groups: Array<{ section: "top" | "bottom" | "shoes" | "accessories"; items: Card[] }>;
  drafts: Card[];
  filterCounts?: WardrobeData["counts"];
  statusCounts?: Record<string,number>;
  nextOffset?: number | null;
  favoritesTotal?: number;
}

/**
 * Sets data-stuck on a sticky row while it is stuck under the header: only then its paper reaches up over the
 * header's place (globals.css). Unstuck, that paper covered the bottom of whatever stood just above the row.
 */
const markStuck = (el: HTMLElement | null) => {
  if (!el) return;
  let frame = 0;
  const check = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const css = getComputedStyle(el);
      // Its own animated transform must not make an in-flow row appear to have reached its sticky boundary.
      const shift = css.transform === "none" ? 0 : new DOMMatrixReadOnly(css.transform).m42;
      el.toggleAttribute("data-stuck", el.getBoundingClientRect().top - shift <= parseFloat(css.top) + 1);
    });
  };
  check();
  window.addEventListener("scroll", check, { passive: true });
  window.addEventListener("resize", check);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", check);
    window.removeEventListener("resize", check);
  };
};

/** "марта 2026" — genitive month, as in "на платформе с марта 2026". */
const sinceLabel = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" }).split(" ")[1]} ${d.getFullYear()}`;
};

const FILTERS = [
  ["all", "Все"],
  ["top", "Верх"],
  ["bottom", "Низ"],
  ["shoes", "Обувь"],
  ["accessories", "Аксессуары"],
  ["new", "Новинки"],
  ["selling", "Продаётся"],
  ["sold", "Продано"],
] as const;
const SORTS = [
  ["new", "Новые"],
  ["old", "Старые"],
  ["cheap", "Дешевле"],
  ["expensive", "Дороже"],
] as const;

/** Owner actions on a card: a dropdown on desktop, a bottom sheet on phones (where a dropdown would leave the screen). */
function OwnerMenu({ card, onDone }: { card: Card; onDone: () => void }) {
  const [open, setOpen] = useState<"menu" | "sheet" | null>(null);
  const pop = usePresence(open === "menu");
  const router = useRouter();
  const actions = useListingActions(onDone);
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [count, setCount] = useState(card.stockQuantity);
  const [lastStock, setLastStock] = useState(card.stockQuantity);
  if (lastStock !== card.stockQuantity) {
    setLastStock(card.stockQuantity);
    setCount(card.stockQuantity);
  }
  async function adjust(delta: number) {
    if (saving) return;
    const next = (count ?? 0) + delta;
    setSaving(true);
    try {
      await api("/listings/" + card.id, {method:"PATCH", body:{stockQuantity:next, expectedStock:count ?? null}});
      setCount(next);
      onDone();
      if (next === 0) setOpen(null);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Не удалось изменить остаток", {tone:"error"});
      onDone();
    } finally { setSaving(false); }
  }
  const reserved = card.status === "RESERVED";
  const sheet = open === "sheet";
  const item = (Icon: typeof IconPencil, label: string, onClick: () => void, opts: { danger?: boolean; disabled?: boolean } = {}) => (
    <button
      disabled={opts.disabled}
      title={opts.disabled ? "Идёт сделка — завершите или отмените её в «Мои продажи»" : undefined}
      onClick={() => {
        setOpen(null);
        onClick();
      }}
      className={clsx(
        "flex w-full items-center gap-3 rounded-lg text-left hover:bg-paper disabled:cursor-not-allowed disabled:text-muted",
        sheet ? "px-2 py-3 text-[15px]" : "px-3 py-2 text-sm",
        opts.danger && "text-danger",
      )}
    >
      <Icon className={sheet ? "size-5 shrink-0" : "size-4 shrink-0"} />
      {label}
    </button>
  );
  const items = (
    <>
      {card.multipleItems && !reserved && card.status !== "BLOCKED" && (
        <div className="mb-1 grid grid-cols-[auto_1fr_auto] items-center gap-1 border-b border-line p-2">
          <button type="button" aria-label="Уменьшить остаток" className="size-10 rounded-full bg-indigo/10 text-xl text-indigo disabled:opacity-35" disabled={saving || !count} onClick={() => adjust(-1)}>−</button>
          <span aria-live="polite" className="text-center text-sm tabular">{count == null ? "Без лимита" : count + " шт."}</span>
          <button type="button" aria-label={count == null ? "Установить остаток 1" : "Увеличить остаток"} className="size-10 rounded-full bg-indigo text-xl text-white disabled:opacity-35" disabled={saving || count === 999999} onClick={() => adjust(1)}>+</button>
        </div>
      )}
      {item(IconPencil, card.status === "DRAFT" ? "Продолжить" : "Редактировать", () => router.push(card.status === "DRAFT" ? `/sell?draft=${card.id}` : `/item/${card.id}/edit`))}
      {card.status === "PUBLISHED" && item(IconEyeOff, "Снять с продажи", () => actions.hide(card.id))}
      {card.status === "HIDDEN" && item(IconEye, "Вернуть в продажу", () => actions.unhide(card.id))}
      {(card.status === "PUBLISHED" || card.status === "HIDDEN" || reserved) && item(IconCheckCircle, "Пометить как проданное", () => actions.markSold(card.id), { disabled: reserved })}
      {card.status === "SOLD" && item(IconEye, "Опубликовать", () => actions.unhide(card.id))}
      {item(IconTrash, "Удалить", () => actions.remove(card.id), { danger: true, disabled: reserved })}
    </>
  );
  return (
    <div className="relative">
      <button
        aria-label="Действия с вещью"
        aria-expanded={!!open}
        onClick={() => setOpen((v) => (v ? null : window.matchMedia("(min-width: 768px)").matches ? "menu" : "sheet"))}
        className="grid size-9 place-items-center on-photo rounded-full text-ink"
      >
        <IconMore />
      </button>
      {pop.mounted && (
        <>
          {open === "menu" && <div className="fixed inset-0 z-10" onClick={() => setOpen(null)} />}
          <div data-closing={pop.closing || undefined} className="fade-in absolute right-0 top-11 z-20 w-64 rounded-xl border border-line bg-surface p-1.5 shadow-xl">
            {items}
          </div>
        </>
      )}
      <Modal open={sheet} onClose={() => setOpen(null)} title={card.title || (card.status === "DRAFT" ? "Черновик" : "Вещь")}>
        <div className="-mx-2 flex flex-col">{items}</div>
      </Modal>
    </div>
  );
}

function DraftCards({ items, view, onDone, checkbox }: { checkbox?: (card:Card)=>React.ReactNode; items: Card[]; view: WardrobeView; onDone: () => void }) {
  const { remove } = useListingActions(onDone);
  const list = view === "list";
  return (
    <ul className={list ? "divide-y divide-line" : "grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 min-[700px]:grid-cols-3 min-[1000px]:grid-cols-4 min-[1400px]:grid-cols-5"}>
      {items.map(card => (
        <li key={card.id} aria-label={card.title || "Черновик"} className={clsx("group/draft relative", list ? "flex items-center gap-3 py-4" : "relative")}>
          {checkbox?.(card)}
          <ItemPhoto card={card} uniform={list ? 1 : 1.25} className={list ? "w-20 shrink-0 rounded-2xl md:w-32" : "rounded-[18px]"} />
          <div className={clsx(
            "@container min-w-0 transition-opacity md:[@media(hover:hover)_and_(pointer:fine)]:pointer-events-none md:[@media(hover:hover)_and_(pointer:fine)]:opacity-0",
            "group-hover/draft:pointer-events-auto! group-hover/draft:opacity-100! group-focus-within/draft:pointer-events-auto! group-focus-within/draft:opacity-100!",
            list ? "flex-1" : "absolute inset-x-2 bottom-2",
          )}>
            {card.scheduledAt && <p className="on-photo mb-1 rounded-xl px-2 py-1 text-xs text-indigo">Опубликуется {scheduleLabel(card.scheduledAt)}</p>}
            <div className="grid max-w-sm grid-cols-1 gap-1.5 text-center text-sm font-semibold @[14rem]:grid-cols-[1fr_1.3fr]">
              <button type="button" className="btn-wa btn-wa-shu min-h-10 px-1" onClick={() => void remove(card.id)}>
                Удалить
              </button>
              <Link href={editHref(card)} className="btn-wa btn-wa-ink flex min-h-10 items-center justify-center px-1">
                Продолжить
              </Link>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Items laid like bricks, as in the home feed, or as a detailed list; the owner gets a menu on each. */
function Grid({ items, owner, onDone, view, checkbox }: { checkbox?: (card:Card)=>React.ReactNode; items: Card[]; owner: boolean; onDone: () => void; view: WardrobeView }) {
  const menu = owner ? (c: Card) => <OwnerMenu card={c} onDone={onDone} /> : undefined;
  if (view === "list") return <WardrobeList checkbox={checkbox} items={items} owner={owner} menu={menu} />;
  return <Masonry items={items} source="wardrobe" overlay={menu} />;
}

function ActionRequired({ onChange }: { onChange: () => void }) {
  const { data, mutate } = useSWR<{ items: Deal[]; summary: { newRequests: number; waitingHandover: number; offers: number } }>("/sales?tab=action");
  const offers = useSWR<{ items: Offer[] }>("/offers?role=seller&turn=mine");
  const total = (data?.items.length ?? 0) + (offers.data?.items.length ?? 0);
  if (!data || total === 0) return null;
  const { newRequests, waitingHandover } = data.summary;
  const offerCount = offers.data?.items.length ?? 0;
  const cards = [
    ...(offers.data?.items ?? []).map((o) => ({ key: o.id, node: <OfferCard plain offer={o} onChange={() => (void offers.mutate(), onChange())} /> })),
    ...data.items.map((d) => ({ key: d.id, node: <DealCard plain deal={d} onChange={() => (void mutate(), onChange())} /> })),
  ];
  return (
    <section className="mb-10">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold">
          Требует действия
          <span className="ml-2 text-sm font-normal text-ink-2">
            {[
              newRequests && `${newRequests} ${plural(newRequests, "новый запрос", "новых запроса", "новых запросов")}`,
              offerCount && `${offerCount} ${plural(offerCount, "предложение цены", "предложения цены", "предложений цены")}`,
              waitingHandover && `${waitingHandover} ожидают передачи`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </h2>
        {total > 3 && (
          <Link href="/sales" className="text-sm font-medium hover:underline">
            Все ({total})
          </Link>
        )}
      </div>
      <ul className="mt-1 divide-y divide-line border-b border-line">
        {cards.slice(0, 3).map((c) => (
          <li key={c.key}>{c.node}</li>
        ))}
      </ul>
      <Link href="/sales" className="mt-3 inline-block text-sm font-medium text-ink-2 hover:text-ink">
        Все продажи
      </Link>
    </section>
  );
}

/** Seller Wardrobe and My Wardrobe share one template (frame 09); MVP is a 2D grid grouped by section. */
export function WardrobeView({ username, initial, privateView }: { privateView?: boolean; username: string; initial?: WardrobeData | null }) {
  const params = useSearchParams();
  const section = (FILTERS.find(([k]) => k === params.get("section"))?.[0] ?? "all") as (typeof FILTERS)[number][0];
  const sort = SORTS.find(([k]) => k === params.get("sort"))?.[0] ?? "new";
  const tab = params.get("tab") === "reviews" ? "reviews" : "items";
  const { me } = useSession();
  const toast = useToast();
  const router = useRouter();
  const [people, setPeople] = useState<"followers" | "following" | null>(null);
  const [view, setView] = useWardrobeView();
  const [creatingLook, setCreatingLook] = useState<"look" | "collection" | null>(null);
  /** The mobile sections sheet (like the main catalog's filters). */
  const [filterOpen, setFilterOpen] = useState(false);
  const { mutate: globalMutate } = useSWRConfig();
  const mine = me?.username === username;
  const values = {...blankFilters};
  const extra = new URLSearchParams();
  const offset = mine && /^\d{1,6}$/.test(params.get("pageFrom") ?? "") ? Math.min(100000, Number(params.get("pageFrom"))) : 0;
  if(mine) for(const k of ownerKeys){
    values[k]=params.get("f_"+k) ?? "";
    if(values[k])extra.set(k,values[k]);
  }
  const active = extra.size + Number(section !== "all");
  if(offset)extra.set("offset",String(offset));
  const setQuery = (next: Record<string,string>) => {
    const sp = new URLSearchParams(params.toString());
    if(!("pageFrom" in next))sp.delete("pageFrom");
    for (const [k, v] of Object.entries(next)) {
      if (!v || (k === "section" && v === "all") || (k === "sort" && v === "new")) sp.delete(k);
      else sp.set(k, v);
    }
    const q = sp.toString();
    router.replace(q ? `?${q}` : "?", { scroll: false });
  };
  const apply = (filters:OwnerValues,group:string) => {
    setQuery({section:group,...Object.fromEntries(ownerKeys.map(k=>["f_"+k,filters[k].trim()]))});
    setFilterOpen(false);
  };
  const setSection = (s: string) => setQuery({ section: s });
  const setSort = (s: string) => setQuery({ sort: s });
  // Server-rendered first page (default section and sort) makes the wardrobe indexable and paints instantly.
  // The server copy is anonymous (no owner tools), so the session request is always sent and replaces it.
  const prefs = usePrefsLive();
  const live = useSWR<WardrobeData>(`/wardrobes/${username}?section=${section}&sort=${sort}${extra.size?"&"+extra.toString():""}`);
  const { error, mutate } = live;
  const data = live.data ?? (!extra.size && section === "all" && sort === "new" ? (initial ?? undefined) : undefined);

  const bulk = useWardrobeSelection(data?.isOwner && view==="list" ? [...(data.items ?? data.groups.flatMap(g=>g.items)),...data.drafts] : [],
    [username,view,tab,section,sort,extra.toString(),me?.id].join("/"));

  if (error) {
    if ((error as { status?: number }).status === 404) {
      return (
        <EmptyState title="Такого гардероба нет">
          <ButtonLink href="/">На главную</ButtonLink>
        </EmptyState>
      );
    }
    // Your own wardrobe never greets you with an error screen: the main action stays one tap away.
    if (me?.username === username) {
      return (
        <EmptyState art={<Noren className="mb-2 w-64" />} title="Мой гардероб" hint="Выставьте первую вещь — это займёт около минуты">
          <ButtonLink href="/sell">
            <IconPlus className="size-4" /> Добавить вещь
          </ButtonLink>
          <button type="button" onClick={() => mutate()} className="text-sm text-muted underline underline-offset-4 hover:text-ink">
            Не загрузились вещи — обновить
          </button>
        </EmptyState>
      );
    }
    return <ErrorState message="Не удалось открыть гардероб" onRetry={() => mutate()} />;
  }

  const s = data?.seller;
  // A «Бренд» account goes by its brand name everywhere on its page; everyone else by the nickname.
  const name = s?.brand || s?.displayName || s?.username || username;
  const owner = !!data?.isOwner;
  const business = privateView && mine && owner && (s?.brand || s?.isShop);
  const reviewsLink = owner && me?.username === s?.username && (s?.rating?.count ?? 0) > 0 && (
    <Link href="/seller/reviews" aria-label="Кабинет отзывов" title="Кабинет отзывов"
      className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ink/10 hover:text-ink max-md:bg-surface max-md:flex-none! max-md:shadow-[inset_0_0_0_1px_var(--line-strong)] md:size-10">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M6 3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-8l-5 4v-4a3 3 0 0 1-2-3V6a3 3 0 0 1 3-3Z" />
        <path d="m12 6 1.4 2.9 3.2.5-2.3 2.2.5 3.2-2.8-1.5-2.8 1.5.5-3.2-2.3-2.2 3.2-.5Z" fill="currentColor" stroke="none" />
      </svg>
    </Link>
  );
  // Приватность профиля хозяина обложки (uiPrefs): что скрыто от чужих глаз. Свои metrics видны всегда.
  const hide = owner ? {} : prefs;
  const hideReg = !!hide.hideRegistrationDate;
  const onFollow = (v: boolean) => mutate((d) => d && { ...d, seller: { ...d.seller, isFollowing: v, followers: d.seller.followers + (v ? 1 : -1) } }, { revalidate: false });
  const share = async () => {
    const url = `${window.location.origin}/u/${username}`;
    if (navigator.share) await navigator.share({ title: s ? profileTitle(s) : `Гардероб @${username}`, url }).catch(() => {});
    else {
      await navigator.clipboard.writeText(url);
      toast("Ссылка на гардероб скопирована");
    }
  };

  // Joining the groups put every top before every bottom: «Дешевле» was cheap per section, and the mixed default lost its mix.
  const shown = data ? (data.items ?? data.groups.flatMap((g) => g.items)) : [];
  const totalShown = shown.length;
  const empty = !active && !offset && data && data.counts.all === 0 && data.drafts.length === 0;

  return (
    <div className={clsx("mx-auto px-4 py-6 md:px-6 md:py-10", business ? layout.desk : "max-w-[1280px]")}>

      {/* Header */}
      {!s ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-5 w-80 max-w-full" />
        </div>
      ) : business ? (
        <SellerOverview seller={s} onShare={share} onFollowers={() => setPeople("followers")} />
      ) : (
        // The seller's cover: aizome cloth, the nickname large, a brush label 箪笥 («wardrobe») at the side.
        // Tight top padding: the corner icons are desktop-only and hug the right, so the name row clears them.
        <header className="aizome aizome-fade-r relative flex flex-col gap-5 rounded-[28px] px-5 pb-5 pt-5 md:flex-row md:items-center md:justify-between md:gap-6 md:px-10 md:pb-10 md:pt-10">
          {/* Corner icons on desktop only: on phones «Настройки» and «Поделиться» sit in the buttons row below. */}
          <div className="absolute right-3 top-3 hidden items-center gap-2 md:right-5 md:top-5 md:flex">
            {/* Desktop: beside «Поделиться»; phones get it full width at the bottom of the cover. */}
            {!owner && me?.username !== s.username && (
              <span className="hidden md:inline-flex">
                <FollowButton seller={s} onChange={onFollow} />
              </span>
            )}
            {reviewsLink}
            {owner && (
              <Link href="/settings#profile" aria-label="Настройки" title="Настройки" className="grid size-10 place-items-center rounded-full text-ink-2 transition-[color,background-color,transform] duration-300 hover:bg-ink/10 hover:text-ink">
                <IconSettings className="size-5" />
              </Link>
            )}
            <button onClick={share} aria-label="Поделиться гардеробом" title="Поделиться" className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-ink/10 hover:text-ink">
              <IconShare className="size-5" />
            </button>
          </div>
          <div className="min-w-0">
            {/* The photo left of the name on phones too, as on a computer. Without the story ring: bigger and plain. */}
            <div className="flex items-center gap-3 md:gap-4">
              <span className="shrink-0">
                {s.avatar ? (
                  <Avatar username={s.username} avatar={s.avatar} className="size-[72px] md:size-[120px]" />
                ) : (
                  // No photo: a personal seal, the nickname's first letter pressed in cinnabar.
                  <span aria-hidden className="grid size-[72px] shrink-0 -rotate-3 place-items-center rounded-xl border-2 border-[#f4efe6]/30 bg-shu text-3xl font-bold uppercase text-[#f4efe6] shadow-[0_6px_16px_-6px_rgb(0_0_0/0.5)] md:size-[120px] md:text-6xl">
                    {s.username.slice(0, 1)}
                  </span>
                )}
              </span>
              <div className="min-w-0 max-w-full">
                {/* A brand is named as a brand: «MIRARWEAR», the account's nickname only small under it. The name,
                    the city and the «о себе» line are plain text here: the owner edits them in the settings. */}
                {/* A brand mirrored from its own shop or channel carries the 連 «синхрон» seal right after its name. */}
                <div className="flex min-w-0 items-center gap-2 md:gap-4">
                  <h1 title={name} className={clsx("flex min-w-0 items-center gap-1.5 font-bold leading-[1.05] md:gap-3 [overflow-wrap:anywhere] md:text-6xl", name.length > 12 ? "text-xl" : name.length > 8 ? "text-2xl" : "text-3xl")}>
                    <span className="min-w-0 md:truncate">{name}</span>
                    {s.brand && <VerifiedBrand />}
                  </h1>
                  <SyncSeal sync={s.sync} />
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-ink-2 [overflow-wrap:anywhere]" title={`На ichiba с ${sinceLabel(s.createdAt)}`}>
                  {(s.brand || s.displayName) && <>@{s.username} · </>}
                  {s.isShop && <>{shopLabel(s.shopSpecialization)} · </>}
                  {s.city && <>{s.city} · </>}
                  {!hideReg && <span>на ichiba с {sinceLabel(s.createdAt)}</span>}
                </div>
              </div>
            </div>
            {/* The counts in a line, as on the item page. A zero is left out: «0 продано · 0 подписчиков» in big type
                made a brand new on ichiba look abandoned. */}
            {/* The counts as chips (icons on phones, icons+words on wider screens). Zero is left out; выключенное в
                настройках privacy — тоже. */}
            <SellerStats
              active={hide.hideListingsCount ? 0 : s.activeCount}
              sold={hide.hideSoldCount ? 0 : s.soldCount}
              followers={hide.hideFollowers ? 0 : s.followers}
              rating={s.rating}
              username={s.username}
              onFollowers={hide.hideFollowers ? undefined : () => setPeople("followers")}
              className="mt-4"
            />
            {owner ? (
              s.bio ? (
                <p className="mt-4 max-w-xl [overflow-wrap:anywhere] text-[17px] leading-relaxed text-ink">{s.bio}</p>
              ) : (
                <p className="mt-4 max-w-xl text-[15px] text-ink-2">
                  Расскажите о себе —{" "}
                  <Link href="/settings#profile" className="underline underline-offset-4 hover:text-ink">
                    в настройках профиля
                  </Link>
                </p>
              )
            ) : (
              s.bio && <p className="mt-4 max-w-xl [overflow-wrap:anywhere] text-[17px] leading-relaxed text-ink">{s.bio}</p>
            )}
          </div>
          <div className={clsx("flex flex-col gap-4 max-md:[&>*]:w-full", !owner && "max-md:order-last md:hidden")}>
            {!owner && me?.username !== s.username && (
              <span className="md:hidden">
                <FollowButton seller={s} onChange={onFollow} block />
              </span>
            )}
            {owner ? (
              <>
                {/* On phones the settings and the share live here, above «Добавить вещь»; the corner icons are a desktop affair. */}
                <span className="flex gap-2 max-md:[&>*]:flex-1 md:hidden">
                  {reviewsLink}
                  <ButtonLink href="/settings#profile" variant="secondary" className="max-md:px-2">
                    Настройки
                  </ButtonLink>
                  <Button variant="secondary" className="max-md:px-2" onClick={share}>
                    Поделиться
                  </Button>
                </span>
                {!empty && (
                  <ButtonLink href="/sell" variant="shu">
                    <IconPlus className="size-4" /> Добавить вещь
                  </ButtonLink>
                )}
              </>
            ) : null}
          </div>
          {!owner && <p className="ml-auto self-end text-right text-sm text-ink-2/90 md:max-w-[42%] md:pt-16">Оплата при получении · способ получения указан у каждой вещи</p>}
        </header>
      )}
      {privateView && mine && owner && !business && tab==="items" && <ClosetOverview />}
      {privateView && owner && !business && !empty && tab==="items" && <h2 className="mt-8 text-2xl font-semibold">Продаю</h2>}
      {s && (!privateView || business || !empty) && (
        <div className="mt-6 empty:hidden">
          <LookHighlights username={s.username} owner={owner} onCreate={() => setCreatingLook("look")} onCollection={s.brand ? () => setCreatingLook("collection") : undefined} />
        </div>
      )}
      {owner && creatingLook && s && <LookEditor username={s.username} open collection={creatingLook === "collection"} onClose={() => setCreatingLook(null)} onSaved={() => void globalMutate(`/users/${s.username}/looks`)} />}
      {s && <PeopleModal username={s.username} list={people} onClose={() => setPeople(null)} />}

      {s && !owner && s.bundleDiscounts.length > 0 && <BundleNote tiers={s.bundleDiscounts} username={s.username} className="mt-6 max-w-2xl" />}

      {business ? tab === "items" && (
        <h2 className="mt-8 flex items-center gap-3 text-2xl font-bold md:text-3xl">
          <KanjiLabel kanji="品々" />Каталог
        </h2>
      ) : <div className="mt-8 empty:hidden">{owner && <ActionRequired onChange={() => mutate()} />}</div>}

      {tab === "reviews" ? (
        <div className="mt-8">
          <button onClick={() => setQuery({ tab: "" })} className="mb-4 text-sm text-ink-2 hover:text-ink">
            ← Вещи
          </button>
          <ReviewsSection username={username} />
        </div>
      ) : empty ? (
        owner ? (
          <EmptyState art={<Daruma eyes={1} className="mb-2 h-40" />} title="Пока нет объявлений" hint="Выложите первую вещь — у Дарумы уже нарисован один глаз, второй — в день первой продажи">
            <ButtonLink href="/sell">+ Добавить первую вещь</ButtonLink>
          </EmptyState>
        ) : (
          <EmptyState title={`У ${s?.brand || s?.displayName || `@${username}`} пока нет вещей`} hint="Подпишитесь, чтобы узнать о первой вещи" />
        )
      ) : (
        <>
          <div ref={markStuck} className="under-header under-header-still z-20 -mx-4 flex items-center gap-2 px-4 py-3 md:-mx-6 md:px-6">
            {bulk.toolbar || <>
            {mine ? <div className="flex min-w-0 flex-1 items-center gap-2">
              <Chip active={active>0} onClick={()=>setFilterOpen(true)}>Фильтры{active ? " · "+active : ""}</Chip>
              {active>0 && <button type="button" aria-label="Сбросить фильтры" className="grid size-10 place-items-center rounded-full hover:bg-paper" onClick={()=>apply(blankFilters,"all")}><IconX className="size-4"/></button>}
              <div className="hidden min-w-0 flex-1 md:block">
                <DragRow viewportClassName="-my-1.5 min-w-0 flex-1" className="gap-2 py-1.5">
                  {FILTERS.slice(0,5).filter(([k])=>k==="all"||section===k||data?.counts[k]).map(([k,label])=>
                    <Chip key={k} active={section===k} onClick={()=>setSection(k)}>{label}</Chip>)}
                </DragRow>
              </div>
            </div> : <>
            {/* Phones: a «Фильтры» chip that opens the sections sheet, as in the main catalog — the row stays one
                line on a narrow screen. Desktop keeps the sections spread out as chips. */}
            <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
              <Chip onClick={() => setFilterOpen(true)}>
                Фильтры{section !== "all" ? " · 1" : ""}
              </Chip>
              {section !== "all" && (
                <Chip active onClick={() => setSection("all")} aria-label="Убрать раздел">
                  {FILTERS.find(([k]) => k === section)?.[1]} <IconX className="size-3.5 text-ink-2" />
                </Chip>
              )}
            </div>
            <div className="hidden min-w-0 flex-1 md:block">
              <DragRow viewportClassName="-my-1.5 min-w-0 flex-1" className="gap-2 py-1.5">
                {FILTERS.filter(([key]) => key === "all" || key === section || !data || data.counts[key] > 0).map(([key, label]) => (
                  <Chip key={key} active={section === key} onClick={() => setSection(key)}>
                    {label}
                  </Chip>
                ))}
              </DragRow>
            </div>
            </>}
            {owner && view==="list" && bulk.start && <button type="button" className="min-h-10 px-1 text-sm font-medium text-indigo" onClick={bulk.start}>Выбрать</button>}
            <ViewSwitch view={view} onChange={setView} />
            <SortSelect value={sort} defaultValue="new" onChange={setSort} options={SORTS.map(([v, l]) => ({ value: v, label: l }))} />
            </>}
          </div>
          {bulk.report}

          {filterOpen && mine && <OwnerFilters counts={data?.filterCounts ?? data?.counts} statusCounts={data?.statusCounts} close={()=>setFilterOpen(false)} apply={apply}
            values={{...values,state:section==="selling"?"PUBLISHED":section==="sold"?"SOLD":values.state}}
            section={section==="selling"||section==="sold"?"all":section}/>}
          {filterOpen && !mine && (
            <SectionSheet
              open
              onClose={() => setFilterOpen(false)}
              value={section}
              onChange={(k) => (setSection(k), setFilterOpen(false))}
              counts={data?.counts}
            />
          )}

          {!data ? (
            <div className="mt-4">
              <MasonrySkeleton count={10} />
            </div>
          ) : mine && !totalShown && !data.drafts.length ? (
            <EmptyState title="Ничего не найдено"><Button variant="secondary" onClick={()=>apply(blankFilters,"all")}>Сбросить фильтры</Button></EmptyState>
          ) : section === "all" || owner ? (
            <div className="mt-4 flex flex-col gap-14">
              <Grid checkbox={bulk.checkbox} items={shown} owner={owner} onDone={() => mutate()} view={view} />
              {owner && data.drafts.length > 0 && (
                <section>
                  <h2 className="mb-4 text-xl font-bold">
                    Черновики <span className="font-sans text-base font-normal text-muted">{data.drafts.length}</span>
                  </h2>
                  <DraftCards checkbox={bulk.checkbox} items={data.drafts} onDone={() => mutate()} view={view} />
                </section>
              )}
            </div>
          ) : totalShown === 0 ? (
            <EmptyState title={`В разделе «${FILTERS.find(([k]) => k === section)?.[1]}» пока ничего нет`} />
          ) : (
            <div className="mt-4">
              <Grid items={shown} owner={owner} onDone={() => mutate()} view={view} />
            </div>
          )}
        </>
      )}
      {mine && !bulk.toolbar && tab==="items" && data && (!!offset || data.nextOffset!=null) && <div className="mt-6 flex justify-center gap-2">
        {!!offset&&<Button variant="secondary" onClick={()=>setQuery({pageFrom:String(Math.max(0,offset-200))})}>Назад</Button>}
        {data.nextOffset!=null&&<Button onClick={()=>setQuery({pageFrom:String(data.nextOffset)})}>Далее</Button>}
      </div>}
    </div>
  );
}

const ownerKeys = ["term","state","brand","size","min","max","format","condition","color"] as const;
type OwnerValues = Record<typeof ownerKeys[number], string>;
const blankFilters: OwnerValues = {term:"", state:"", brand:"", size:"", min:"", max:"", format:"", condition:"", color:""};

function OwnerFilters({values,section,close,apply,counts,statusCounts}:{
  counts?:WardrobeData["counts"]; statusCounts?:Record<string,number>;
  values:OwnerValues; section:string; close:()=>void; apply:(values:OwnerValues,section:string)=>void;
}){
  const {data:meta}=useSWR<Meta>("/meta");
  const [draft,setDraft]=useState(values);
  const [group,setGroup]=useState(section);
  const invalid=!!draft.min && !!draft.max && Number(draft.min)>Number(draft.max);
  const field="w-full min-w-0 rounded-2xl border border-line bg-paper px-3 py-2.5 text-base";
  function bind(key:keyof OwnerValues){
    return {value:draft[key],onChange:(event:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>setDraft({...draft,[key]:event.target.value})};
  }
  function choices(label:string, options:readonly (readonly string[])[],value:string,select:(v:string)=>void,totals?:Record<string,number>){
    return <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-1.5">{options.map(([key,name])=>
        <button key={key} type="button" aria-pressed={value===key} onClick={()=>select(key)}
          className={clsx("min-h-10 rounded-xl px-3 text-sm",value===key?"bg-ink text-surface":"bg-paper text-ink")}>{name}{totals?.[key]!=null&&<span className="ml-2 text-xs opacity-65">{totals[key]}</span>}</button>
      )}</div>
    </fieldset>;
  }
  return <Modal open title="Фильтры" onClose={close}>
    <form className="flex flex-col gap-4" onSubmit={e=>{e.preventDefault();if(!invalid)apply(draft,group)}}>
      <input className={field} type="search" maxLength={100} aria-label="Поиск в гардеробе" placeholder="Название, артикул или код продавца" {...bind("term")}/>
      {choices("Статус",[["","Все"],["PUBLISHED","Продаётся"],["RESERVED","В резерве"],["SOLD","Продано"],["DRAFT","Черновики"],["SCHEDULED","По расписанию"],["HIDDEN","Скрыто"],["BLOCKED","Заблокировано"]],draft.state,v=>{
        setDraft({...draft,state:v}); if(group==="new"&&["DRAFT","SCHEDULED"].includes(v))setGroup("all");
      },statusCounts)}
      {choices("Раздел",FILTERS.slice(0,6),group,v=>{
        setGroup(v);if(v==="new"&&["DRAFT","SCHEDULED"].includes(draft.state))setDraft({...draft,state:""});
      },counts)}
      <fieldset><legend className="mb-2 font-semibold">Цена, BYN</legend>
        <div className="grid grid-cols-2 gap-2">{(["min","max"] as const).map((key,i)=>
          <input key={key} type="number" inputMode="numeric" min={0} max={100000} aria-label={i?"Цена до":"Цена от"} placeholder={i?"До":"От"} {...bind(key)} className={field}/>
        )}</div>{invalid&&<p role="alert" className="mt-1 text-sm text-shu">Нижняя цена выше верхней</p>}
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <input className={field} placeholder="Бренд" aria-label="Бренд" maxLength={80} {...bind("brand")}/>
        <input className={field} placeholder="Размер" aria-label="Размер" maxLength={20} {...bind("size")}/>
        {(["condition","color"] as const).map((key,i)=><select key={key} className={field} aria-label={i?"Цвет":"Состояние"} {...bind(key)}>
          <option value="">{i?"Любой цвет":"Состояние"}</option>
          {(i?meta?.colors:meta?.conditions)?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
        </select>)}
      </div>
      {choices("Продажа",[["","Все"],["FIXED","Фиксированная цена"],["AUCTION","Аукцион"],["OFFERS","С торгом"]],draft.format,v=>setDraft({...draft,format:v}))}
      <div className="sticky bottom-0 flex gap-2 border-t border-line bg-surface py-3">
        <Button type="button" variant="secondary" onClick={()=>{setGroup("all");setDraft(blankFilters)}}>Сбросить</Button>
        <Button disabled={invalid} type="submit" className="flex-1">Показать</Button>
      </div>
    </form>
  </Modal>;
}

/** The mobile sections sheet, like the main catalog's filters drawer: only the sections this wardrobe has things
    in (plus the chosen one), each with its count. A choice lands at once; «Сбросить» is back to «Все».
    Разделы гардероба: телефонная шторка с тянущейся физикой (свайп вниз закрывает со скоростью пальца). */
function SectionSheet({ open, onClose, value, onChange, counts }: { open: boolean; onClose: () => void; value: string; onChange: (key: string) => void; counts?: WardrobeData["counts"] }) {
  const { panel, grab } = useSheetDrag(onClose, open);
  usePageScrollLock(open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  const options = FILTERS.filter(([key]) => key === "all" || key === value || (counts?.[key] ?? 0) > 0);
  return (
    <div className="fade-in fixed inset-0 z-[60] flex items-end md:hidden" onMouseDown={onClose}>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/40 transition-opacity duration-300 ease-out" style={{ opacity: "calc(1 - var(--veil, 0) * 0.6)" }} />
      <div ref={panel} role="dialog" aria-modal="true" aria-label="Разделы гардероба" onMouseDown={(e) => e.stopPropagation()} className="sheet-up relative w-full rounded-t-3xl bg-surface pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div {...grab} className="touch-none px-5 pt-4">
          <SheetHandle />
          <div className="flex items-center justify-between pb-3">
            <h2 className="text-lg font-semibold">Разделы</h2>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 px-5 py-4">
          {options.map(([key, label]) => {
            const n = key === "all" ? (counts?.all ?? 0) : (counts?.[key] ?? 0);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={value === key}
                onClick={() => onChange(key)}
                className={clsx(
                  "flex items-baseline justify-between gap-2 rounded-2xl px-4 py-3 text-[15px] transition-colors",
                  value === key ? "ink-choice text-accent-ink" : "ink-choice bg-paper text-ink hover:bg-ink/5",
                )}
              >
                <span className="truncate font-medium">{label}</span>
                {n > 0 && <span className={clsx("tabular text-sm", value === key ? "opacity-70" : "text-muted")}><RollingNumber value={n} /></span>}
              </button>
            );
          })}
        </div>
        <div className="flex gap-3 border-t border-line px-5 pt-4">
          <Button variant="secondary" onClick={() => onChange("all")}>
            Сбросить
          </Button>
          <Button block onClick={onClose}>
            Показать
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Followers / following list (frame 16). */
function PeopleModal({ username, list, onClose }: { username: string; list: "followers" | "following" | null; onClose: () => void }) {
  // The last opened list stays on screen while the modal animates out.
  const [shown, setShown] = useState(list);
  if (list && list !== shown) setShown(list);
  const { data } = useSWR<{ items: SellerSummary[] }>(shown ? `/users/${username}/${shown}` : null);
  return (
    <Modal open={!!list} onClose={onClose} title={shown === "followers" ? "Подписчики" : "Подписки"}>
      {!data ? (
        <div className="flex justify-center py-6 text-muted">
          <Spinner />
        </div>
      ) : data.items.length === 0 ? (
        <p className="py-4 text-sm text-muted">Пока никого</p>
      ) : (
        <ul className="flex flex-col">
          {data.items.map((u) => (
            <li key={u.id}>
              <Link href={`/u/${u.username}`} onClick={onClose} className="flex items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-paper">
                <span className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent">{u.username[0].toUpperCase()}</span>
                  <span>
                    <span className="block font-medium">{u.displayName && <>{u.displayName} · </>}@{u.username}</span>
                    <span className="text-xs text-muted">
                      {u.activeCount} {plural(u.activeCount, "вещь", "вещи", "вещей")}
                      {u.city ? ` · ${u.city}` : ""}
                    </span>
                  </span>
                </span>
                {u.isFollowing && <span className="text-xs text-muted">вы подписаны</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
