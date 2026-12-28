"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { timeAgo } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import type { Deal } from "@/lib/types";
import { useSession } from "./session";
import { useToast } from "./toast";
import { paymentLabel } from "./shipping";
import { DeliveryLabel } from "./delivery-label";
import { Button, ButtonLink, DealBadge, Field, Input, Modal, IconTruck } from "./ui";

const DECLINE_REASONS = ["Уже продано", "Передумал продавать", "Не подходит способ получения", "Другое"];

/** Every deal action for the current role and status (frames 13–14). Calls `onChange` with the updated deal. */
export function DealActions({ deal, onChange, compact, hideShipping }: { deal: Deal; onChange: (d: Deal) => void; compact?: boolean; hideShipping?: boolean }) {
  const toast = useToast();
  const { refresh } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "accept" | "decline" | "tracking" | "cancel">(null);
  const [reason, setReason] = useState("");
  const [tracking, setTracking] = useState("");
  const [fieldError, setFieldError] = useState<string>();

  const run = async (key: string, path: string, body?: Record<string, unknown>, success?: string) => {
    setBusy(key);
    setFieldError(undefined);
    try {
      const d = await api<Deal>(`/requests/${deal.id}/${path}`, { method: "POST", body });
      onChange(d);
      setDialog(null);
      void refresh();
      if (success) toast(success);
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setFieldError(Object.values(e.fields)[0]);
      else toast(e instanceof ApiError ? e.message : "Не удалось сохранить · Повторите", { tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  const size = compact ? "sm" : "md";
  const seller = deal.role === "seller";
  const buttons: React.ReactNode[] = [];

  if (seller && deal.status === "PENDING_SELLER") {
    buttons.push(
      <Button key="accept" size={size} onClick={() => setDialog("accept")}>
        Принять
      </Button>,
      <Button key="decline" size={size} variant="secondary" onClick={() => setDialog("decline")}>
        Отклонить
      </Button>,
    );
  }
  const unpaid = !!deal.erip && deal.erip.status !== "paid";
  if (!unpaid && seller && deal.status === "WAITING_HANDOVER") {
    if (!unpaid && deal.deliveryMethod === "DELIVERY")
      buttons.push(
        <Button key="track" size={size} onClick={() => setDialog("tracking")}>
          Ввести трек-номер
        </Button>,
      );
    else
      buttons.push(
        <Button key="handed" size={size} loading={busy === "handed"} onClick={() => run("handed", "handed-over", undefined, "Отмечено: передано")}>
          Передано
        </Button>,
      );
  }
  if (!seller && deal.status === "ACCEPTED") {
    buttons.push(
      <ButtonLink key="delivery" size={size} href={`/buy/${deal.items[0]?.id}?request=${deal.id}`}>
        Выбрать способ получения
      </ButtonLink>,
    );
  }
  if (!unpaid && !seller && ["WAITING_HANDOVER", "HANDED_OVER", "IN_TRANSIT"].includes(deal.status)) {
    buttons.push(
      <Button key="received" size={size} variant={deal.status === "WAITING_HANDOVER" ? "secondary" : "primary"} loading={busy === "received"} onClick={() => run("received", "received", undefined, "Сделка завершена")}>
        Я получил вещь
      </Button>,
    );
  }
  if (!hideShipping && deal.deliveryMethod === "DELIVERY" && deal.status !== "ACCEPTED") {
    buttons.unshift(
      <Link key="shipping" href={`/shipping/${deal.id}`} aria-label="Доставка" title="Доставка"
        className="grid size-11 shrink-0 place-items-center self-center rounded-full text-indigo transition-colors hover:bg-ink/5 active:bg-ink/10">
        <IconTruck aria-hidden className="size-6" />
      </Link>,
    );
  }
  const canCancel = (deal.status === "PENDING_SELLER" && !seller) || (deal.status === "WAITING_HANDOVER" && !["review", "paid"].includes(deal.erip?.status ?? "")) || deal.status === "ACCEPTED";
  if (canCancel && !compact) {
    buttons.push(
      <Button key="cancel" size={size} variant="ghost" onClick={() => setDialog("cancel")}>
        {deal.status === "PENDING_SELLER" ? "Отменить запрос" : "Отменить сделку"}
      </Button>,
    );
  }

  return (
    <>
      {buttons.length > 0 && <div className={clsx("flex items-center gap-2", compact && buttons.length === 2 ? "flex-nowrap" : "flex-wrap")}>{buttons}</div>}

      <Modal open={dialog === "accept"} onClose={() => setDialog(null)} title="Принять запрос?">
        <p className="text-sm text-ink-2">Вещь станет «Зарезервировано» и пропадёт из покупки у других. Другие запросы по ней будут отклонены.</p>
        <div className="mt-6 flex gap-3">
          <Button block loading={busy === "accept"} onClick={() => run("accept", "accept", undefined, "Запрос принят — договоритесь о передаче")}>
            Принять
          </Button>
          <Button variant="secondary" onClick={() => setDialog(null)}>
            Отмена
          </Button>
        </div>
      </Modal>

      <Modal open={dialog === "decline"} onClose={() => setDialog(null)} title="Отклонить запрос">
        <p className="mb-3 text-sm text-ink-2">Причина — необязательно. Покупатель её увидит.</p>
        <div className="flex flex-col gap-2">
          {DECLINE_REASONS.map((r) => (
            <label key={r} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm has-[:checked]:border-ink">
              <input type="radio" name="reason" className="accent-[var(--accent)]" checked={reason === r} onChange={() => setReason(r)} />
              {r}
            </label>
          ))}
        </div>
        <div className="mt-6 flex gap-3">
          <Button block variant="danger" loading={busy === "decline"} onClick={() => run("decline", "decline", { reason: reason || null }, "Запрос отклонён")}>
            Отклонить
          </Button>
          <Button variant="secondary" onClick={() => setDialog(null)}>
            Отмена
          </Button>
        </div>
      </Modal>

      <Modal open={dialog === "tracking"} onClose={() => setDialog(null)} title="Трек-номер">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run("tracking", "tracking", { trackingNumber: tracking }, "Трек-номер отправлен покупателю");
          }}
        >
          <Field label="Номер отправления" htmlFor="tracking" error={fieldError} hint="Введите после передачи посылки службе. Покупатель получит уведомление.">
            <Input id="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} error={fieldError} />
          </Field>
          <Button type="submit" block className="mt-6" loading={busy === "tracking"}>
            Отправить
          </Button>
        </form>
      </Modal>

      <Modal open={dialog === "cancel"} onClose={() => setDialog(null)} title={deal.status === "PENDING_SELLER" ? "Отменить запрос?" : "Отменить сделку?"}>
        {deal.status === "WAITING_HANDOVER" && <p className="mb-3 text-sm text-ink-2">Вещь вернётся в продажу.</p>}
        <Field label="Причина (необязательно)" htmlFor="cancel-reason">
          <Input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <div className="mt-6 flex gap-3">
          <Button block variant="danger" loading={busy === "cancel"} onClick={() => run("cancel", "cancel", { reason: reason || null }, "Отменено")}>
            Отменить
          </Button>
          <Button variant="secondary" onClick={() => setDialog(null)}>
            Назад
          </Button>
        </div>
      </Modal>
    </>
  );
}

/**
 * Deal card used in My Purchases / My Sales / "Требует действия" (frame 14 ORDER CARD).
 * The whole card opens the conversation, where the deal's status and actions live.
 */
export function DealCard({ deal, onChange, plain, ledger, tile }: { tile?: boolean; ledger?: boolean; deal: Deal; onChange: (d: Deal) => void; plain?: boolean }) {
  const money = useMoney();
  const item = deal.items[0];
  // A real link (the title) rather than a clickable <article role="link"> wrapping buttons: links and buttons can't
  // be nested for assistive tech. Its ::after covers the card, so a click anywhere still opens the conversation;
  // the quick actions sit above it. /deals/:id opens (or creates) the deal's thread.
  const title = `${item?.title ?? "Сделка"}${deal.items.length > 1 ? ` и ещё ${deal.items.length - 1}` : ""}`;
  const href = deal.threadId ? `/messages/${encodeURIComponent(deal.threadId)}` : `/deals/${encodeURIComponent(deal.id)}`;
  return (
    <article data-tile={tile ? "" : undefined}
      className={clsx(
        tile ? "flex flex-col gap-3 p-2.5 md:p-4" : "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3",
        "relative cursor-pointer has-[.deal-open:focus-visible]:ring-3 has-[.deal-open:focus-visible]:ring-indigo/40",
        ledger && !tile && "lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center lg:px-7 lg:py-6",
        // `plain`: a row in a list (wardrobe "Требует действия"), not a raised card; the status goes without saying there.
        tile ? "rounded-2xl bg-surface shadow-[var(--shadow-paper)]" : plain ? "py-4" : "rise rounded-3xl bg-surface p-4 shadow-[var(--shadow-paper)] transition duration-200 hover:brightness-95 md:p-5",
      )}
    >
      <div className={clsx("self-start overflow-hidden rounded-xl bg-skeleton", tile ? "w-full" : plain ? "w-16" : "w-20")} style={{ aspectRatio: tile ? "1" : "4 / 5" }}>
        {item?.cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={tile ? item.cover.urls.m : item.cover.urls.s} alt="" className={tile ? "size-full object-cover" : "size-full object-contain object-top"} />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 [overflow-wrap:anywhere]">
        {!plain && (
          <div className="flex flex-wrap items-center gap-2">
            {ledger && <span className="text-xs tabular text-muted">№{deal.number}</span>}
            <DealBadge status={deal.status} role={deal.role} />
            {deal.erip && <span className="text-xs text-indigo">ЕРИП · {({pending:"ожидает оплаты", review:"проверка чека", paid:"оплачено", rejected:"платёж не найден"})[deal.erip.status]}</span>}
          </div>
        )}
        <p className={tile ? "font-semibold leading-tight" : "truncate font-medium"}>
          <Link href={href} aria-label={`${title} — открыть переписку`} className="deal-open outline-none after:absolute after:inset-0 after:content-['']">
            {title}
          </Link>
          {deal.items.length === 1 && item?.size && <span className="text-ink-2">, {item.size}</span>}
        </p>
        <p className="text-sm text-ink-2">
          {deal.role === "seller" ? (
            <>
              {deal.counterpart.displayName ? deal.counterpart.displayName + " · " : ""}@{deal.counterpart.username}{ledger && deal.status !== "PENDING_SELLER" ? " · " : " хочет купить за "}<b className="tabular text-ink">{money.format(deal.priceTotal)}</b>
            </>
          ) : (
            <>
              {ledger ? "Продавец " : <><b className="tabular text-ink">{money.format(deal.priceTotal)}</b> · </>}{deal.counterpart.displayName ? deal.counterpart.displayName + " · " : ""}@{deal.counterpart.username}
            </>
          )}
        </p>
        <p className="text-xs text-muted">
          <DeliveryLabel method={deal.deliveryMethod} />
          {deal.deliveryPayer && " · " + paymentLabel(deal.deliveryPayer)}
          {deal.sellerCity ? `, ${deal.sellerCity}` : ""} · {timeAgo(deal.createdAt)}
        </p>
      </div>
      <div className={clsx("relative z-10 col-span-full justify-self-start empty:hidden", tile && deal.role === "buyer" && "[&>div>button]:ml-auto", tile && "w-full [&>div]:flex-wrap! [&>div>*]:max-w-full [&>div>*]:whitespace-normal [&>div>*]:px-2 [&>div>*]:h-auto [&>div>*]:min-h-9 [&>div>*]:py-1 [&>div>*]:text-xs", ledger && !tile && "lg:col-auto lg:max-w-[420px] lg:justify-self-end")}>
        <DealActions deal={deal} onChange={onChange} compact />
      </div>
    </article>
  );
}
