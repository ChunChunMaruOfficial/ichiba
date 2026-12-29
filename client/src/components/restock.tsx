"use client";
import { useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { api } from "@/lib/api";
import { useSession } from "./session";
import { Button, IconBell, ErrorState } from "./ui";

type Watch = { missing: string[]; mine: string[] };
export function Restock({ id, sold }: { id: string; sold: boolean }) {
  const { requireAuth, me } = useSession();
  const path = "/restock/" + id;
  const { data, mutate, error } = useSWR<Watch>(path + "?viewer=" + (me ? "member" : "guest"));
  const [choice, pick] = useState<string | null>(null);
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const sizes = data?.missing ?? [];
  const size = choice != null && sizes.includes(choice) ? choice : sizes.length === 1 ? sizes[0] : null;
  const on = size != null && data?.mine.includes(size);
  function toggle() {
    if (size == null) return;
    requireAuth(async () => {
      wait(true);
      say("");
      try {
        await api(path, { body: { size, on: !on } });
        await mutate();
        say(
          on ? "Уведомление отключено" : "Сообщим, как только вещь появится" + (size ? " в размере " + size : "") + ".",
        );
      } catch {
        say("Не удалось обновить подписку. Проверьте наличие ещё раз.");
        await mutate();
      } finally {
        wait(false);
      }
    });
  }
  if (!sold && !sizes.length) return null;
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <div className={sold ? "flex items-center justify-between gap-2" : ""}>
        <h3 className="flex shrink-0 items-center gap-1.5 text-sm font-semibold sm:text-base">
          <IconBell className="size-4 text-indigo" />
          {sold ? "Нет в наличии" : "Нет вашего размера?"}
        </h3>
        {sizes.some(Boolean) && (
          <div className={sold ? "flex min-w-0 flex-wrap justify-end gap-1" : "mt-3 flex flex-wrap gap-2"}>
            {sizes.map((s) => (
              <button
                key={s}
                aria-pressed={size === s}
                onClick={() => {
                  pick(s);
                  say("");
                }}
                className="min-h-9 min-w-9 rounded-xl border border-line px-2 text-sm font-semibold aria-pressed:bg-indigo aria-pressed:text-paper"
              >
                {s}
                {data?.mine.includes(s) ? " ✓" : ""}
              </button>
            ))}
          </div>
        )}
      </div>
      {!!sizes.length && (
        <Button
          className="mt-3 w-full"
          variant={on ? "secondary" : "primary"}
          disabled={busy || size == null}
          onClick={toggle}
        >
          {on ? "Отменить уведомление" : "Сообщить о поступлении"}
        </Button>
      )}
      {error && (
        <button onClick={() => void mutate()} className="mt-2 underline">
          Проверить наличие ещё раз
        </button>
      )}
      {message && (
        <p role="status" className="mt-2 text-sm text-ink-2">
          {message}
        </p>
      )}
    </section>
  );
}

type Stock = {
  id: string;
  title: string;
  left: number | null;
  sold: number;
  count: number;
  waiting: { size: string; count: number }[];
  days: number;
  turns: number | null;
  coverDays: number | null;
};
export function BrandStock({ days }: { days: number }) {
  const { data, error, mutate } = useSWR<Stock[]>("/stats/stock?days=" + days);
  const [mode, set] = useState(0);
  const [limit, more] = useState(6);
  if (error) return <ErrorState message="Не загрузились остатки" onRetry={() => mutate()} />;
  if (!data?.length) return null;
  const total = data.reduce((sum, i) => sum + i.count, 0);
  const rows =
    mode === 0
      ? data
      : mode === 1
        ? data.filter((i) => i.count)
        : mode === 2
          ? [...data].sort((a, b) => b.sold - a.sold)
          : data
              .filter((i) => i.coverDays != null && i.coverDays <= 7 && i.left)
              .sort((a, b) => a.coverDays! - b.coverDays!);
  return (
    <details open className="group mt-8 rounded-3xl bg-surface p-5 shadow-[var(--shadow-paper)] md:p-7">
      <summary className="cursor-pointer list-none rounded-lg focus-visible:outline-offset-4 [&::-webkit-details-marker]:hidden">
        <h2 className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 text-xl font-bold sm:text-2xl">
            Спрос и оборачиваемость
            <svg aria-hidden="true" className="size-5 shrink-0 text-indigo group-open:rotate-180 motion-safe:transition-transform" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
          <span className="flex items-center gap-2 rounded-full bg-indigo px-3 py-2 text-xs font-normal text-paper sm:px-4 sm:text-sm">
            <IconBell className="size-4" />
            Подписок на поступление · {total}
          </span>
        </h2>
      </summary>
      <div className="my-5 flex flex-wrap gap-2">
        {["Все вещи", "Ждут размер", "Лидеры продаж", "Хватит до недели"].map((t, i) => (
          <button
            key={t}
            aria-pressed={mode === i}
            onClick={() => {
              set(i);
              more(6);
            }}
            className="rounded-full border border-line px-3 py-2 text-sm aria-pressed:bg-indigo aria-pressed:text-paper"
          >
            {t}
          </button>
        ))}
      </div>
      {!rows.length && <p className="py-6 text-center text-muted">Пока нет таких вещей</p>}
      {rows.slice(0, limit).map((l) => (
        <div key={l.id} className="grid grid-cols-1 gap-4 border-t border-line py-5 [overflow-wrap:anywhere] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
          <div>
            <Link href={"/item/" + l.id} className="font-semibold hover:underline">
              {l.title} ↗
            </Link>
            {!!l.count && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-indigo">
                Ждут
                {l.waiting.map((w) => (
                  <span key={w.size} className="rounded-lg bg-indigo/10 px-2 py-1 font-semibold">
                    {w.size || "Вещь"} · {w.count}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-x-1 gap-y-3 text-center min-[400px]:grid-cols-4">
            {[
              ["Продано", l.sold],
              ["Остаток", l.left ?? "—"],
              ["Обороты", l.turns != null && l.days > 0 ? l.turns + "×" : "—"],
              ["Хватит", l.left === 0 ? "Нет" : l.coverDays == null ? "—" : "≈ " + l.coverDays + " дн."],
            ].map(([k, v]) => (
              <div key={k}>
                <div className="text-xs text-muted md:text-sm">{k}</div>
                <b className="text-base md:text-lg">{v}</b>
              </div>
            ))}
          </div>
        </div>
      ))}
      {rows.length > limit && (
        <button className="my-3 text-indigo" onClick={() => more(limit + 10)}>
          Показать ещё →
        </button>
      )}
      <details className="mt-3 text-sm text-ink-2">
        <summary className="cursor-pointer">Как считаем за {days} дн.</summary>
        <p className="mt-2">
          Продажи — завершённые заказы в штуках без пошива по меркам. Обороты — продажи за дни наблюдения, поделённые на
          средний остаток с учётом времени. Расчёт появится после суток учёта. Прогноз в днях основан на темпе продаж за
          выбранный период. Прочерк означает, что данных недостаточно.
        </p>
        <p className="mt-2">
          Подписки и остатки показаны на текущий момент. Один покупатель может ждать несколько размеров.
        </p>
      </details>
    </details>
  );
}
