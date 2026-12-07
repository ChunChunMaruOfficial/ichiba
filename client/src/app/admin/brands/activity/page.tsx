"use client";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Button, Chip, ErrorState } from "@/components/ui";

type Brand = { id: string; name: string; username: string; at: string | null; action: string | null; title: string | null };
const date = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Minsk" });

export default function BrandActivity() {
  const [order, setOrder] = useState<"recent" | "quiet">("recent");
  const [page, setPage] = useState(1);
  const { data, error, mutate } = useSWR<{ items: Brand[]; hasMore: boolean }>(
    `/admin/brand-activity?order=${order}&page=${page}`, { refreshInterval: 30000 });
  return <section className="grid gap-4">
    <h1 className="text-2xl font-bold">Активность брендов</h1>
    <div className="flex flex-wrap gap-2">
      {(["recent", "quiet"] as const).map(key => <Chip key={key} active={order === key}
        onClick={() => {setOrder(key); setPage(1);}}>
        {key === "recent" ? "Недавно активные" : "Давно без действий"}
      </Chip>)}
    </div>
    {error ? <ErrorState message="Не удалось загрузить бренды" onRetry={() => mutate()} /> :
      !data ? <p role="status">Загружаем…</p> : !data.items.length ? <p>Брендов на странице нет.</p> :
      <ul className="divide-y divide-line">{data.items.map(b => <li key={b.id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
        <Link href={`/u/${encodeURIComponent(b.username)}`}><strong>{b.name}</strong> <span className="text-muted">@{b.username}</span></Link>
        <span>{b.at ? <><time dateTime={b.at}>{date.format(new Date(b.at))}</time> · {b.action}{b.title && ` · ${b.title}`}</> : "Нет действий в журнале"}</span>
      </li>)}</ul>}
    <div className="flex gap-2">{page > 1 && <Button variant="secondary" onClick={() => setPage(page-1)}>Назад</Button>}
      {data?.hasMore && <Button variant="secondary" onClick={() => setPage(page+1)}>Дальше</Button>}</div>
  </section>;
}
