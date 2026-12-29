"use client";

import { BackHeading } from "@/components/back-heading";
import { BrandStock } from "@/components/restock";
import { Merchant, MetricMark } from "@/components/seller-art";
import { RollingNumber } from "@/components/live-count";
import { TitleWithKanji } from "@/components/sections";
import { Daruma } from "@/components/shop/daruma";
import clsx from "clsx";
import Link from "next/link";
import { useId, useState } from "react";
import useSWR from "swr";
import { RequireAuth } from "@/components/require-auth";
import { Bars, BumpButton } from "@/components/trust";
import { ButtonLink, Chip, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { plural } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import type { StatsOverview } from "@/lib/types";

export default function StatsPage() {
  return <RequireAuth reason="чтобы открыть статистику">{me => <Stats brand={!!me.isBrand} />}</RequireAuth>;
}

/** Change against the previous period of the same length. */
function Delta({ now, prev }: { now: number; prev: number }) {
  if (now === prev) return null;
  if (!prev) return <span className="text-xs font-medium text-ok">новое</span>;
  const pct = Math.round(((now - prev) / prev) * 100);
  return <span className={clsx("tabular text-xs font-medium", pct > 0 ? "text-ok" : pct < 0 ? "text-danger" : "text-muted")}>{pct > 0 ? `+${pct}%` : `${pct}%`}</span>;
}

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });

function Stats({ brand }: { brand: boolean }) {
  const money = useMoney();
  const [line, setLine] = useState(true);
  const [days, setDays] = useState<7 | 30>(7);
  const { data, error, mutate } = useSWR<StatsOverview>(`/stats/overview?days=${days}`);

  if (error) return <ErrorState message="Не удалось загрузить статистику" onRetry={() => mutate()} />;

  const funnelMax = Math.max(1, ...(data?.funnel.map(stage => stage.value) ?? []));
  return (
    <div className="page-standard py-6 md:py-10">
      <BackHeading href="/sales" label="Продажи" action={
        <div className="flex items-center gap-2" role="group" aria-label="Период">
          <label className="relative flex h-11 items-center gap-1 rounded-full px-1 text-sm font-semibold text-indigo focus-within:ring-2 sm:hidden">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
              <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18" />
            </svg>
            {days}
            <select aria-label="Период в днях" value={days} onChange={e => setDays(e.target.value === "7" ? 7 : 30)} className="absolute inset-0 size-full opacity-0">
              <option value="7">7 дней</option>
              <option value="30">30 дней</option>
            </select>
          </label>
          {([7, 30] as const).map((d) => (
            <Chip className="max-sm:hidden!" key={d} active={days === d} onClick={() => setDays(d)}>
              {d} дней
            </Chip>
          ))}
        </div>
      }>
        <TitleWithKanji kanji="統計">
          <h1 className="rise text-[clamp(1.25rem,6.6vw,1.875rem)] font-bold tracking-tight md:text-4xl">Статистика</h1>
        </TitleWithKanji>
      </BackHeading>

      {!data ? (
        <div className="mt-6 grid gap-4">
          <Skeleton className="h-28 rounded-3xl" />
          <Skeleton className="h-56 rounded-3xl" />
        </div>
      ) : !data.listings.length ? (
        <EmptyState art={<Daruma eyes={1} className="mb-2 h-36" />} title="Пока нечего считать" hint="Статистика появится, когда вы выставите первую вещь">
          <ButtonLink href="/sell">Выставить вещь</ButtonLink>
        </EmptyState>
      ) : (
        <>
          <div className="mt-7 grid gap-x-5 gap-y-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            <section className="aizome aizome-fade-r relative flex min-w-0 flex-col justify-center overflow-hidden rounded-3xl p-5 md:p-7">
              <h2 className="text-base text-ink-2">Выручка за {days} дней</h2>
              <p className="mt-2 max-w-[62%] break-words text-3xl font-bold tracking-tight md:text-4xl">
                <RollingNumber value={data.totals.revenue} format={money.format} countUp />
              </p>
              <Merchant className="absolute right-2 bottom-[38%] w-[38%] max-h-[60%]" />
              <div className="mt-5 flex flex-wrap items-center gap-x-3 border-t border-line pt-4">
                <span className="text-sm text-ink-2">Предыдущие {days} дней</span>
                <b>{money.format(data.previous.revenue)}</b>
                <span className="[&>span]:text-ink!"><Delta now={data.totals.revenue} prev={data.previous.revenue} /></span>
              </div>
            </section>
            <dl className="grid grid-cols-2 gap-y-7 rounded-3xl bg-surface p-5 shadow-[var(--shadow-paper)] sm:grid-cols-3 md:p-7">
              {([
                ["Просмотры", "views"], ["В избранное", "favorites"], ["В корзину", "carts"],
                ["Обращения", "contacts"], ["Запросы", "requests"], ["Продажи", "sales"],
              ] as const).map(([label, key]) => (
                <div key={key} className="relative min-w-0 pl-3 odd:max-sm:pl-0 even:max-sm:border-l border-line sm:[&:nth-child(3n+1)]:pl-0 sm:[&:not(:nth-child(3n+1))]:border-l">
                  <dt className="text-sm text-ink-2">
                    {label}
                    <span className="pointer-events-none absolute right-1 top-6 w-8 sm:right-2 sm:w-10 xl:top-1 xl:w-14">
                      <MetricMark metric={key} />
                    </span>
                  </dt>
                  <dd className="flex flex-wrap items-baseline gap-x-2 pr-10 text-2xl font-bold sm:pr-12 xl:pr-16">
                    <RollingNumber value={data.totals[key]} countUp />
                    <Delta now={data.totals[key]} prev={data.previous[key]} />
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section className="min-w-0 rounded-3xl bg-surface p-5 shadow-[var(--shadow-paper)] md:p-7">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-bold">Просмотры по дням</h2>
                <div role="group" aria-label="Вид графика" className="flex shrink-0 rounded-full bg-ink/5 p-0.5">
                  {(["Столбцы", "Ломаная"] as const).map((label, i) => (
                    <button key={label} type="button" title={label} aria-label={label}
                      aria-pressed={line === (i === 1)} onClick={() => setLine(i === 1)}
                      className="grid h-9 w-10 place-items-center rounded-full text-ink-2 transition-colors aria-pressed:bg-indigo aria-pressed:text-white">
                      <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                        <path strokeWidth={i ? 2 : 3} d={i ? "M3 18 9 9 14 13 21 5" : "M5 19V12 M12 19V5 M19 19V9"} />
                      </svg>
                    </button>
                  ))}
                </div>
              </div>
              {line ? <ViewsLine series={data.series} /> : (
                <Bars values={data.series.map((d) => d.views)} labels={data.series.map((d) => dayLabel(d.day))} height={184} className="mt-4" title="Просмотры по дням" />
              )}
              {!!data.series.length && <div className="mt-2 flex justify-between text-xs text-muted">
                <span>{dayLabel(data.series[0].day)}</span>
                <span>{dayLabel(data.series.at(-1)!.day)}</span>
              </div>}
              <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-line pt-5">
                <div><dt className="text-sm text-ink-2">Чаты</dt><dd className="text-2xl font-bold">{data.totals.chats}</dd></div>
                <div><dt className="text-sm text-ink-2">Предложения цены</dt><dd className="text-2xl font-bold">{data.totals.offers}</dd></div>
              </dl>
            </section>

            {brand ? <Journey days={days} /> : (
            <section className="rounded-3xl bg-surface p-5">
              <h2 className="text-xl font-bold">Воронка</h2>
              <ol className="mt-4 flex flex-col gap-3">
                {data.funnel.map((f, i) => {
                  const width = f.value > 0 ? Math.min(100, Math.max(2, 100 * f.value / funnelMax)) : 0;
                  // Share of all views (the stages aren't strictly nested: one viewer may write and also buy).
                  const share = i > 0 && data.funnel[0].value ? (f.value / data.funnel[0].value) * 100 : null;
                  return (
                    <li key={f.key}>
                      <div className="flex items-baseline justify-between text-sm">
                        <span>{f.label}</span>
                        <span className="tabular font-semibold">
                          {f.value}
                          {share != null && <span className="ml-2 text-xs font-normal text-muted">{share < 1 && share > 0 ? share.toFixed(1) : Math.round(share)}% просмотров</span>}
                        </span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-ink/5">
                        <div className="h-full rounded-full bg-ink/80 transition-[width] duration-300" style={{ width: `${width}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
            )}
          </div>

          {brand && <BrandStock days={days} />}
          {data.tips.length > 0 && (
            <section className="mt-8 rounded-3xl bg-surface p-5">
              <h2 className="font-semibold">Что можно улучшить</h2>
              <ul className="mt-3 flex flex-col gap-2 text-sm">
                {data.tips.map((t, i) => (
                  <li key={i}>
                    <Link href={`/item/${t.listingId}`} className="font-medium underline underline-offset-4">
                      {t.title}
                    </Link>
                    : {t.text}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-8">
            <h2 className="mb-4 text-xl font-bold">
              Вещи <span className="font-normal text-muted">· за {days} {plural(days, "день", "дня", "дней")}</span>
            </h2>
            <ul className="divide-y divide-line rounded-3xl bg-surface px-3 shadow-[var(--shadow-paper)] md:px-5">
              {data.listings.map((r) => (
                <li key={r.listing.id} className="grid grid-cols-[56px_minmax(0,1fr)] gap-3 px-3 py-4 md:grid-cols-[56px_minmax(0,1fr)_auto_auto] md:items-center">
                  <Link href={`/item/${r.listing.id}`} className="row-span-2 overflow-hidden rounded-lg bg-skeleton md:row-span-1" style={{ aspectRatio: "4 / 5" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {r.listing.cover && <img src={r.listing.cover.urls.s} alt="" className="size-full object-contain" />}
                  </Link>
                  <div className="min-w-0">
                    <Link href={`/item/${r.listing.id}`} className="block truncate font-medium hover:underline">
                      {r.listing.title}
                    </Link>
                    <p className="text-sm text-ink-2">
                      {money.format(r.listing.price)}
                      {r.listing.status !== "PUBLISHED" && <span className="ml-2 text-muted">{{ RESERVED: "в сделке", HIDDEN: "скрыта", SOLD: "продана" }[r.listing.status as "RESERVED"] ?? ""}</span>}
                    </p>
                    {r.tips[0] && <p className="mt-0.5 text-xs text-ink-2">💡 {r.tips[0]}</p>}
                  </div>
                  <dl className="tabular flex flex-wrap gap-x-3 gap-y-1 text-center text-sm md:gap-x-4 md:px-4">
                    {(
                      [
                        ["просм.", r.period.views],
                        ["♡", r.period.favorites],
                        ["чаты", r.period.chats + r.period.offers],
                        ["запр.", r.period.requests],
                      ] as const
                    ).map(([k, v]) => (
                      <div key={k}>
                        <dd className="font-semibold">{v}</dd>
                        <dt className="text-[11px] text-muted">{k}</dt>
                      </div>
                    ))}
                  </dl>
                  <div className="col-span-2 md:col-span-1">{r.bump && <BumpButton listingId={r.listing.id} bump={r.bump} size="sm" onDone={() => mutate()} />}</div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

type JourneyStats = {
  views: number | null; carts: number | null; favorites: number | null; checkouts: number | null;
  requests: number; accepted: number; completed: number; cancelled: number;
  average: number | null; buyers: number; repeat: number; bundles: number;
};

function Journey({ days }: { days: 7 | 30 }) {
  const money = useMoney();
  const { data, error, mutate } = useSWR<JourneyStats>("/stats/journey?days=" + days);
  return (
    <section id="journey" className="min-w-0 rounded-3xl bg-surface p-5">
      <h2 className="mb-4 text-xl font-bold">Путь покупателя</h2>
      {error ? <button onClick={() => void mutate()}>Не удалось загрузить. Повторить</button> : !data ? <Skeleton className="h-48 rounded-2xl" /> : <>
        <dl className="grid grid-cols-2 gap-3">
          {Object.entries({"В корзину": data.carts, "Начали оформление": data.checkouts}).map(([name,count]) =>
            <div key={name}><dt className="text-sm text-ink-2">{name}</dt><dd className="tabular text-2xl font-bold">{count ?? 0}</dd></div>)}
        </dl>
        <p className="mt-2 text-xs text-muted">Учитываются повторные действия.</p>
        <div className="my-6 space-y-5 border-y border-line py-6">
          {Object.entries({"Получено заказов": data.requests, "Подтверждено": data.accepted, "Завершено": data.completed}).map(([name,n]) =>
            <div key={name}>
              <div className="mb-1 flex justify-between text-sm"><span>{name}</span><b className="tabular">{n}</b></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-ink/10"><div className="h-full rounded-full bg-indigo" style={{width: (100*n/(data.requests || 1))+"%"}} /></div>
            </div>)}
          <p className="text-sm text-ink-2">{data.requests ? "Завершено " + Math.round(100*data.completed/data.requests) + "% заказов · отменено или отклонено " + data.cancelled : "За этот период заказов пока нет."}</p>
        </div>
        {data.completed > 0 && <dl className="space-y-2 text-sm">
          {Object.entries({"Средний чек": money.format(Math.round(data.average ?? 0)), "Продажи со скидкой за комплект":data.bundles,
            "Купили повторно за период": data.repeat+" из "+data.buyers}).map(([name,value]) =>
              <div key={name} className="flex justify-between gap-3"><dt>{name}</dt><dd className="shrink-0 font-semibold">{value}</dd></div>)}
        </dl>}
      </>}
    </section>
  );
}

function ViewsLine({ series }: { series: { day: string; views: number }[] }) {
  const id = useId();
  const max = Math.max(1, ...series.map(d => d.views));
  const points = series.map(({ day, views }, i) => ({
    x: (i + 0.5) * 100 / series.length,
    y: 170 - 146 * views / max,
    label: dayLabel(day) + " · " + views,
    views,
  }));
  if (!points.length) return null;
  const line = points.map(p => p.x + "," + p.y).join(" ");
  return (
    <svg role="img" aria-label={"Просмотры по дням: " + points.map(p => p.label).join(", ")} className="mt-4 h-[184px] w-full text-indigo">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".23" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[30, 65, 100, 135, 170].map(y =>
        <line key={y} x2="100%" y1={y} y2={y} stroke="currentColor" strokeDasharray="3 5" opacity=".2" />)}
      <svg viewBox="0 0 100 184" preserveAspectRatio="none">
        <polygon points={`${points[0].x},184 ${line} ${points.at(-1)!.x},184`} fill={`url(#${id})`} />
        <polyline points={line} fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {points.map(p => (
        <g key={p.x}>
          <circle cx={p.x + "%"} cy={p.y} r={points.length > 7 ? 3 : 4} fill="var(--surface)" stroke="currentColor" strokeWidth="2">
            <title>{p.label}</title>
          </circle>
          {points.length <= 7 && <text x={p.x + "%"} y={p.y - 12} fill="currentColor" fontSize="13" textAnchor="middle">{p.views}</text>}
        </g>
      ))}
    </svg>
  );
}