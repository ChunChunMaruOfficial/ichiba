"use client";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Button, Chip, ErrorState } from "@/components/ui";

type Brand = {
  id: string;
  name: string;
  username: string;
  at: string | null;
  action: string | null;
  title: string | null;
  webAt: string | null;
  botAt: string | null;
  webVisits: number;
  botVisits: number;
};
type Report = { items: Brand[]; hasMore: boolean; totalWeb: number; totalBot: number };
const date = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Minsk",
});

function Channel({ label, at, count }: { label: string; at: string | null; count: number }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-sm sm:block">
      <div className="flex items-baseline gap-2">
        <span className="text-ink-2">{label}</span>
        <strong className="tabular-nums">{count}</strong>
      </div>
      {at ? (
        <time dateTime={at} className="text-xs text-muted">
          {date.format(new Date(at))}
        </time>
      ) : (
        <span className="text-xs text-muted">Нет визитов</span>
      )}
    </div>
  );
}

export default function BrandActivity() {
  const [order, setOrder] = useState<"recent" | "quiet">("recent");
  const [page, setPage] = useState(1);
  const { data, error, mutate } = useSWR<Report>(`/admin/brand-activity?order=${order}&page=${page}`, {
    refreshInterval: 300000,
    dedupingInterval: 15000,
  });
  return (
    <section className="grid min-w-0 gap-4">
      <h1 className="text-2xl font-bold">Активность брендов</h1>
      {data && (
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
          <strong>Визиты за 30 дней · {data.totalWeb + data.totalBot}</strong>
          <span className="text-sm text-ink-2">Сайт · {data.totalWeb}</span>
          <span className="text-sm text-ink-2">Бот · {data.totalBot}</span>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {(["recent", "quiet"] as const).map((key) => (
          <Chip
            key={key}
            active={order === key}
            onClick={() => {
              setOrder(key);
              setPage(1);
            }}
          >
            {key === "recent" ? "Недавно заходили" : "Давно не заходили"}
          </Chip>
        ))}
      </div>
      <p className="text-xs text-muted">
        Под числом визитов — последнее посещение по Минску. Новый визит начинается после 30 минут бездействия. Сайт и
        Telegram с Pocket считаются отдельно.
      </p>
      {error ? (
        <ErrorState message="Не удалось загрузить бренды" onRetry={() => mutate()} />
      ) : !data ? (
        <p role="status">Загружаем…</p>
      ) : !data.items.length ? (
        <p>Брендов на странице нет.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {data.items.map((b) => (
            <li key={b.id} className="grid items-center gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_10rem_10rem]">
              <div className="min-w-0">
                <Link href={`/u/${encodeURIComponent(b.username)}`} className="break-words hover:underline">
                  <strong>{b.name}</strong> <span className="text-sm text-muted">@{b.username}</span>
                </Link>
                <span className="ml-2 text-sm tabular-nums text-ink-2">· Всего {b.webVisits + b.botVisits}</span>
                {b.at && (
                  <p className="mt-1 break-words text-xs text-muted">
                    {b.action || "Действие"}
                    {b.title && " · " + b.title} · <time dateTime={b.at}>{date.format(new Date(b.at))}</time>
                  </p>
                )}
              </div>
              <Channel label="Сайт" at={b.webAt} count={b.webVisits} />
              <Channel label="Бот" at={b.botAt} count={b.botVisits} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        {page > 1 && (
          <Button variant="secondary" onClick={() => setPage(page - 1)}>
            Назад
          </Button>
        )}
        {data?.hasMore && (
          <Button variant="secondary" onClick={() => setPage(page + 1)}>
            Дальше
          </Button>
        )}
      </div>
    </section>
  );
}
