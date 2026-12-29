"use client";
import layout from "./seller-layout.module.css";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { carriers, type Recipient } from "./shipping";
import { KanjiLabel } from "./sections";

import { HeadingAction, Skeleton } from "./ui";

const stages = [
  ["WAITING_HANDOVER", "К отправке"],
  ["IN_TRANSIT", "В пути"],
  ["RETURNS", "Возвраты"],
] as const;
type Stage = typeof stages[number][0];

type Shipment = {
  id: string; number: number; recipient: Recipient | null; trackingNumber: string | null;
  items: { listing: { title: string } }[];
};
type Result = { rows: Shipment[]; totals: Record<string, number> };

export function ShippingOverview({ userId }: { userId: string }) {
  const [stage, select] = useState<Stage>("WAITING_HANDOVER");
  const { data, error, mutate, isLoading } = useSWR<Result>(
    ["/shipping/desk/search", userId, { tab: stage, search: "" }],
    () => api<Result>("/shipping/desk/search", { body: { tab: stage, search: "" } }),
    { keepPreviousData: true },
  );
  const totals = data?.totals;
  const visibleStages = stages.filter(([key]) => (totals?.[key] ?? 0) > 0);
  const first = visibleStages[0]?.[0];
  if (!error && !first) return null;
  if (!isLoading && !error && first && !visibleStages.some(([key]) => key === stage)) {
    select(first);
    return null;
  }
  return (
    <section className={layout.shipping}>
      <div className={layout.shippingTitle}>
        <h2 className="flex items-center gap-3 text-xl font-bold md:text-3xl"><KanjiLabel kanji="送り" />Доставки</h2>
        <div role="group" aria-label="Статус доставки" className={layout.filters}>
          {visibleStages.map(([key, label]) => (
            <button key={key} aria-pressed={stage === key} onClick={() => select(key)}>
              {label} <b>{data?.totals[key] ?? "–"}</b>
            </button>
          ))}
        </div>
        <HeadingAction className="ml-auto" href="/settings#shipping" icon="shipping" label="Настройки доставки" />
      </div>
      {error ? <button className="mt-4 underline" onClick={() => void mutate()}>Загрузить доставки ещё раз</button>
        : isLoading || !data ? <Skeleton className="h-36 rounded-2xl" />
        : !data.rows.length ? <p className="py-5 text-center text-muted">{stage === "RETURNS" ? "Возвратов нет" : stage === "IN_TRANSIT" ? "Сейчас нет посылок в пути" : "Нет посылок к отправке"}</p>
        : <div className={layout.parcels}>
          {data.rows.slice(0, 3).map(row => stage !== "WAITING_HANDOVER" ? (
            <Truck key={row.id} row={row} returning={stage === "RETURNS"} />
          ) : (
            <Link key={row.id} href={`/shipping/${encodeURIComponent(row.id)}`} className={layout.ticket}>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-ink-2">№{row.number} · {row.recipient ? carriers[row.recipient.carrier] : "Доставка"}</p>
                  <p className="truncate text-2xl font-bold">{row.recipient?.city || "Адрес в заказе"}</p>
                  <p className="truncate text-sm">{row.items[0]?.listing.title ?? "Заказ"}{row.items.length > 1 && ` +${row.items.length - 1}`}</p>
                </div>
                <Stamp carrier={row.recipient?.carrier} />
              </div>
              <div className={layout.tear}>
                <span className="truncate">{row.trackingNumber || "Подготовить отправку"}</span>
                <span aria-hidden>↗</span>
              </div>
            </Link>
          ))}
        </div>}
    </section>
  );
}

function Stamp({ carrier }: { carrier?: Recipient["carrier"] }) {
  const wave = carrier === "CDEK";
  const flower = carrier === "BELPOST";
  return (
    <svg aria-hidden="true" viewBox="0 0 114 79" className={layout.stamp} fill="none"
      style={{ color: wave ? "var(--indigo)" : flower ? "var(--shu)" : "#397663" }}>
      <g transform="rotate(7 75 39)">
        <path d="M47 8h56v61H47z" stroke="currentColor" strokeWidth="5" strokeDasharray="3 2" />
        <path d="M50 11h50v55H50z" fill="currentColor" />
        <g stroke="var(--surface)" strokeWidth="1.4">
          <path d="M54 15h42v47H54z" />
          {flower ? <g transform="translate(75 38)">
            {[0,72,144,216,288].map(a => <path key={a} transform={`rotate(${a})`} d="M0-2Q-11-13-3-18L0-15 3-18Q11-13 0-2Z" fill="var(--surface)" />)}
            <circle r="4" fill="currentColor" />
          </g> : wave ? <>
            <circle cx="82" cy="28" r="7" fill="var(--surface)" />
            {[0,5,10,15].map(y => <path key={y} transform={`translate(0 ${y})`} d="M54 42q7-7 14 0t14 0t14 0" />)}
          </> : <>
            <circle cx="65" cy="27" r="6" fill="var(--surface)" />
            <path d="M54 53 77 25 96 51M68 36l5 2 4-3 4 3 5-1M54 56h42" />
          </>}
        </g>
      </g>
      <g stroke="var(--ink)" opacity=".48" strokeWidth="1.25" transform="rotate(-12 40 47)">
        <circle cx="42" cy="47" r="22" /><circle cx="42" cy="47" r="18" strokeDasharray="2 2" />
        {[41,46,51].map(y => <path key={y} d={`M1 ${y}q8-5 16 0t16 0t16 0t16 0`} />)}
      </g>
    </svg>
  );
}
function Truck({ row, returning }: { row: Shipment; returning: boolean }) {
  return (
    <Link href={`/shipping/${encodeURIComponent(row.id)}`} className={layout.truck}
      data-returning={returning} data-carrier={row.recipient?.carrier}>
      <div className={layout.trailer}>
        <div className="flex items-center gap-2 text-sm text-ink-2">
          <span>№{row.number}</span>
          <span className="ml-auto truncate font-semibold">{row.recipient ? carriers[row.recipient.carrier] : "Доставка"}</span>
        </div>
        <p className="truncate text-xl font-bold">{row.recipient?.city || "Адрес в заказе"}</p>
        <p className="truncate text-sm">{row.items[0]?.listing.title ?? "Заказ"}{row.items.length > 1 && ` +${row.items.length - 1}`}</p>
        <p className="mt-1 flex items-center gap-2 border-t border-dashed border-line-strong pt-1 text-xs font-semibold tracking-wide">
          <span className="truncate">{row.trackingNumber || "Открыть отправление"}</span><span className="ml-auto" aria-hidden>↗</span>
        </p>
      </div>
      <svg className={layout.cab} aria-hidden viewBox="0 0 108 124" fill="none" stroke="#19293e" strokeWidth="2.6" strokeLinejoin="round">
        <path d="M6 109V7q0-4 5-4h12q24 0 41 24l18 37 12 7v35Z" fill="var(--paint)" />
        <path d="M10 27h55M15 73v25h35V35H15v26" stroke="#fff5db" strokeOpacity=".65" strokeWidth="1.6" />
        <path d="M19 35h30v27H19ZM56 35h9l13 27H56Z" fill="#b7d3df" />
        <path d="m22 53 14-15m-7 18 15-16m16 7 5-6" stroke="#fff8ea" strokeWidth="3" />
        <path d="M19 69h9m45 4h19M75 80h18" strokeLinecap="round" />
        <path d="M85 84h10v9H85Z" fill="#ffd77a" />
        <path d="M4 99h94v11H4Z" fill="#52627a" />
        <path d="M76 98h25v9H76Z" fill="#eee0c8" />
        <path d="M28 110a23 23 0 0 1 46 0" fill="#19293e" />
        <circle cx="51" cy="107" r="16" fill="#24334a" />
        <circle cx="51" cy="107" r="9" fill="#e9e5d9" />
        <circle cx="51" cy="107" r="3" fill="#19293e" />
        <path d="M16 15h14m4 0h9" stroke="#fff5db" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <span className={layout.axle} aria-hidden />
    </Link>
  );
}
