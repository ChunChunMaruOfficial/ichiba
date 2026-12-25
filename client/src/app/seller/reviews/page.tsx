"use client";

import Link from "next/link";
import { useState } from "react";
import useSWRInfinite from "swr/infinite";
import { api } from "@/lib/api";
import type { Review } from "@/lib/types";
import { ReviewCard } from "@/components/reviews";
import { useSession } from "@/components/session";
import { Stars } from "@/components/trust";
import { Button, Chip, EmptyState, ErrorState, IconChevronLeft, Skeleton } from "@/components/ui";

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
    <section className="mx-auto w-full max-w-4xl px-4 py-6 md:px-6 md:py-10">
      {me && (
        <Link href={`/u/${me.username}`} className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
          <IconChevronLeft className="size-4" /> Мой гардероб
        </Link>
      )}
      <h1 className="mb-6 mt-3 text-3xl font-semibold md:text-4xl">Отзывы покупателей</h1>
      {me ? <Inbox key={me.id} sellerId={me.id} /> : loading ? <Loading /> : (
        <EmptyState title="Войдите, чтобы увидеть отзывы о ваших вещах" kanji="評">
          <Button onClick={() => openAuth()}>Войти</Button>
        </EmptyState>
      )}
    </section>
  );
}

function Inbox({ sellerId }: { sellerId: string }) {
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
    <div className="grid min-w-0 gap-5">
      {first && first.avg != null && (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl bg-surface p-5 shadow-[var(--shadow-paper)]">
          <div className="flex items-center gap-3">
            <strong className="tabular text-4xl">{first.avg.toFixed(1)}</strong>
            <div><Stars value={first.avg} size="sm" /><p className="text-sm text-muted">Средняя оценка</p></div>
          </div>
          {metric && <>
            <div><b className="tabular text-xl">{Math.round(metric.responseRate * 100)}%</b><p className="text-sm text-muted">Ответы за 30 дней</p></div>
            {metric.avgHours != null && <div><b className="tabular text-xl">{metric.avgHours.toFixed(1)} ч</b><p className="text-sm text-muted">Среднее время ответа</p></div>}
          </>}
        </div>
      )}
      <div role="group" aria-label="Фильтры отзывов" className="flex flex-wrap gap-2">
        {filters.map(([key, title]) => (
          <Chip key={key} active={filter === key} onClick={() => setFilter(key)}>
            {title}{key === filter && first ? ` · ${first.total}` : ""}
          </Chip>
        ))}
      </div>
      {error && <ErrorState message="Не удалось загрузить отзывы" onRetry={() => void mutate()} />}
      {!first && !error && <Loading />}
      {first && !reviews.length && !error && (
        <EmptyState kanji="評" title={filter === "all" ? "Пока нет отзывов" : "Нет отзывов по этому фильтру"}>
          {filter !== "all" && <Button variant="secondary" onClick={() => setFilter("all")}>Все отзывы</Button>}
        </EmptyState>
      )}
      {reviews.length > 0 && (
        <ul className="grid min-w-0 gap-4 [overflow-wrap:anywhere]">
          {reviews.map(review => <ReviewCard key={review.id} review={review} onChange={() => void mutate()} />)}
        </ul>
      )}
      {first && !error && data && data.length * 20 < first.total && (
        <Button variant="secondary" className="justify-self-center" loading={isValidating && size > data.length} onClick={() => void setSize(size + 1)}>Показать ещё</Button>
      )}
      <Link href="/settings#telegram" className="w-fit text-sm text-ink-2 underline underline-offset-4">Настроить уведомления в Telegram</Link>
    </div>
  );
}
