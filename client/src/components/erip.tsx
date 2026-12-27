"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api, ApiError } from "@/lib/api";
import { uploadPhoto } from "@/lib/upload";
import type { Deal, Me } from "@/lib/types";
import { useSession } from "./session";
import { useToast } from "./toast";
import { Button, Input, Modal, IconCheckCircle } from "./ui";

function PaymentLink({ url, preview = false }: { url: string; preview?: boolean }) {
  return (
    <div className="grid justify-items-center gap-3">
      <QRCodeSVG value={url} size={208} marginSize={4} className={preview ? "rounded-xl" : "hidden rounded-xl md:block"} />
      <a className="rounded-full bg-indigo px-5 py-3 text-center font-semibold text-white" href={url}
        target="_blank" rel="noopener noreferrer">{preview ? "Проверить ссылку" : "Перейти к оплате"}</a>
    </div>
  );
}

export function EripSettings({ me }: { me: Me }) {
  const { refresh } = useSession();
  const toast = useToast();
  const [open, show] = useState(false);
  const [link, setLink] = useState("");
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const url = link.trim();
  const valid = /^https:\/\/pay\.raschet\.by\/\?[^\s#\\]+$/.test(url) && url.length <= 900;
  async function save(eripUrl: string | null) {
    wait(true);
    fail("");
    try {
      await api("/users/me", { method: "PATCH", body: { eripUrl } });
      await refresh();
      show(false);
      toast(eripUrl ? "Настройки ЕРИП сохранены" : "ЕРИП отключён для новых заказов");
    } catch (e) {
      fail(e instanceof ApiError ? e.fields?.eripUrl || e.message : "Не удалось сохранить");
    } finally { wait(false); }
  }
  return <>
    <button type="button" className="flex w-full items-center justify-between gap-3 rounded-3xl border border-line bg-surface p-5 text-left"
      onClick={() => { setLink(me.eripUrl ?? ""); fail(""); show(true); }}>
      <b>ЕРИП</b>
      <span className="flex items-center gap-1 text-sm text-indigo">{me.eripUrl ? <><IconCheckCircle /> Подключено</> : "Подключить →"}</span>
    </button>
    <Modal open={open} title="Оплата через ЕРИП" onClose={() => !busy && show(false)}>
      <div className="grid gap-4">
        <p className="text-sm">Вставьте постоянную ссылку вашей услуги ЕРИП. Ссылка на разовый счёт не подходит. Проверьте получателя перед сохранением.</p>
        <Input caption="Платёжная ссылка" type="url" maxLength={900} value={link} onChange={e => { setLink(e.target.value); fail(""); }} />
        {url && !valid && <p className="text-sm text-shu">Нужна ссылка вида https://pay.raschet.by/?…</p>}
        {valid && <PaymentLink url={url} preview />}
        <p className="text-sm text-muted">Покупатель увидит ссылку после подтверждения заказа. Сумму и поступление денег проверяете вы. Оплата при получении останется доступной.</p>
        {error && <p role="alert" className="text-shu">{error}</p>}
        <Button block disabled={!valid || busy} loading={busy} onClick={() => void save(url)}>{me.eripUrl ? "Сохранить" : "Подключить"}</Button>
        {me.eripUrl && <button disabled={busy} className="text-sm text-shu" onClick={() => { if (confirm("Отключить ЕРИП для новых заказов?")) void save(null); }}>Отключить ЕРИП</button>}
      </div>
    </Modal>
  </>;
}

export function PaymentChoice({ value, change }: { value: boolean; change: (v: boolean) => void }) {
  return <fieldset className="space-y-2">
    <legend className="font-semibold">Оплата</legend>
    <div className="flex flex-wrap gap-2">
      {["При получении", "ЕРИП"].map((label, i) => <button key={label} type="button" aria-pressed={value === !!i}
        className="rounded-full border border-line px-4 py-2 text-sm aria-pressed:bg-indigo aria-pressed:text-white"
        onClick={() => change(!!i)}>{label}</button>)}
    </div>
    {value && <p className="text-sm text-muted">После подтверждения заказа оплатите вещи напрямую магазину по ссылке в чате. Доставка отдельно.</p>}
  </fieldset>;
}

export function EripCard({ deal, threadId, update }: { deal: Deal; threadId: string; update: (d?: Deal) => void }) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [file, select] = useState<File | null>(null);
  const payment = deal.erip;
  if (!payment || deal.status !== "WAITING_HANDOVER") return null;
  const buyer = deal.role === "buyer";
  async function submit(action: "receipt" | "confirm" | "reject") {
    if (!payment || busy) return;
    if (action === "confirm" && !confirm(`Вы проверили поступление ${deal.priceTotal} BYN на счёт магазина?`)) return;
    wait(true);
    fail("");
    try {
      const photo = action === "receipt" && file ? await uploadPhoto(file, undefined, undefined, "chat") : null;
      const result = await api<Deal>(`/requests/${deal.id}/erip`, { body: { action, threadId, receiptId: payment.receiptId, photoId: photo?.id } });
      select(null);
      update(result);
    } catch (e) {
      fail(e instanceof ApiError ? e.message : "Проверьте статус заказа и попробуйте ещё раз");
      update();
    } finally { wait(false); }
  }
  return <section className="mx-auto my-4 grid w-full max-w-sm shrink-0 gap-3 rounded-3xl border border-line bg-surface p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold"><span>ЕРИП · №{deal.number}</span><b className="text-lg">{deal.priceTotal} BYN</b></div>
    {payment.status === "paid" ? <p className="flex items-center gap-2 text-indigo"><IconCheckCircle /> Оплата подтверждена продавцом</p>
      : payment.status === "review" ? buyer ? <p>Чек отправлен. Дождитесь подтверждения магазина.</p> : <>
        <p>Проверьте поступление денег на счёт. Один чек не подтверждает оплату.</p>
        <Button disabled={busy} onClick={() => void submit("confirm")}>Подтвердить оплату</Button>
        <Button disabled={busy} variant="secondary" onClick={() => void submit("reject")}>Платёж не найден</Button>
      </> : buyer && payment.url ? <>
        {payment.status === "rejected" ? <p className="text-shu">Магазин не нашёл платёж. Сверьте чек в чате, не платите повторно.</p> : <>
          <p>Сверьте получателя и сумму в ЕРИП. Если нужен номер счёта, уточните его у магазина.</p>
          <PaymentLink url={payment.url} />
        </>}
        <p className="text-xs text-muted">Перед отправкой скройте на чеке баланс и лишние реквизиты.</p>
        <label className="relative cursor-pointer truncate rounded-2xl border border-dashed border-line-strong p-3 text-center text-indigo focus-within:ring-2">
          {file?.name ?? "＋ Прикрепить фото чека"}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={e => select(e.target.files?.[0] ?? null)} />
        </label>
        {file && <Button loading={busy} onClick={() => void submit("receipt")}>Отправить чек в чат</Button>}
      </> : <p>{payment.status === "rejected" ? "Ожидаем уточнения от покупателя" : "Ожидаем оплату и чек покупателя"}</p>}
    {error && <p role="alert" className="text-shu">{error}</p>}
  </section>;
}
