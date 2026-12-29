"use client";
import { BackHeading } from "@/components/back-heading";
import { usePageView } from "@/components/page-view";

import Link from "next/link";
import { useState } from "react";
import useSWRInfinite from "swr/infinite";
import { api } from "@/lib/api";
import type { Review } from "@/lib/types";
import { ReviewCard } from "@/components/reviews";
import { useSession } from "@/components/session";
import { BuyerRating, LedgerMark } from "@/components/seller-art";
import { Stars } from "@/components/trust";
import { Button, Chip, EmptyState, ErrorState, Skeleton } from "@/components/ui";

const filters = [
  ["all", "Все"],
  ["unanswered", "Без ответа"],
  ["low", "1–2 звезды"],
  ["dispute", "Споры"],
] as const;
type Filter = (typeof filters)[number][0];
type PageData = {
  items: Review[];
  total: number;
  avg: number | null;
  metric: { responseRate: number; avgHours: number | null } | null;
};

function Loading() {
  return (
    <div role="status" aria-label="Загружаем отзывы" className="grid gap-4">
      <Skeleton className="h-28 rounded-2xl" />
      <Skeleton className="h-44 rounded-2xl" />
    </div>
  );
}

export default function Page() {
  const { me, loading, openAuth } = useSession();
  return (
    <section className="page-standard @container py-6 md:py-10">
      <div className="mb-8">
        {me ? (
          <BackHeading href="/wardrobe" label="Мой гардероб">
            <h1 className="text-2xl font-bold tracking-tight md:text-4xl">Отзывы покупателей</h1>
          </BackHeading>
        ) : <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Отзывы покупателей</h1>}
      </div>
      {me ? <Inbox key={me.id} sellerId={me.id} /> : loading ? <Loading /> : (
        <EmptyState title="Войдите, чтобы увидеть отзывы о ваших вещах" kanji="評">
          <Button onClick={() => openAuth()}>Войти</Button>
        </EmptyState>
      )}
    </section>
  );
}

function Inbox({ sellerId }: { sellerId: string }) {
  const { grid, switcher } = usePageView("reviews");
  const [filter, setFilter] = useState<Filter>("all");
  const { data, error, setSize, size, mutate, isValidating } = useSWRInfinite<PageData>(
    (index, prev: PageData | null) => prev && index * 20 >= prev.total
      ? null
      : [sellerId, `/seller/reviews?filter=${filter}&page=${index + 1}`] as const,
    ([, path]: readonly [string, string]) => api<PageData>(path),
    { keepPreviousData: false },
  );
  const first = data?.[0];
  const reviews = [...new Map(data?.flatMap(page => page.items.map(review => [review.id, review] as const))).values()];
  const metric = first?.metric;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      {first && first.avg != null && (
        <div className={metric ? "grid grid-cols-1 gap-5 lg:grid-cols-[2fr_3fr]" : ""}>
          <div className="aizome aizome-fade-r relative flex items-center justify-between rounded-3xl px-7 py-5">
            <div>
              <p className="text-sm text-ink-2">Средняя оценка</p>
              <strong className="tabular my-1 block text-5xl">{first.avg.toFixed(1).replace(".", ",")}</strong>
              <Stars value={first.avg} className="[--amber:#f5ce80]" />
            </div>
            <BuyerRating />
          </div>
          {metric && (
            <div className="flex items-center divide-x divide-line rounded-3xl bg-surface py-6 shadow-[var(--shadow-paper)]">
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-2 text-center sm:flex-row sm:text-left [&>svg]:w-14">
                <LedgerMark index={0} />
                <div><b className="tabular text-3xl">{Math.round(metric.responseRate * 100)}%</b><p className="text-sm text-ink-2">Ответы за 30 дней</p></div>
              </div>
              {metric.avgHours != null && (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 px-2 text-center sm:flex-row sm:text-left">
                  <svg aria-hidden viewBox="0 0 76 64" className="w-14 shrink-0" fill="none" stroke="var(--indigo)" strokeWidth="2" strokeLinecap="round">
                    <circle cx="50" cy="22" r="19" fill="var(--shu)" stroke="none" opacity=".86" />
                    <path d="M32 8h10m-5 0v6m18 4 4-4M5 28h10M1 35h9M5 42h10" />
                    <circle cx="37" cy="36" r="22" fill="var(--surface)" />
                    <path d="M37 19v3m0 28v3m-17-17h3m28 0h3m-17-10v10l8 5" />
                    <circle cx="37" cy="36" r="2" fill="var(--shu)" stroke="none" />
                  </svg>
                  <div><b className="tabular text-3xl">{metric.avgHours.toFixed(1).replace(".", ",")} ч</b><p className="text-sm text-ink-2">Среднее время ответа</p></div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <div className="flex items-center gap-3">
        <div role="group" aria-label="Фильтры отзывов" className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
          {filters.map(([key, title]) => (
            <Chip className="shrink-0" key={key} active={filter === key} onClick={() => setFilter(key)}>
              {title}{key === filter && first ? ` · ${first.total}` : ""}
            </Chip>
          ))}
        </div>
        {switcher}
      </div>
      {error && <ErrorState message="Не удалось загрузить отзывы" onRetry={() => void mutate()} />}
      {!first && !error && <Loading />}
      {first && !reviews.length && !error && (
        <EmptyState kanji="評" title={filter === "all" ? "Пока нет отзывов" : "Нет отзывов по этому фильтру"}>
          {filter !== "all" && <Button variant="secondary" onClick={() => setFilter("all")}>Все отзывы</Button>}
        </EmptyState>
      )}
      {reviews.length > 0 && (
        <ul className={grid ? "grid min-w-0 grid-cols-2 gap-3 [overflow-wrap:anywhere] md:gap-5 @[700px]:grid-cols-3 @[1000px]:grid-cols-4" : "grid min-w-0 gap-3 [overflow-wrap:anywhere]"}>
          {reviews.map(review => <ReviewCard tile={grid} inbox key={review.id} review={review} onChange={() => void mutate()} />)}
        </ul>
      )}
      {first && !error && data && data.length * 20 < first.total && (
        <Button variant="secondary" className="justify-self-center" loading={isValidating && size > data.length} onClick={() => void setSize(size + 1)}>Показать ещё</Button>
      )}
      <Link href="/settings#telegram" className="w-fit text-sm text-ink-2 underline underline-offset-4">Настроить уведомления в Telegram</Link>
    </div>
  );
}
