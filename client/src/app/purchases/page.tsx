"use client";
import { usePageView } from "@/components/page-view";

import { TitleWithKanji } from "@/components/sections";
import { Furoshiki } from "@/components/shop/furoshiki";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import useSWR, { useSWRConfig } from "swr";
import { Archive } from "@/components/wardrobe-archive";
import { DealCard } from "@/components/deal-actions";
import { OfferCard } from "@/components/offer";
import { RequireAuth } from "@/components/require-auth";
import { Button, ButtonLink, Chip, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { AuctionTimer } from "@/components/auction";
import { Badge } from "@/components/ui";
import { useMorePages } from "@/lib/hooks";
import { PurchaseOverview } from "@/components/buyer-overview";
import styles from "@/components/buyer.module.css";
import { useMoney } from "@/lib/money";
import type { AuctionView, Card, Deal, Offer } from "@/lib/types";

type Filter = "active" | "offers" | "bids" | "completed" | "cancelled";
const FILTERS: Array<[Filter, string]> = [
  ["active", "Активные"],
  ["offers", "Предложения"],
  ["bids", "Ставки"],
  ["completed", "Завершённые"],
  ["cancelled", "Отменённые"],
];
type DealFilter = Exclude<Filter, "offers" | "bids">;

export default function PurchasesPage() {
  return <RequireAuth reason="чтобы увидеть свои заказы">{() => (
        <Suspense>
          <Purchases />
        </Suspense>
      )}</RequireAuth>;
}

function Purchases() {
  const { grid, switcher } = usePageView("purchases");
  const money = useMoney();
  const router = useRouter();
  const params = useSearchParams();
  const filter = FILTERS.find(([k]) => k === params.get("tab"))?.[0] ?? "active";
  const { mutate: refresh } = useSWRConfig();
  const completed = useRef<number | undefined>(undefined);
  const toggle = (f: Filter) => router.replace(filter === f || f === "active" ? "/purchases" : `?tab=${f}`, { scroll: false });
  const dealsPath = filter === "offers" || filter === "bids" ? null : `/purchases?tab=${filter}`;
  const { data, error, mutate } = useSWR<{ items: Deal[]; hasMore?: boolean; counts: Record<DealFilter, number> }>(dealsPath);
  const deals = useMorePages<Deal>(dealsPath, data);
  // Keep the delivery cards current even when the buyer is looking at history.
  const counts = useSWR<{ items: Deal[]; counts: Record<DealFilter, number> }>("/purchases?tab=active", {
    refreshInterval: 30000,
  });
  const completedCount = counts.data?.counts.completed;
  useEffect(() => {
    if (completedCount === undefined) return;
    if (completed.current !== undefined && completed.current !== completedCount) {
      void refresh("/closet");
      void refresh("/closet/overview");
      if (filter === "completed") void mutate();
    }
    completed.current = completedCount;
  }, [completedCount, filter, mutate, refresh]);

  const bids = useSWR<{ items: Array<{ listing: Card; auction: AuctionView }> }>("/auctions/mine");
  const offers = useSWR<{ items: Offer[] }>("/offers?role=buyer");
  const count = (k: Filter) => (k === "offers" ? offers.data?.items.length : k === "bids" ? bids.data?.items.length : counts.data?.counts[k] ?? data?.counts[k]);

  const showDeals = filter !== "offers" && filter !== "bids";
  const showOffers = filter === "offers";
  const showBids = filter === "bids";
  const loading = (showDeals && !data && !error) || (showOffers && !offers.data) || (showBids && !bids.data);
  const empty = !loading && (!showDeals || !data?.items.length) && (!showOffers || !offers.data?.items.length) && (!showBids || !bids.data?.items.length);

  return (
    <div className="page-standard @container py-6 md:py-10">
      <TitleWithKanji kanji="買物">
        <h1 className="rise text-3xl font-bold tracking-tight md:text-4xl">Мои заказы</h1>
      </TitleWithKanji>
      {counts.data && (counts.data.counts.active > 0 || counts.data.counts.completed > 0) && (
        <PurchaseOverview active={counts.data.counts.active} completed={counts.data.counts.completed}
          transit={counts.data.items.filter(d => d.status === "IN_TRANSIT" && d.deliveryMethod === "DELIVERY").slice(0, 2)}
          choose={key => router.replace(`?tab=${key}`, { scroll: false })} />
      )}
      <div className="mt-6 flex items-center gap-3">
        <div className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto py-1" role="group" aria-label="Показать только">
          {FILTERS.map(([key, label]) => {
            const n = count(key);
            return (
              <Chip className="shrink-0" key={key} active={filter === key} onClick={() => toggle(key)}>
                {label}
                {n != null && <span className={filter === key ? "text-accent-ink/70" : "text-muted"}>{n}</span>}
              </Chip>
            );
          })}
        </div>
        {switcher}
      </div>
      <div className={grid ? "mt-6 grid grid-cols-2 gap-3 md:gap-5 @[700px]:grid-cols-3 @[1000px]:grid-cols-4 [&>*]:min-w-0 [&>*:not([data-tile])]:col-span-full" : "mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0"}>
        {showOffers && offers.error ? (
          <ErrorState message="Не удалось загрузить предложения" onRetry={() => offers.mutate()} />
        ) : showBids && bids.error ? (
          <ErrorState message="Не удалось загрузить ставки" onRetry={() => bids.mutate()} />
        ) : showDeals && error ? (
          <ErrorState message="Не удалось загрузить сделки" onRetry={() => mutate()} />
        ) : loading ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-32 rounded-2xl" />)
        ) : empty ? (
          filter === "active" ? (
            <p className="py-3 text-ink-2">Сейчас нет активных заказов.</p>
          ) : filter === "bids" ? (
            <EmptyState title="Здесь появятся аукционы, в которых вы участвуете">
              <ButtonLink href="/?chip=auctions">Смотреть аукционы</ButtonLink>
            </EmptyState>
          ) : filter === "offers" ? (
            <EmptyState title="Предложений пока нет" hint="Нажмите «Предложить цену» на странице вещи" />
          ) : (
            <EmptyState art={<Furoshiki className="mb-2 h-36" />} title="Пока пусто">
              <ButtonLink href="/">Смотреть вещи</ButtonLink>
            </EmptyState>
          )
        ) : (
          <>
            {showDeals && deals.items.map(d => (
              <div key={d.id} data-tile={grid ? "" : undefined} className={styles.receipt}>
                <DealCard tile={grid} ledger deal={d} onChange={() => { void mutate(); if (dealsPath !== "/purchases?tab=active") void counts.mutate(); }} />
                <footer className={grid ? "max-sm:flex-col max-sm:text-sm" : undefined}>
                  <span className="text-sm text-ink-2">{new Date(d.createdAt).toLocaleDateString("ru-RU",{ day:"numeric",month:"long",year:"numeric" })}</span>
                  <span>Итого <b className="ml-2">{money.format(d.priceTotal)}</b></span>
                </footer>
              </div>
            ))}
            {showDeals && deals.hasMore && (
              <Button variant="secondary" onClick={() => void deals.loadMore()} disabled={deals.busy} className="self-center">
                {deals.busy ? "Загружаем…" : "Показать ещё"}
              </Button>
            )}
            {showOffers && offers.data?.items.map((o) => <OfferCard tile={grid} key={o.id} offer={o} onChange={() => offers.mutate()} />)}
            {showBids && bids.data?.items.map(({ listing, auction }) => <BidRow tile={grid} key={auction.id} listing={listing} auction={auction} />)}
          </>
        )}
      </div>
      <section id="wardrobe" className="mt-10 scroll-mt-24 border-t border-line pt-8 md:mt-14 md:pt-10">
        <Archive space="wear" />
      </section>
    </div>
  );
}

/** One auction I bid on: my position and what to do next. */
function BidRow({ listing, auction: a, tile }: { tile: boolean; listing: Card; auction: AuctionView }) {
  const money = useMoney();
  const router = useRouter();
  const state =
    a.status === "ACTIVE"
      ? a.leaderIsMe
        ? { tone: "ok" as const, text: "Вы лидируете" }
        : { tone: "warn" as const, text: "Вашу ставку перебили" }
      : a.winnerIsMe
        ? { tone: "ok" as const, text: "Вы выиграли" }
        : { tone: "muted" as const, text: a.status === "NO_SALE" ? "Без продажи" : "Аукцион завершён" };
  // The whole card is the link: won → choose how to receive it, otherwise the item with its auction.
  const href = a.winnerIsMe && a.requestId ? `/buy/${listing.id}?request=${a.requestId}` : `/item/${listing.id}`;
  return (
    <article
      data-tile={tile ? "" : undefined} role="link"
      tabIndex={0}
      aria-label={`${listing.title} — ${state.text}`}
      onClick={() => router.push(href)}
      onKeyDown={(e) => e.target === e.currentTarget && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), router.push(href))}
      className={`rise flex ${tile ? "flex-col min-w-0 [overflow-wrap:anywhere]" : ""} cursor-pointer gap-4 rounded-3xl bg-surface p-4 shadow-[var(--shadow-paper)] outline-none transition duration-200 hover:brightness-95 focus-visible:ring-3 focus-visible:ring-indigo/40 md:p-5`}
    >
      <div className={`${tile ? "w-full" : "w-20"} shrink-0 overflow-hidden rounded-xl bg-skeleton`} style={{ aspectRatio: tile ? "1" : "4 / 5" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {listing.cover && <img src={listing.cover.urls.s} alt="" width={80} height={100} className="size-full object-contain" />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={state.tone}>{state.text}</Badge>
          {a.status === "ACTIVE" && <AuctionTimer endsAt={a.endsAt} />}
        </div>
        <p className="truncate font-medium">{listing.title}</p>
        <p className="text-sm text-ink-2">
          Текущая ставка <b className="tabular text-ink">{money.format(a.currentBid)}</b> · ваша {money.format(a.myMaxBid)}
        </p>
        {a.winnerIsMe && a.requestId && <span className="text-sm font-semibold underline underline-offset-4">Выбрать способ получения</span>}
        {a.status === "ACTIVE" && !a.leaderIsMe && <span className="text-sm font-semibold underline underline-offset-4">Перебить — от {money.format(a.minBid)}</span>}
      </div>
    </article>
  );
}
