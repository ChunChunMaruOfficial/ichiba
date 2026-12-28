"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { ChatStage } from "./chat/chat-stage";
import { DealActions } from "@/components/deal-actions";
import { DealReview, ItemReview } from "@/components/reviews";
import { useToast } from "@/components/toast";
import { DeliveryLabel } from "@/components/delivery-label";
import { Button, ButtonLink, IconTruck, Field, IconCheck, IconReceipt, Modal, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { chatOrderLabel, formatDateTime, tailorLines } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import type { Deal, RequestStatus } from "@/lib/types";

/** Tracker steps: delivery branch vs in-person/pickup branch (frame 14 BUYER ORDER PAGE). */
function steps(deal: Deal): Array<{ status: RequestStatus[]; label: string }> {
  const head = [
    { status: ["PENDING_SELLER", "CREATED"] as RequestStatus[], label: deal.source === "OFFER" ? "Предложение цены" : deal.source === "AUCTION" ? "Аукцион" : "Запрос отправлен" },
    { status: ["ACCEPTED"] as RequestStatus[], label: deal.source === "OFFER" ? "Цена согласована" : deal.source === "AUCTION" ? "Победа в аукционе" : "Продавец согласился" },
  ];
  const tail =
    deal.deliveryMethod === "DELIVERY"
      ? [
          { status: ["WAITING_HANDOVER"] as RequestStatus[], label: "Передача в доставку" },
          { status: ["IN_TRANSIT"] as RequestStatus[], label: deal.trackingNumber ? `В пути · трек ${deal.trackingNumber}` : "В пути" },
        ]
      : [
          { status: ["WAITING_HANDOVER"] as RequestStatus[], label: "Ожидает передачи" },
          { status: ["HANDED_OVER"] as RequestStatus[], label: "Передано" },
        ];
  return [...head, ...tail, { status: ["RECEIVED"], label: "Получено" }, { status: ["COMPLETED"], label: "Завершено" }];
}

function Tracker({ deal }: { deal: Deal }) {
  const events = deal.events ?? [];
  const all = steps(deal);
  const failed = ["DECLINED", "CANCELLED", "DISPUTED"].includes(deal.status);
  const reachedIdx = all.reduce((max, s, i) => (events.some((e) => s.status.includes(e.status)) ? i : max), -1);
  const currentIdx = failed ? reachedIdx + 1 : all.findIndex((s) => s.status.includes(deal.status));

  return (
    <ol className="flex flex-col">
      {all.map((s, i) => {
        const ev = [...events].reverse().find((e) => s.status.includes(e.status));
        const done = i <= reachedIdx && !(i === currentIdx && !failed && deal.status !== "COMPLETED");
        const current = i === currentIdx;
        const isFailure = failed && current;
        return (
          <li key={s.label} className="relative flex gap-3 pb-3.5 text-sm last:pb-0">
            {i < all.length - 1 && <span className={clsx("absolute left-[9px] top-5 h-[calc(100%-20px)] w-0.5", done ? "bg-accent" : "bg-line")} aria-hidden />}
            <span
              className={clsx(
                "z-10 grid size-5 shrink-0 place-items-center rounded-full border-2 text-[10px]",
                isFailure ? "border-danger bg-danger text-accent-ink" : done ? "border-accent bg-accent text-accent-ink" : current ? "border-accent bg-surface" : "border-line-strong bg-surface",
              )}
              aria-hidden
            >
              {isFailure ? "✕" : done ? <IconCheck className="size-3" /> : current ? <span className="size-1.5 rounded-full bg-accent" /> : null}
            </span>
            <div className={clsx("flex flex-wrap items-baseline gap-x-2", !done && !current && "text-muted")}>
              <p className={clsx(current && "font-semibold")}>
                {isFailure ? { DECLINED: "Продавец отклонил", CANCELLED: "Отменено", DISPUTED: "Открыт спор" }[deal.status as "DECLINED"] : s.label}
              </p>
              {isFailure && deal.reason && <p className="text-sm text-danger">{deal.reason}</p>}
              {ev && !isFailure && <p className="tabular text-xs text-muted">{formatDateTime(ev.at)}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function whatNext(deal: Deal): string | null {
  const buyer = deal.role === "buyer";
  if (deal.status === "WAITING_HANDOVER" && deal.erip && deal.erip.status !== "paid") {
    if (deal.erip.status === "review") return buyer ? "Магазин проверяет чек" : "Проверьте оплату и подтвердите её в чате";
    return buyer ? "Откройте карточку ЕРИП в чате" : "Дождитесь оплаты перед передачей заказа";
  }
  const phone = deal.counterpart.phone;
  const text: Partial<Record<RequestStatus, string>> = buyer
    ? {
        ACCEPTED:
          deal.source === "AUCTION"
            ? "Вы выиграли аукцион, вещь зарезервирована за вами. Выберите способ получения в течение 48 часов — после этого откроются контакты продавца"
            : "Цена согласована. Выберите способ получения — после этого откроются контакты продавца",
        PENDING_SELLER: deal.expiresAt ? `Продавец ответит до ${new Date(deal.expiresAt).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}` : "Ждём ответа продавца",
        WAITING_HANDOVER: phone ? `Свяжитесь с продавцом: ${phone}` : "Свяжитесь с продавцом и договоритесь о передаче",
        HANDED_OVER: "Продавец отметил, что передал вещь. Подтвердите получение",
        IN_TRANSIT: deal.trackingNumber ? `Трек-номер: ${deal.trackingNumber}` : "Вещь в пути",
        COMPLETED: "Сделка завершена",
        DECLINED: "Продавец отклонил запрос. Посмотрите похожие вещи",
        CANCELLED: deal.cancelledByMe ? "Вы отменили сделку" : "Сделка отменена",
        DISPUTED: "Поддержка рассмотрит спор и свяжется с вами",
      }
    : {
        PENDING_SELLER: "Покупатель ждёт ответа. Примите или отклоните запрос",
        ACCEPTED: deal.source === "AUCTION" ? "Аукцион завершён. Ждём, когда победитель выберет способ получения (до 48 часов)" : "Вы приняли предложение цены. Ждём, когда покупатель выберет способ получения",
        WAITING_HANDOVER:
          deal.deliveryMethod === "DELIVERY"
            ? `Отправьте вещь${deal.deliveryPoint ? ` по адресу: ${deal.deliveryPoint}` : ""} и введите трек-номер`
            : phone
              ? `Договоритесь о передаче: ${phone}`
              : "Договоритесь с покупателем о передаче",
        HANDED_OVER: "Ждём, когда покупатель подтвердит получение. Сделка завершится автоматически через 7 дней",
        IN_TRANSIT: "Ждём, когда покупатель подтвердит получение. Сделка завершится автоматически через 7 дней",
        COMPLETED: "Продано",
        CANCELLED: deal.cancelledByMe ? "Вы отменили сделку" : "Покупатель отменил сделку",
        DECLINED: "Вы отклонили запрос",
        DISPUTED: "Поддержка рассмотрит спор и свяжется с вами",
      };
  return text[deal.status] ?? null;
}


export function DealPanel({ deal, onChange, strip }: { strip?: boolean; deal: Deal; onChange: (d?: Deal) => void }) {
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reviewId, setReviewId] = useState<string>();
  const selected = deal.items.find((line) => line.orderItemId === reviewId && (line.canReview || line.review));
  const [reviewLink, setReviewLink] = useState(() => typeof window !== "undefined" && window.location.hash === "#review");
  const [dispute, setDispute] = useState(false);
  const next = deal.status === "COMPLETED" ? null : whatNext(deal);
  const item = deal.items[0];
  const intent = deal.status === "PENDING_SELLER" && deal.role === "seller" ? "Ответить"
    : deal.status === "ACCEPTED" && deal.role === "buyer" ? "Оформить"
    : deal.status === "WAITING_HANDOVER" && deal.role === "seller" && deal.deliveryMethod === "DELIVERY" &&
      (!deal.erip || deal.erip.status === "paid") ? "Указать трек"
    : deal.role === "buyer" && ["IN_TRANSIT", "HANDED_OVER"].includes(deal.status) ? "Получение"
    : "Детали";
  const negotiated = deal.priceTotal < deal.listPriceTotal;


  return (
    <>
      <button type="button" aria-label="Детали заказа" title="Детали заказа" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setHistoryOpen(false); setOpen(true); }}
        className={strip ? "flex min-h-11 w-full shrink-0 items-center gap-2 border-t border-line px-4 py-2 text-left text-sm hover:bg-ink/5" : "relative grid size-11 shrink-0 place-items-center rounded-full text-indigo hover:bg-indigo/10"}>
        <IconReceipt className={strip ? "size-5 shrink-0 text-ink-2" : "size-6"} aria-hidden />
        {strip && <>
          <span className="truncate">{chatOrderLabel(deal.status, deal.role, deal.erip?.status)}</span>
          <span className="ml-auto shrink-0 font-semibold text-indigo">{intent} →</span>
        </>}
        {!strip && next && <span className="absolute right-2 top-2 size-2 rounded-full bg-shu ring-2 ring-paper" aria-hidden />}
      </button>
      <Modal
        open={open}
        onClose={() => selected ? setReviewId(undefined) : setOpen(false)}
        title={selected ? (selected.review ? "Ваш отзыв" : "Отзыв о товаре") : historyOpen ? `История заказа №${deal.number}` : chatOrderLabel(deal.status, deal.role, deal.erip?.status)}
        onBack={selected ? () => setReviewId(undefined) : historyOpen ? () => setHistoryOpen(false) : undefined}
        backLabel="К деталям заказа"
        headerAction={!selected && !historyOpen && (
          <div className="-my-2 flex shrink-0 items-center text-indigo">
            {deal.deliveryMethod === "DELIVERY" && deal.status !== "ACCEPTED" && (
              <Link href={`/shipping/${deal.id}`} aria-label="Доставка"
                className="grid size-11 place-items-center rounded-full transition-colors hover:bg-ink/5 active:bg-ink/10">
                <IconTruck aria-hidden className="size-6" />
              </Link>
            )}
            <button type="button" onClick={() => setHistoryOpen(true)} aria-label="История заказа"
              className="grid size-11 place-items-center rounded-full transition-colors hover:bg-ink/5 active:bg-ink/10">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 11a9 9 0 1 1 2.3 7M3 5v6h6M12 7v5l3 2" />
              </svg>
            </button>
          </div>
        )}
        width="max-w-lg"
      >
        {selected ? (
          <ItemReview key={selected.orderItemId} deal={deal} item={selected} onChange={() => {
            setReviewId(undefined);
            onChange();
          }} />
        ) : <>
        {historyOpen && <div className="rise"><Tracker deal={deal} /></div>}
        <div className={historyOpen ? "hidden" : "flex flex-col gap-5"}>
          {open && deal.role === "seller" && !["COMPLETED", "DECLINED", "CANCELLED", "DISPUTED"].includes(deal.status) && <ChatStage requestId={deal.id} />}

          <div className="flex flex-col gap-1 text-sm">
            {deal.items.length > 0 ? (
              <ul className="flex flex-col divide-y divide-line border-y border-line">
                {deal.items.map((it) => (
                  <li key={it.orderItemId} className="flex items-center gap-3 py-2">
                    <Link href={`/item/${it.id}`} className="w-9 shrink-0 overflow-hidden rounded-md bg-skeleton" style={{ aspectRatio: "4 / 5" }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {it.cover && <img src={it.cover.urls.s} alt="" className="size-full object-contain" />}
                    </Link>
                    <Link href={`/item/${it.id}`} className="min-w-0 flex-1 truncate hover:underline">
                      {it.title}{it.size && ` · ${it.size}`}
                    </Link>
                    <span className="tabular shrink-0 whitespace-nowrap">{money.format(it.dealPrice)}</span>
                    {deal.role === "buyer" && (it.canReview || it.review) && (
                      <button
                        type="button"
                        title={it.review ? "Ваш отзыв" : "Оставить отзыв"}
                        aria-label={`${it.review ? "Ваш отзыв" : "Оставить отзыв"} — ${it.title}${it.size ? " · " + it.size : ""}`}
                        onClick={() => setReviewId(it.orderItemId)}
                        className="group -mx-1 grid size-11 shrink-0 place-items-center rounded-full text-indigo transition-colors hover:bg-indigo/10 focus-visible:ring-2 focus-visible:ring-indigo"
                      >
                        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 transition-transform group-active:scale-90" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round">
                          <path d="M7 3h10a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-6l-5 3v-3.13A4 4 0 0 1 3 15V7a4 4 0 0 1 4-4Z" />
                          <path d="m12 6.4 1.42 2.87 3.17.46-2.3 2.24.55 3.16L12 13.64l-2.84 1.49.55-3.16-2.3-2.24 3.17-.46Z" fill={it.review ? "currentColor" : "none"} strokeWidth="1.3" />
                        </svg>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            {deal.items.length > 1 && (
              <div className="flex items-baseline justify-between gap-3 py-1">
                <span className="font-semibold">Итого</span>
                <div className="flex flex-wrap items-baseline justify-end gap-x-2 text-right">
                  {deal.discountPercent > 0 && <span className="text-xs text-ok">скидка за комплект −{deal.discountPercent}%</span>}
                  {negotiated && <s className="tabular text-muted">{money.format(deal.subtotal ?? deal.listPriceTotal)}</s>}
                  <span className="tabular whitespace-nowrap font-semibold">{money.format(deal.priceTotal)}</span>
                </div>
              </div>
            )}
            <p className="mt-1 text-[clamp(11px,3.4vw,14px)] text-muted">
              <DeliveryLabel method={deal.deliveryMethod} /> · {deal.erip ? "ЕРИП" : "оплата при получении"}
            </p>
          </div>
          {next && (
            <>
              {!(deal.role === "buyer" && deal.status === "PENDING_SELLER") && (
                <p className="text-sm [overflow-wrap:anywhere]">{next}</p>
              )}
              <DealActions hideShipping deal={deal} onChange={(d) => {
                if (d?.status === "COMPLETED") setOpen(false);
                onChange(d);
              }} />
            </>
          )}

          {deal.items.filter((it) => it.sewnTo).map((it) => (
            <div key={it.orderItemId} className="rounded-2xl bg-surface-sunk px-4 py-3 text-sm">
              <p className="font-semibold">
                <span aria-hidden className="mr-1.5 font-display">仕</span>
                {deal.role === "seller" ? "Сшить по меркам покупателя" : "Шьют по вашим меркам"}
                {deal.items.length > 1 ? ` · ${it.title}` : ""}
              </p>
              <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1">
                {tailorLines(it.sewnTo).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-ink-2">{label}</dt>
                    <dd className="tabular font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 empty:hidden">
            {deal.status === "DECLINED" && deal.role === "buyer" && (
              <ButtonLink href={item ? `/item/${item.id}/similar` : "/"} size="sm">
                Похожие вещи
              </ButtonLink>
            )}
            {["WAITING_HANDOVER", "HANDED_OVER", "IN_TRANSIT"].includes(deal.status) && (
              <button type="button" className="text-sm text-ink-2 underline underline-offset-4 hover:text-ink" onClick={() => setDispute(true)}>
                Проблема со сделкой?
              </button>
            )}
          </div>
        </div>
        </>}
      </Modal>
      {reviewLink && deal.items.some(i => i.canReview || i.review) && (
        <DealReview key={deal.id} deal={deal} onChange={() => onChange()} onClose={() => {
          setReviewLink(false);
          window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
        }} />
      )}
      <DisputeDialog open={dispute} deal={deal} onClose={() => setDispute(false)} onDone={onChange} />
    </>
  );
}

function DisputeDialog({ open, deal, onClose, onDone }: { open: boolean; deal: Deal; onClose: () => void; onDone: (d: Deal) => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string>();
  const toast = useToast();
  return (
    <Modal open={open} onClose={onClose} title="Проблема со сделкой">
      <p className="mb-4 text-sm text-ink-2">Опишите, что случилось. Поддержка свяжется с обеими сторонами.</p>
      <Field label="Что случилось" htmlFor="dispute" error={fieldError}>
        <Textarea id="dispute" value={reason} onChange={(e) => setReason(e.target.value)} error={fieldError} />
      </Field>
      <Button
        block
        className="mt-6"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const d = await api<Deal>(`/requests/${deal.id}/dispute`, { body: { reason } });
            onDone(d);
            onClose();
            toast("Спор открыт — поддержка свяжется с вами");
          } catch (e) {
            if (e instanceof ApiError) setFieldError(Object.values(e.fields)[0] ?? e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Отправить в поддержку
      </Button>
    </Modal>
  );
}
