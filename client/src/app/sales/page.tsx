"use client";
import { usePageView } from "@/components/page-view";

import { RollingNumber } from "@/components/live-count";
import { TitleWithKanji } from "@/components/sections";
import { Furoshiki } from "@/components/shop/furoshiki";
import { Daruma } from "@/components/shop/daruma";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import useSWR from "swr";
import { DealCard } from "@/components/deal-actions";
import { OfferCard } from "@/components/offer";
import { RequireAuth } from "@/components/require-auth";
import { Button, ButtonLink, Chip, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { useMorePages } from "@/lib/hooks";
import Link from "next/link";
import { LedgerMark } from "@/components/seller-art";
import { useMoney } from "@/lib/money";
import type { Deal, Offer } from "@/lib/types";

type Tab = "action" | "deals" | "sold";
const TABS: Array<[Tab, string]> = [
  ["action", "Требует действия"],
  ["deals", "Сделки"],
  ["sold", "Продано"],
];

interface SalesData {
  items: Deal[];
  hasMore?: boolean;
  soldTotal: number | null;
  summary: { newRequests: number; waitingHandover: number; offers: number };
}

export default function SalesPage() {
  return <RequireAuth reason="чтобы увидеть свои продажи">{(me) => (
        <Suspense>
          {me.isSeller ? (
            <Sales />
          ) : (
            // Nothing listed yet: no point in empty counters, offer the first step instead.
            <EmptyState art={<Daruma eyes={1} className="mb-2 h-40" />} title="Загадайте первую продажу">
              <ButtonLink href="/sell">Выставить вещь</ButtonLink>
            </EmptyState>
          )}
        </Suspense>
      )}</RequireAuth>;
}

function Sales() {
  const { grid, switcher } = usePageView("sales");
  const money = useMoney();
  const router = useRouter();
  const params = useSearchParams();
  // Chips are filters: none on at first (every deal), a second tap on the same chip shows everything again.
  const tab = (TABS.find(([k]) => k === params.get("tab"))?.[0] ?? null) as Tab | null;
  const toggle = (t: Tab) => router.replace(tab === t ? "?" : `?tab=${t}`, { scroll: false });
  const setTab = (t: Tab) => router.replace(`?tab=${t}`, { scroll: false });
  const { data, error, mutate } = useSWR<SalesData>(`/sales?tab=${tab ?? "all"}`);
  const deals = useMorePages<Deal>(`/sales?tab=${tab ?? "all"}`, data);
  const offers = useSWR<{ items: Offer[] }>(tab === "action" ? "/offers?role=seller&turn=mine" : "/offers?role=seller");
  const s = data?.summary;
  return (
    <div className="@container mx-auto max-w-[1280px] px-4 py-6 md:px-6 md:py-10">
      <Link className="text-sm text-ink-2 hover:underline" href="/wardrobe">← Мой гардероб</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <TitleWithKanji kanji="商い">
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Продажи</h1>
        </TitleWithKanji>
        <ButtonLink href="/sales/stats" variant="secondary" size="sm">Статистика ↗</ButtonLink>
      </div>
      <div className="my-8 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <button onClick={() => setTab("action")} className="grid grid-cols-3 items-center divide-x divide-line rounded-3xl bg-surface py-6 shadow-[var(--shadow-paper)] transition hover:brightness-95">
          {([["Новые запросы", s?.newRequests], ["К передаче", s?.waitingHandover], ["Торг", s?.offers]] as const).map(([title, n], i) => (
            <span key={title} className="flex h-full flex-col items-center justify-center gap-2 px-1 sm:flex-row sm:gap-4 sm:text-left [&>svg]:w-12 sm:[&>svg]:w-16">
              <LedgerMark index={i} />
              <span className="text-xs text-ink-2 sm:text-sm">
                <strong className="block text-3xl text-ink sm:text-4xl">{n == null ? "–" : <RollingNumber value={n} countUp />}</strong>
                {title}
              </span>
            </span>
          ))}
        </button>
        <nav aria-label="Отправка заказов" className="aizome aizome-fade-r relative flex items-center justify-between gap-3 rounded-3xl px-6 py-5">
          <div className="grid gap-2">
            <Link href="/sales/shipping" className="text-xl font-bold hover:underline">Отправления →</Link>
            <Link href="/settings#shipping" className="text-sm text-ink-2 hover:underline">Настроить доставку</Link>
          </div>
          <Furoshiki className="h-20 [--ink:#182a46]" cloth="#c53c42" />
        </nav>
      </div>

      <div className="mt-6 flex items-center gap-3">
        <div className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto py-1" role="group" aria-label="Показать только">
          {TABS.map(([key, label]) => (
            <Chip className="shrink-0" key={key} active={tab === key} onClick={() => toggle(key)}>
              {label}
            </Chip>
          ))}
          <ButtonLink href="/wardrobe" variant="ghost" size="sm" className="ml-auto">
            Мои вещи
          </ButtonLink>
        </div>
        {switcher}
      </div>

      {tab === "sold" && data?.soldTotal != null && data.items.length > 0 && <p className="mt-4 text-ink-2">Продано на <b className="tabular text-ink">{money.format(data.soldTotal)}</b></p>}

      <div className={grid ? "mt-6 grid grid-cols-2 gap-3 md:gap-5 @[700px]:grid-cols-3 @[1000px]:grid-cols-4 [&>*]:min-w-0 [&>*:not([data-tile])]:col-span-full" : "mt-6 grid grid-cols-1 gap-4 [&>*]:min-w-0"}>
        {error ? (
          <ErrorState message="Не удалось загрузить сделки" onRetry={() => mutate()} />
        ) : !data ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-32 rounded-2xl" />)
        ) : data.items.length === 0 && !(tab !== "sold" && offers.data?.items.length) ? (
          tab === "action" ? (
            <EmptyState art={<Daruma eyes={2} className="mb-2 h-36" />} title="Всё отвечено" />
          ) : (
            <EmptyState art={<Furoshiki className="mb-2 h-36" />} title="Сделок пока нет">
              <ButtonLink href="/sell">+ Добавить вещь</ButtonLink>
            </EmptyState>
          )
        ) : (
          <>
            {tab !== "sold" && offers.data?.items.map((o) => <OfferCard tile={grid} key={o.id} offer={o} onChange={() => (void offers.mutate(), void mutate())} />)}
            {deals.items.map((d) => (
              <DealCard tile={grid} ledger key={d.id} deal={d} onChange={() => mutate()} />
            ))}
            {deals.hasMore && (
              <Button variant="secondary" onClick={() => void deals.loadMore()} disabled={deals.busy} className="self-center">
                {deals.busy ? "Загружаем…" : "Показать ещё"}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
