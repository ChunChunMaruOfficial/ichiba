"use client";
import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ErrorState, Spinner } from "@/components/ui";

type Counts = { total: number; empty: number; opened: number; yes: number; answers: number };
type Row = Counts & { term: string; product: string | null; title: string | null; hits: number };
const pct = (n: number, d: number) =>
  d ? new Intl.NumberFormat("ru-RU", { style: "percent", maximumFractionDigits: 1 }).format(n / d) : "—";
const num = (n: number) => n.toLocaleString("ru-RU");
const modes = ["Частые", "Без выдачи", "Без перехода", "Ответили «нет»"];
const score = (r: Row, i: number) => [r.total, r.empty, r.total - r.empty - r.opened, r.answers - r.yes][i];

function Strip({ r }: { r: Counts }) {
  return (
    <div aria-hidden className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-line">
      {r.total > 0 &&
        [r.opened, r.total - r.opened - r.empty, r.empty].map((v, i) => (
          <span
            key={i}
            className={["bg-indigo", "bg-[#afa28b]", "bg-shu"][i]}
            style={{ width: (100 * v) / r.total + "%" }}
          />
        ))}
    </div>
  );
}

export default function DemandPage() {
  const [days, period] = useState("30"),
    [zone, market] = useState(""),
    [mode, sort] = useState(0),
    [filter, search] = useState(""),
    [limit, more] = useState(15);
  const { data, error, mutate } = useSWR<{ summary: Counts; rows: Row[] }>(
    "/admin/demand?days=" + days + (zone ? "&market=" + zone : ""),
    { refreshInterval: 60000 },
  );
  const r = data?.summary;
  const rows = (data?.rows ?? [])
    .filter((x) => x.term.includes(filter.trim().toLowerCase().replaceAll("ё", "е")) && score(x, mode) > 0)
    .sort((a, b) => score(b, mode) - score(a, mode));
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-semibold tracking-tight">Спрос</h1>
        <div className="flex gap-2 text-sm">
          <select
            aria-label="Витрина"
            className="rounded-full border border-line bg-surface px-3 py-2"
            value={zone}
            onChange={(e) => market(e.target.value)}
          >
            <option value="">Все витрины</option>
            <option value="brands">Бренды</option>
            <option value="resale">Вторичка</option>
            <option value="all">Общий поиск</option>
          </select>
          <select
            aria-label="Период"
            className="rounded-full border border-line bg-surface px-3 py-2"
            value={days}
            onChange={(e) => period(e.target.value)}
          >
            {[7, 30, 90].map((d) => (
              <option key={d} value={d}>
                {d} дней
              </option>
            ))}
          </select>
        </div>
      </header>
      {error ? (
        <ErrorState message="Не удалось загрузить спрос" onRetry={() => mutate()} />
      ) : !r ? (
        <Spinner />
      ) : !r.total ? (
        <div className="rounded-3xl bg-surface px-5 py-16 text-center">
          За этот период ещё нет поисков с согласием на аналитику.
        </div>
      ) : (
        <>
          <section className="grid gap-4 lg:grid-cols-[1fr_1.55fr]">
            <div className="aizome relative overflow-hidden rounded-[26px] p-6 text-[#faf6ee]">
              <h2 className="text-xl font-semibold">Нашли то, что искали</h2>
              <p className="my-4 text-5xl font-semibold">{pct(r.yes, r.answers)}</p>
              <p>{r.answers ? num(r.yes) + " из " + num(r.answers) + " ответили «да»" : "Пока нет ответов"}</p>
              <p className="mt-1 text-sm opacity-80">Ответили в {pct(r.answers, r.total)} поисков</p>
            </div>
            <div className="rounded-[26px] bg-surface p-6">
              <h2 className="flex items-baseline justify-between text-xl font-semibold">
                Всего поисков <span className="text-3xl">{num(r.total)}</span>
              </h2>
              <Strip r={r} />
              {["Открыли вещь", "Есть выдача, без перехода", "Ничего не показано"].map((label, i) => {
                const n = [r.opened, r.total - r.opened - r.empty, r.empty][i];
                return (
                  <div key={label} className="mt-3 flex items-center gap-2 text-sm md:text-base">
                    <span className={"size-2 shrink-0 rounded-full " + ["bg-indigo", "bg-[#afa28b]", "bg-shu"][i]} />
                    {label}
                    <span className="ml-auto">{num(n)}</span>
                    <b className="min-w-16 text-right">{pct(n, r.total)}</b>
                  </div>
                );
              })}
            </div>
          </section>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <h2 className="text-2xl font-semibold">Что ищут</h2>
            <input
              type="search"
              aria-label="Найти запрос"
              placeholder="Найти запрос"
              value={filter}
              onChange={(e) => search(e.target.value)}
              className="w-full rounded-full border border-line bg-surface px-4 py-2 md:w-64"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {modes.map((m, i) => (
              <button
                key={m}
                aria-pressed={mode === i}
                onClick={() => {
                  sort(i);
                  more(15);
                }}
                className="rounded-full border border-line px-3 py-2 text-sm aria-pressed:bg-indigo aria-pressed:text-paper"
              >
                {m}
              </button>
            ))}
          </div>
          <div className="divide-y divide-line rounded-3xl bg-surface px-5 md:px-6">
            <div className="hidden grid-cols-[2fr_repeat(4,1fr)] gap-3 py-4 text-right text-sm text-muted lg:grid">
              <span className="text-left">Запрос и фильтры</span>
              <span>Поисков</span>
              <span>Без выдачи</span>
              <span>Открыли</span>
              <span>Нашли</span>
            </div>
            {!rows.length && (
              <p className="py-8 text-center text-muted">Нет совпадений. Запрос появится после трёх поисков.</p>
            )}
            {rows.slice(0, limit).map((x) => (
              <article
                key={x.term}
                className="grid grid-cols-4 items-start gap-3 py-5 lg:grid-cols-[2fr_repeat(4,1fr)]"
              >
                <div className="col-span-4 min-w-0 lg:col-span-1">
                  <h3 className="break-words text-lg font-semibold first-letter:uppercase">{x.term}</h3>
                  <Strip r={x} />
                </div>
                {[num(x.total), pct(x.empty, x.total), pct(x.opened, x.total), pct(x.yes, x.answers)].map((v, i) => (
                  <div key={i} className="text-sm lg:text-right lg:text-lg">
                    <small className="block text-muted lg:hidden">{["Поисков", "Пусто", "Открыли", "Нашли"][i]}</small>
                    <b>{v}</b>
                    <span className="block text-xs text-muted md:text-sm">
                      {["", num(x.empty), num(x.opened), x.answers ? x.yes + " из " + x.answers : "Нет ответов"][i]}
                    </span>
                  </div>
                ))}
                {x.product && x.title && (
                  <p className="col-span-full text-sm text-muted">
                    Чаще открывали первой ·{" "}
                    <Link href={"/item/" + x.product} className="text-indigo hover:underline">
                      {x.title} ↗
                    </Link>{" "}
                    · {x.hits}
                  </p>
                )}
              </article>
            ))}
          </div>
          {rows.length > limit && (
            <button className="text-indigo" onClick={() => more(limit + 15)}>
              Показать ещё →
            </button>
          )}
        </>
      )}
      <details className="text-sm text-ink-2">
        <summary className="cursor-pointer font-semibold">Как считаем спрос</summary>
        <p className="mt-3">
          «Нашли» — доля ответов «да» среди ответивших. Мнение остальных неизвестно. Переход в карточку показывает
          интерес, но сам по себе не подтверждает успех.
        </p>
        <p className="mt-2">
          Учитываем показанные результаты при согласии на аналитику. Одинаковые запросы в одной открытой вкладке
          объединяем на 30 минут. При переходах учитываем первую открытую вещь. Для поиска по фото учитываем только тип
          поиска и фильтры.
        </p>
        <p className="mt-2">
          Сводка включает все учтённые поиски. Ниже показываем до 500 частых запросов с тремя и более поисками.
          Сортировка по абсолютному числу случаев. «Общий поиск» означает поиск сразу на двух витринах.
        </p>
      </details>
    </div>
  );
}
