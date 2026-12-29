"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { api, ApiError } from "@/lib/api";
import { uploadPhoto } from "@/lib/upload";
import { PaymentTree, TreeEditor } from "./erip-tree";
import type { Deal, Me, EripTree } from "@/lib/types";
import { useSession } from "./session";
import { useToast } from "./toast";
import { Button, Input, Modal, IconCheckCircle } from "./ui";

function PaymentLink({ url, preview = false }: { url: string; preview?: boolean }) {
  const [expanded, expand] = useState(false);
  return (
    <div className="grid min-w-0 justify-items-center gap-3">
      <QRCodeSVG value={url} size={208} marginSize={4} className={preview || expanded ? "h-auto max-w-full rounded-xl" : "hidden h-auto max-w-full rounded-xl md:block"} />
      {!preview && <button type="button" className="py-1 text-indigo md:hidden" aria-expanded={expanded} onClick={() => expand(!expanded)}>
        {expanded ? "Скрыть QR-код" : "Показать QR-код"}
      </button>}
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
  const [tree, setTree] = useState<EripTree | null>(null);
  const [editing, edit] = useState(false);
  const connected = !!(me.eripUrl || me.eripTree);
  const url = link.trim();
  const valid = /^https:\/\/pay\.raschet\.by\/\?[^\s#\\]+$/.test(url) && url.length <= 900;
  async function save(eripUrl: string | null, eripTree: EripTree | null) {
    wait(true);
    fail("");
    try {
      await api("/users/me", { method: "PATCH", body: { eripUrl, eripTree } });
      await refresh();
      show(false);
      toast(eripUrl || eripTree ? "Настройки ЕРИП сохранены" : "ЕРИП отключён для новых заказов");
    } catch (e) {
      fail(e instanceof ApiError ? e.fields?.eripUrl || Object.values(e.fields ?? {})[0] || e.message : "Не удалось сохранить");
    } finally { wait(false); }
  }
  return <>
    <button type="button" className="flex w-full items-center justify-between gap-3 rounded-3xl border border-line bg-surface p-5 text-left"
      onClick={() => { setLink(me.eripUrl ?? ""); setTree(me.eripTree ?? null); edit(false); fail(""); show(true); }}>
      <b>ЕРИП</b>
      <span className="flex items-center gap-1 text-sm text-indigo">{connected ? <><IconCheckCircle /> Подключено</> : "Подключить →"}</span>
    </button>
    <Modal open={open} title="Оплата через ЕРИП" onClose={() => !busy && show(false)}>
      {editing ? <TreeEditor initial={tree} cancel={() => edit(false)} done={value => { setTree(value); edit(false); fail(""); }} /> :
      <div className="grid gap-4">
        {tree && <PaymentTree key={tree.account} tree={tree} />}
        <div className="flex justify-between gap-2">
          <button type="button" disabled={busy} className="py-2 font-semibold text-indigo" onClick={() => edit(true)}>
            {tree ? "Изменить дерево" : "＋ Добавить дерево ЕРИП"}
          </button>
          {tree && <button type="button" disabled={busy} className="text-sm text-shu" onClick={() => setTree(null)}>Убрать</button>}
        </div>
        <Input caption="Постоянная ссылка ЕРИП для QR" type="url" maxLength={900} value={link} onChange={e => { setLink(e.target.value); fail(""); }} />
        {url && !valid && <p className="text-sm text-shu">Нужна ссылка вида https://pay.raschet.by/?…</p>}
        {valid && <PaymentLink url={url} preview />}
        <p className="text-sm text-muted">Можно оставить только дерево или ссылку. Если указаны оба способа, проверьте, что получатель один. Реквизиты увидит покупатель после принятия заказа.</p>
        {error && <p role="alert" className="text-shu">{error}</p>}
        <Button block disabled={busy || (url ? !valid : !tree)} loading={busy} onClick={() => void save(url || null, tree)}>{connected ? "Сохранить" : "Подключить"}</Button>
        {connected && <button disabled={busy} className="text-sm text-shu" onClick={() => { if (confirm("Отключить ЕРИП для новых заказов?")) void save(null, null); }}>Отключить ЕРИП</button>}
      </div>}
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
    {value && <p className="text-sm text-muted">После подтверждения заказа оплатите вещи напрямую магазину по реквизитам в чате. Доставка отдельно.</p>}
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
  return <section className={"@container mx-auto my-4 grid w-full min-w-0 shrink-0 gap-3 rounded-3xl border border-line bg-surface p-5 text-sm " + (buyer && payment.url && payment.tree ? "max-w-2xl" : "max-w-sm")}>
    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold"><span>ЕРИП · №{deal.number}</span><b className="text-lg">{deal.priceTotal} BYN</b></div>
    {payment.status === "paid" ? <p className="flex items-center gap-2 text-indigo"><IconCheckCircle /> Оплата подтверждена продавцом</p>
      : payment.status === "review" ? buyer ? <p>Чек отправлен. Дождитесь подтверждения магазина.</p> : <>
        <p>Проверьте поступление денег на счёт. Один чек не подтверждает оплату.</p>
        <Button disabled={busy} onClick={() => void submit("confirm")}>Подтвердить оплату</Button>
        <Button disabled={busy} variant="secondary" onClick={() => void submit("reject")}>Платёж не найден</Button>
      </> : buyer && (payment.url || payment.tree || payment.status === "rejected") ? <>
        {payment.status === "rejected" ? <p className="text-shu">Магазин не нашёл платёж. Сверьте чек в чате, не платите повторно.</p> : <>
          <p>Сверьте получателя и сумму в ЕРИП. Перед отправкой чека скройте лишние персональные данные.{payment.url && payment.tree ? " Выберите один способ оплаты." : ""}</p>
          <div className={payment.url && payment.tree ? "grid items-center gap-5 @min-[32rem]:grid-cols-2" : ""}>
            {payment.url && <PaymentLink url={payment.url} />}
            {payment.tree && <PaymentTree tree={payment.tree} />}
          </div>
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
