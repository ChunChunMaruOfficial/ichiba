import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { itemHref } from "@/lib/item-path";
import { useMoney } from "@/lib/money";
import type { Card, CollectionSummary, Deal } from "@/lib/types";
import { NewCollectionModal } from "./collections";
import { IconPlus } from "./ui";
import { Omamori } from "./shop/omamori";
import { LedgerMark } from "./seller-art";
import styles from "./buyer.module.css";

function Shopper() {
  return (
    <svg aria-hidden viewBox="0 0 186 120" className="w-[45%] max-w-44" fill="none">
      <circle cx="95" cy="61" r="52" fill="#ed6554" />
      <path d="M8 48h49m-34-6h18m91 13h47m-30 6h19M6 108h174" stroke="#f5ead4" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M60 72Q68 61 66 44C65 6 121 6 121 44Q119 61 130 72Z" fill="#122642" />
      <path d="M43 108Q45 79 82 66h23q36 12 39 42" fill="#91aac0" />
      <path d="m79 68 15 16 14-16m-14 16-16 24" stroke="#f6ead5" strokeWidth="5" />
      <path d="M74 44q14-5 19-14 6 11 20 14v7q0 17-19 19-20-2-20-19Z" fill="#f5ead4" />
      <path d="M80 49q4-5 8 0m11 0q4-5 8 0m-17 9q4 4 8 0" stroke="#132943" strokeWidth="2" strokeLinecap="round" />
      <circle cx="116" cy="32" r="6" fill="#f5ca7e" />
      {[22,124].map((x,i)=><g key={x} transform={`translate(${x} ${i?0:5})`}>
        <path d="M10 78V68a10 10 0 0 1 20 0v10" stroke="#f5ead4" strokeWidth="3" />
        <path d="M3 74h34l4 29H0Z" fill={i?"#f3cb89":"#fae9cc"} stroke="#193452" strokeWidth="2"/>
        <path d="M15 85q-6 0-4 5l9 7 9-7q2-8-9-3Z" fill="#c9423b"/>
      </g>)}
    </svg>
  );
}

export function PurchaseOverview({ active, completed, transit, choose }: {
  active: number; completed: number; transit: Deal[]; choose: (key: "active" | "completed") => void;
}) {
  return (
    <section className="my-7 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <button onClick={() => choose("active")} className="aizome aizome-fade-r relative flex items-center justify-between rounded-3xl px-6 py-4 text-left">
        <span><span className="text-sm text-ink-2">Активные заказы</span><b className="block text-5xl">{active}</b></span>
        <Shopper />
      </button>
      {transit.length ? (
        <div className="grid min-w-0 grid-cols-1 rounded-3xl bg-surface px-5 py-3 shadow-[var(--shadow-paper)] md:px-7">
          {transit.map(d => (
            <Link key={d.id} href={`/shipping/${encodeURIComponent(d.id)}`} className="group flex min-w-0 items-center gap-3 border-b border-line py-3 last:border-0 sm:gap-4">
              <svg aria-hidden viewBox="0 0 120 76" className="w-20 shrink-0 md:w-28" stroke="#1f3354" strokeLinejoin="round" strokeWidth="2.5">
                <circle cx="72" cy="29" r="28" fill="#eb6456" stroke="none"/>
                <path d="M14 17h60v43H14z" fill="#f5e8cf"/><path d="M74 27h21l14 20v13H74Z" fill="#648574"/>
                <path d="M80 32h12l9 13H80Z" fill="#d9e4ed"/>
                <path d="M11 56h102v6H11Z" fill="#243855"/>
                <path d="M1 32h21M6 40h11" strokeLinecap="round"/>
                {[28,46,93].map(x=><circle key={x} cx={x} cy="62" r="6" strokeWidth="5" fill="#f5e8cf"/>)}
                <path d="m31 37 13-6 12 6-12 6Z" fill="#cf4338" stroke="none"/>
              </svg>
              <span className="min-w-0 flex-1">
                <span className="text-sm text-ink-2">В пути · №{d.number}</span>
                <strong className="block truncate text-lg">{d.items[0]?.title ?? "Посылка"}</strong>
                <span className="block truncate text-sm text-indigo group-hover:underline">{d.trackingNumber || "Отследить"} ↗</span>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <button onClick={() => choose("completed")} className="flex items-center justify-between rounded-3xl bg-surface px-7 py-5 text-left shadow-[var(--shadow-paper)] [&>svg]:w-20">
          <span>Завершённые заказы<b className="block text-4xl">{completed}</b></span><LedgerMark index={1}/>
        </button>
      )}
    </section>
  );
}

export function CollectionShelf({ query, openAll }: { query: string; openAll: () => void }) {
  const { data, mutate } = useSWR<{items: CollectionSummary[]}>(query ? `/collections?${query}` : "/collections");
  const [creating, setCreating] = useState(false);
  return (
    <section className="mt-7 grid gap-4 lg:grid-cols-[1fr_2fr]">
      <button onClick={openAll} className="aizome aizome-fade-r relative flex items-center justify-between rounded-3xl px-6 py-4 text-left">
        <span><strong className="block text-2xl">Мои коллекции</strong><span className="text-sm text-ink-2">Открыть все →</span></span>
        <Omamori className="h-24 rotate-12 [--ink:#1f3354]"/>
      </button>
      <div className="no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto py-1">
        <button onClick={() => setCreating(true)} className="mr-3 flex h-28 w-28 shrink-0 lg:mr-auto flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong text-sm hover:border-indigo"><IconPlus className="size-5"/>Создать</button>
        {data?.items.map(c => (
          <Link key={c.id} href={`/favorites/collections/${c.id}${query?"?"+query:""}`} className={styles.album}>
            <span className="relative flex size-full items-center justify-center">
              {c.covers.filter(Boolean).slice(0,3).map((src,i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={src!} alt="" className={styles.photo}/>
              ))}
              {!c.covers.some(Boolean) && <span className="block h-[85%] aspect-[3/4] rounded-lg border border-dashed border-line-strong"/>}
            </span>
            <span className={styles.caption}>{c.name} · {c.count}</span>
          </Link>
        ))}
      </div>
      <NewCollectionModal open={creating} onClose={() => setCreating(false)} onCreated={() => void mutate()}/>
    </section>
  );
}

export function PriceDrops({ items }: { items: Card[] }) {
  const money = useMoney();
  const drops = items.filter(c => c.price && c.previousPrice && c.previousPrice > c.price);
  if (!drops.length) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-4 text-xl font-bold">Стали дешевле <span className="text-base font-normal text-muted">· {drops.length}</span></h2>
      <div className="flex gap-4 overflow-x-auto pb-2">
        {drops.map(c => (
          <Link key={c.id} href={itemHref(c)} className={styles.drop}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {c.cover && <img src={c.cover.urls.s} alt="" className="h-20 w-16 rounded-xl object-cover"/>}
            <span className="min-w-0 flex-1"><b className="block truncate">{c.title}</b><span className="block text-sm text-muted line-through">{money.format(c.previousPrice)}</span><b>{money.format(c.price)}</b></span>
            <span className={styles.tag}>−{Math.round(100*(1-c.price!/c.previousPrice!))}%</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
