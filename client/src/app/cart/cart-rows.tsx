"use client";

import Link from "next/link";
import useSWR from "swr";
import { useState } from "react";
import { ItemReview } from "@/components/reviews";
import { DragRow } from "@/components/drag-row";
import { CardRow, SectionHeader } from "@/components/sections";
import { Badge, Button, IconMessage, Modal } from "@/components/ui";
import { DEAL_STATUS, items as itemsLabel } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import { selectedSizes } from "@/lib/cart-selection";
import type { Card, Deal } from "@/lib/types";

export function ActiveOrders({ orders, count }: { orders: Deal[]; count: number }) {
  const money = useMoney();
  if (!orders.length) return null;
  return (
    <section className="mt-7">
      <SectionHeader title="В процессе" count={String(count)} href="/purchases?tab=active" />
      <DragRow snap className="gap-3 pb-1">
        {orders.map((order) => {
          const status = DEAL_STATUS[order.status];
          const first = order.items[0];
          const name = first?.seller.brand || order.counterpart.displayName || `@${order.counterpart.username}`;
          const chatOnly = order.status === "PENDING_SELLER" && !!order.threadId;
          const tracking = order.status === "IN_TRANSIT" && order.deliveryMethod === "DELIVERY";
          const [action, href] =
            order.status === "ACCEPTED" && first ? ["Выбрать получение", "/buy/" + first.id + "?request=" + order.id] :
            tracking ? ["Отследить", "/shipping/" + order.id] :
            [order.status === "DISPUTED" ? "К спору" : order.status === "HANDED_OVER" ? "Подтвердить получение" : "Открыть", "/deals/" + order.id];
          return (
            <article key={order.id} className="relative w-[min(82vw,320px)] rounded-3xl border border-line bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <Badge tone={status.tone}>{status.buyer}</Badge>
                <span className="text-xs text-muted">№ {order.number}</span>
              </div>
              <div className="mt-3 flex items-center gap-2.5">
                <span className="flex -space-x-4">
                  {order.items.slice(0, 3).map(i => (
                    <span key={i.orderItemId} className="block h-16 w-12 overflow-hidden rounded-lg bg-skeleton ring-2 ring-surface">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {i.cover && <img alt="" src={i.cover.urls.s} className="size-full object-cover" />}
                    </span>
                  ))}
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={`/deals/${order.id}`} className="block truncate font-semibold after:absolute after:inset-0">{name}</Link>
                  <p className="mt-1 text-sm text-ink-2">{itemsLabel(order.items.length)} · {money.format(order.priceTotal)}</p>
                </div>
                {order.threadId && (
                  <Link
                    href={`/messages/${order.threadId}`}
                    aria-label={`Переписка с ${name} по заказу № ${order.number}`}
                    className="relative z-10 grid size-11 shrink-0 place-items-center rounded-full bg-indigo/5 text-indigo ring-1 ring-inset ring-indigo/15 transition-colors hover:bg-indigo/10 active:bg-indigo/20"
                  >
                    <IconMessage className="size-6" />
                  </Link>
                )}
              </div>
              {!chatOnly && (
                <Link className="relative mt-3 inline-block text-sm font-medium text-indigo hover:underline" href={href}>{action} →</Link>
              )}
            </article>
          );
        })}
      </DragRow>
    </section>
  );
}

export function PastOrders({ orders, onChange }: { orders: Deal[]; onChange: () => void }) {
  const [reviewId, setReviewId] = useState<string>();
  const deal = orders.find(d => d.items.some(i => i.orderItemId === reviewId));
  const item = deal?.items.find(i => i.orderItemId === reviewId);
  const money = useMoney();
  if (!orders.length) return null;
  return (
    <section className="mt-12">
      <SectionHeader kanji="購入歴" title="Вы покупали" href="/purchases?tab=completed" />
      <DragRow snap className="gap-4 pb-2">
        {orders.flatMap(d => d.items.map(i => (
          <article key={i.orderItemId} className="w-40 sm:w-48">
            <Link href={`/deals/${d.id}`} className="block">
              <span className="block aspect-[4/5] overflow-hidden rounded-2xl bg-skeleton">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {i.cover && <img loading="lazy" alt="" src={i.cover.urls.m} className="size-full object-cover" />}
              </span>
              <span className="mt-2 block truncate text-sm font-semibold">{i.title}</span>
              <span className="block truncate text-sm text-ink-2">{money.format(i.dealPrice)}{i.size && ` · ${i.size}`}</span>
            </Link>
            <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-indigo">
              <Link href={i.status === "PUBLISHED" ? `/item/${i.id}` : `/item/${i.id}/similar`} className="py-1 hover:underline">
                {i.status === "PUBLISHED" ? "Купить снова" : "Похожие"}
              </Link>
              {(i.canReview || i.review) && <button type="button" className="py-1 hover:underline" onClick={() => setReviewId(i.orderItemId)}>
                {i.review ? "Ваш отзыв" : "Отзыв"}
              </button>}
            </div>
          </article>
        ))).slice(0, 12)}
      </DragRow>
      {deal && item && (
        <Modal open title={item.review ? "Ваш отзыв" : "Отзыв о вещи"} onClose={() => setReviewId(undefined)}>
          <ItemReview key={item.orderItemId} deal={deal} item={item} onChange={() => {
            setReviewId(undefined);
            onChange();
          }} />
        </Modal>
      )}
    </section>
  );
}

export function Suggestions({ exclude }: { exclude: Set<string> }) {
  const { data } = useSWR<{ items: Card[] }>("/feed?chip=for_you&limit=24&market=all");
  const cards = data?.items.filter(c => !exclude.has(c.id) && c.status === "PUBLISHED").slice(0, 12);
  return cards?.length ? <section className="mt-12"><SectionHeader kanji="お薦め" title="Возможно, вам понравится" /><CardRow items={cards} /></section> : null;
}

export function SizePicker({ item, busy, close, save }: { item: Card; busy: boolean; close: () => void; save: (sizes: string[]) => void }) {
  const [sizes, setSizes] = useState(() => selectedSizes(item).filter(s => item.stockSizes?.includes(s)));
  const money = useMoney();
  return (
    <Modal open onClose={() => { if (!busy) close(); }} title="Размер" width="max-w-sm">
      <p className="mb-4 text-sm text-ink-2">{item.title} · по одной вещи каждого выбранного размера</p>
      <div className="mb-5 flex flex-wrap gap-2">
        {item.stockSizes?.map(size => (
          <button type="button" key={size} aria-pressed={sizes.includes(size)} disabled={busy}
            onClick={() => setSizes(sizes.includes(size) ? sizes.filter(s => s !== size) : [...sizes, size])}
            className="min-h-11 min-w-12 rounded-xl border border-line-strong px-3 font-medium aria-pressed:bg-ink aria-pressed:text-paper">{size}</button>
        ))}
      </div>
      <Button block disabled={!sizes.length || sizes.length > 20} loading={busy} onClick={() => save(sizes)}>
        {sizes.length > 20 ? "До 20 вещей" : sizes.length ? `Сохранить · ${money.format((item.price ?? 0) * sizes.length)}` : "Выберите размер"}
      </Button>
    </Modal>
  );
}
