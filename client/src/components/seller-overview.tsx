"use client";
import layout from "./seller-layout.module.css";

import { useState, type CSSProperties } from "react";
import { LedgerMark, ViewsChart, Merchant } from "./seller-art";
import { DEAL_STATUS } from "@/lib/labels";
import { ShippingOverview } from "./shipping-overview";
import { KanjiLabel } from "./sections";
import Link from "next/link";
import useSWR from "swr";
import { useMoney } from "@/lib/money";
import type { Deal, SellerSummary, StatsOverview } from "@/lib/types";
import { Avatar } from "./avatar";
import { ButtonLink, IconPlus, IconSettings, IconShare, Skeleton, VerifiedBrand } from "./ui";

type Sales = {
  items: Deal[];
  summary: { newRequests: number; waitingHandover: number; offers: number };
};

function ActiveSales() {
  const money = useMoney();
  const sales = useSWR<Sales>("/sales?tab=deals");
  const action = useSWR<Sales>("/sales?tab=action");
  const summary = action.data?.summary ?? sales.data?.summary;
  const urgent = action.data?.items ?? [];
  const rows = [...urgent, ...(sales.data?.items ?? []).filter(d => !urgent.some(a => a.id === d.id))].slice(0, 3);

  return (
    <section className={`${layout.sales} min-w-0 rounded-3xl bg-surface p-4 shadow-[var(--shadow-paper)] md:p-7`}>
      <div className="flex items-center gap-2 md:gap-3">
        <KanjiLabel kanji="商い" />
        <h1 className="text-xl font-bold tracking-tight md:text-3xl">Активные продажи</h1>
        <Link href="/sales?tab=deals" className="ml-auto shrink-0 text-sm font-medium hover:underline">Все сделки →</Link>
      </div>
      {summary && (
        <Link href="/sales?tab=action" className={layout.summary}>
          {([["Новые запросы", summary.newRequests], ["К передаче", summary.waitingHandover], ["Торг", summary.offers]] as const).map(([label, count], index) => (
            <div key={label}>
              <LedgerMark index={index} />
              <strong>{count}</strong><span>{label}</span>
            </div>
          ))}
        </Link>
      )}
      <div className="mt-2 divide-y divide-line">
        {rows.map(deal => {
          const item = deal.items[0];
          return (
            <Link key={deal.id} href={deal.threadId ? `/messages/${encodeURIComponent(deal.threadId)}` : `/deals/${encodeURIComponent(deal.id)}`}
              className={`${layout.saleRow} group flex items-center gap-3 py-3.5 last:pb-0 md:gap-4`}>
              <span className="h-16 w-13 shrink-0 overflow-hidden rounded-xl bg-skeleton">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {item?.cover && <img src={item.cover.urls.s} alt="" className="size-full object-cover" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold group-hover:underline">{item?.title ?? "Заказ"}{deal.items.length > 1 && ` +${deal.items.length - 1}`}</span>
                <span className="block truncate text-sm text-muted">№{deal.number} · @{deal.counterpart.username}</span>
                <span className="mt-1 block md:hidden"><span className={layout.status} data-tone={DEAL_STATUS[deal.status].tone}>{DEAL_STATUS[deal.status].seller}</span></span>
              </span>
              <span className="hidden md:block"><span className={layout.status} data-tone={DEAL_STATUS[deal.status].tone}>{DEAL_STATUS[deal.status].seller}</span></span>
              <b className="tabular text-right text-sm md:min-w-24 md:text-base">{money.format(deal.priceTotal)}</b>
              <span className="hidden text-xl text-muted md:block">›</span>
            </Link>
          );
        })}
      </div>
      {sales.error || action.error ? (
        <button className="mt-5 text-sm underline" onClick={() => { void sales.mutate(); void action.mutate(); }}>Не все сделки загружены. Повторить</button>
      ) : !sales.data || !action.data ? <Skeleton className="mt-4 h-16" /> : !rows.length && (
        <p className="py-8 text-center text-ink-2">{summary?.offers ? <Link href="/sales?tab=action" className="underline">Ответить на предложения цены</Link> : "Сейчас нет активных сделок"}</p>
      )}
    </section>
  );
}

function Week() {
  const { data, error, mutate } = useSWR<StatsOverview>("/stats/overview?days=7");
  const money = useMoney();
  return (
    <section className={`${layout.week} aizome aizome-fade-r relative flex min-w-0 flex-col rounded-3xl p-6 md:p-7`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xl font-semibold">За 7 дней</h2>
        <Link href="/sales/stats" className="ml-auto text-sm hover:underline">Подробнее →</Link>

      </div>
      {data ? <>
        <div className={layout.revenue}>
          <Merchant />
          <p className="text-sm text-ink-2">Выручка</p>
          <p className="font-bold tracking-tight">{money.format(data.totals.revenue)}</p>
        </div>
        <div className={`${layout.figures} mb-5 grid grid-cols-2 border-y border-line py-5`}>
          <p className="text-sm text-ink-2">Продажи<b className="block text-2xl text-ink">{data.totals.sales}</b></p>
          <p className="text-sm text-ink-2">В избранное<b className="block text-2xl text-ink">{data.totals.favorites}</b></p>
        </div>
        <ViewsChart series={data.series} total={data.totals.views} />
      </> : error ? <button className="mt-6 underline" onClick={() => void mutate()}>Загрузить статистику ещё раз</button> : <Skeleton className="mt-5 h-60" />}
    </section>
  );
}

// Zero is the narrow rail. Otherwise the value is the percentage reserved for statistics.
const limit = (n: number) => Math.min(50, Math.max(18, n));

function Panels() {
  const [share, setShare] = useState(() => {
    try {
      const stored = localStorage.getItem("seller-stats-share");
      if (stored === "0" || (stored === null && localStorage.getItem("seller-stats-closed") === "true")) return 0;
      return limit(Number(stored) || 100 - (Number(localStorage.getItem("seller-sales-width")) || 64));
    } catch { return 36; }
  });
  function save(value: number) {
    setShare(value);
    try { localStorage.setItem("seller-stats-share", String(value)); } catch {}
  }
  return (
    <div className={layout.panels} data-folded={share === 0}
      style={{ "--share": `${share}%` } as CSSProperties}>
      <ActiveSales />
      <div role="separator" aria-label="Ширина статистики" aria-orientation="vertical"
        aria-valuemin={0} aria-valuemax={50} aria-valuenow={Math.round(share)}
        aria-valuetext={share ? `${Math.round(share)}%` : "Статистика свёрнута"}
        title="Потяните вправо, чтобы свернуть, или влево, чтобы раскрыть" tabIndex={0}
        className={layout.grip}
        onKeyDown={e => {
          const next = { ArrowLeft: share ? limit(share + 2) : 30, ArrowRight: share <= 18 ? 0 : limit(share - 2), Home: 0, End: 50 }[e.key];
          if (next !== undefined) { e.preventDefault(); save(next); }
        }}
        onPointerDown={e => {
          if (e.button === 0 && e.isPrimary) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const rect = e.currentTarget.parentElement!.getBoundingClientRect();
          const pixels = rect.right - e.clientX - e.currentTarget.offsetWidth / 2;
          setShare(previous => pixels < (previous ? 190 : 220) ? 0 : limit(100 * pixels / rect.width));
        }}
        onLostPointerCapture={() => save(share)}>
        <span />
      </div>
      <div className={layout.stats}>
        <div className={layout.rail} aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M5 19v-6m7 6V5m7 14V9" />
          </svg>
          <span>Статистика</span>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m14 6-6 6 6 6" /></svg>
        </div>
        <Week />
      </div>
    </div>
  );
}


export function SellerOverview({ seller, onShare, onFollowers }: { seller: SellerSummary; onShare: () => void; onFollowers: () => void }) {
  return (
    <>
      <header className="mb-7 flex flex-wrap items-center gap-3">
        <Link href={`/u/${seller.username}`} className="flex min-w-0 flex-1 items-center gap-3 hover:underline">
          <Avatar username={seller.username} avatar={seller.avatar} className="size-11 shrink-0" />
          <span className="flex min-w-0 items-center gap-1 text-xl font-bold"><span className="truncate">{seller.brand || seller.displayName || seller.username}</span>{seller.brand && <VerifiedBrand />}</span>
        </Link>
        <button onClick={onShare} aria-label="Поделиться" className="grid size-10 place-items-center rounded-full hover:bg-ink/10"><IconShare className="size-5" /></button>
        <Link href="/settings#profile" aria-label="Настройки" className="grid size-10 place-items-center rounded-full hover:bg-ink/10"><IconSettings className="size-5" /></Link>
        <ButtonLink href="/sell" variant="shu" className="max-sm:w-full"><IconPlus className="size-4" /> Добавить вещь</ButtonLink>
      </header>
      <Panels />
      <ShippingOverview userId={seller.id} />
      <nav className="mt-7 flex flex-wrap gap-x-6 gap-y-4 border-b border-line pb-6 text-sm font-medium [&>*:hover]:underline">
        <Link href="/settings#shipping">Настройки доставки</Link>
        <Link href="/messages">Сообщения</Link>
        <Link href="/seller/reviews">Отзывы {seller.rating && `· ★ ${seller.rating.avg.toFixed(1)} (${seller.rating.count})`}</Link>
        <button onClick={onFollowers}>Подписчики · {seller.followers}</button>
        <Link href={`/u/${seller.username}`} className="md:ml-auto">Открыть витрину ↗</Link>
      </nav>
    </>
  );
}
