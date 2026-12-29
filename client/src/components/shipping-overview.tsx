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
  ["WAITING_HANDOVER", "К отправке", "M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10 M7.5 5l9 4v4"],
  ["IN_TRANSIT", "В пути", "M5 17H2V5h12v12H9m5-9h4l4 5v4h-2m-4 0h-2 M5 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M16 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0 M15 13h6"],
  ["RETURNS", "Возвраты", "M9 4L3 10l6 6 M3 10h12a6 6 0 0 1 0 12h-3"],
] as const;
export type Stage = typeof stages[number][0];

export function ShippingStages({ value, totals, disabled, onChange }: {
  value: string; totals?: Record<string, number>; disabled?: boolean; onChange: (stage: Stage) => void;
}) {
  return (
    <div role="group" aria-label="Статус доставки" className="grid grid-flow-col auto-cols-fr gap-2 md:gap-4">
      {stages.filter(([key]) => key !== "RETURNS" || !!totals?.RETURNS).map(([key, label, path]) => (
        <button key={key} disabled={disabled} aria-pressed={value === key} onClick={() => onChange(key)}
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-line bg-surface px-1 py-3 text-xs font-semibold transition-colors hover:border-indigo aria-pressed:border-transparent aria-pressed:bg-indigo aria-pressed:text-paper sm:flex-row sm:gap-3 sm:px-4 sm:text-base">
          <svg className="size-5" aria-hidden viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
          {label}
          <span className="tabular text-lg font-bold sm:ml-auto sm:text-2xl">{totals?.[key] ?? "–"}</span>
        </button>
      ))}
    </div>
  );
}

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
  if (!error && (!totals || !stages.some(([key]) => totals[key] > 0))) return null;
  if (!isLoading && !error && totals && stage === "RETURNS" && !totals.RETURNS) {
    select(totals.WAITING_HANDOVER ? "WAITING_HANDOVER" : "IN_TRANSIT");
    return null;
  }
  return (
    <section className={layout.shipping}>
      <div className={layout.shippingTitle}>
        <h2 className="flex items-center gap-3 text-xl font-bold md:text-3xl"><KanjiLabel kanji="送り" />Доставки</h2>
        <div role="group" aria-label="Статус доставки" className={layout.filters}>
          {stages.filter(([key]) => key !== "RETURNS" || !!totals?.RETURNS).map(([key, label]) => (
            <button key={key} aria-pressed={stage === key} onClick={() => select(key)}>
              {label} <b>{data?.totals[key] ?? "–"}</b>
            </button>
          ))}
        </div>
        <HeadingAction className="ml-auto" href={`/sales/shipping?tab=${stage}`} icon="shipping" label="Все отправления" />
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
