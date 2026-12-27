"use client";
import { Select } from "@/components/select";
import { paymentLabel } from "@/components/shipping";
import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { api, ApiError } from "@/lib/api";
import { RequireAuth } from "@/components/require-auth";
import { TitleWithKanji } from "@/components/sections";
import { Button, EmptyState, ErrorState, Input, Modal, Spinner } from "@/components/ui";
import { Furoshiki } from "@/components/shop/furoshiki";
import {
  card,
  carriers,
  chip,
  formatAddress,
  formatBox,
  useShippingProfile,
  type Recipient,
} from "@/components/shipping";
import type { SavedDraft } from "@/components/shipping-services";
import type { DeliveryEvent } from "@/components/delivery-history";
import { useToast } from "@/components/toast";

type Row = {
  id: string;
  number: number;
  status: string;
  recipient: Recipient | null;
  deliveryPoint: string | null;
  contactPhone: string | null;
  trackingNumber: string | null;
  shipment: SavedDraft | null;
  deliveryLog: DeliveryEvent[];
  items: { listingId: string; listing: { title: string } }[];
};
const recipient = (r: Row) =>
  r.recipient
    ? formatAddress(r.recipient) + " · " + paymentLabel(r.recipient.payer)
    : [r.deliveryPoint, r.contactPhone].filter(Boolean).join(", ");
const title = (r: Row) => r.items.map((i) => i.listing.title + " · " + i.listingId).join(", ");
const sender = (r: Row) => (r.shipment ? Object.values(r.shipment.origin).join(", ") : "");
function printSheets(rows: Row[]) {
  const win = window.open("", "_blank");
  if (!win) throw Error("Разрешите открытие окна для печати");
  win.opener = null;
  const doc = win.document;
  doc.title = "Ichiba — адресные листы";
  const style = doc.createElement("style");
  style.textContent =
    "@page{size:A4;margin:12mm}body{margin:0;font:14pt Georgia;color:#172b4c}article{box-sizing:border-box;border:1px dashed #817966;padding:9mm;min-height:127mm;overflow-wrap:anywhere;break-inside:avoid}article:nth-child(2n){break-after:page}h2{margin:0 0 8mm}small{font-size:10pt;color:#565656}p{margin:2mm 0 6mm}";
  doc.head.append(style);
  for (const row of rows) {
    const el = doc.createElement("article");
    const line = (tag: string, value: string) => {
      const node = doc.createElement(tag);
      node.textContent = value;
      el.append(node);
    };
    line("h2", "Ichiba · № " + row.number);
    line("small", "Получатель");
    line("p", recipient(row));
    if (row.shipment) {
      line("small", "Отправитель");
      line("p", sender(row));
      line("p", formatBox(row.shipment.parcel));
    }
    if (row.trackingNumber) line("p", "Трек " + row.trackingNumber);
    line("small", "Адресный лист для упаковки. Официальная накладная оформляется отдельно.");
    doc.body.append(el);
  }
  win.focus();
  win.print();
}
async function invoices(rows: Row[]) {
  const { PDFDocument } = await import("pdf-lib");
  const result = await PDFDocument.create();
  for (const row of rows) {
    const res = await fetch("/api/shipping/cdek/" + row.id + "/invoice.pdf", { cache: "no-store" });
    if (!res.ok) throw Error("Накладная № " + row.number + " ещё не готова. Повторите позже.");
    const pdf = await PDFDocument.load(await res.arrayBuffer());
    for (const page of await result.copyPages(pdf, pdf.getPageIndices())) result.addPage(page);
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([new Uint8Array(await result.save())], { type: "application/pdf" }));
  link.download = "ichiba-cdek.pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
export default function Page() {
  return <RequireAuth reason="чтобы открыть отправления">{(me) => <Desk key={me.id} userId={me.id} />}</RequireAuth>;
}
function Desk({ userId }: { userId: string }) {
  const [expanded, expand] = useState(false);
  const [pages, page] = useState<number[]>([]);
  const [filter, select] = useState("WAITING_HANDOVER"),
    [service, carrier] = useState("");
  const [selected, mark] = useState<string[]>([]);
  const [tracks, record] = useState<Record<string, string>>({});
  const [busy, wait] = useState(false),
    [template, pick] = useState(0),
    [query, search] = useState("");
  const [messages, note] = useState<Record<string, string>>({});
  const toast = useToast();
  const { data: profile } = useShippingProfile(userId);
  const [payer, setPayer] = useState("");
  const [term, commit] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => commit(query.trim()), 220);
    return () => clearTimeout(timer);
  }, [query]);
  const params = {
    after: pages.at(-1),
    tab: filter,
    carrier: service || undefined,
    payer: payer || undefined,
    search: term,
  };
  type Result = { rows: Row[]; next: number | null; totals: Record<string, number> };
  const { data, error, mutate, isLoading } = useSWR<Result>(
    ["/shipping/desk/search", userId, params],
    () => api<Result>("/shipping/desk/search", { body: params }),
    { keepPreviousData: true },
  );
  const pending = isLoading || term !== query.trim();
  const options = profile?.dispatch?.templates ?? [];
  const returns = filter === "RETURNS";
  const rows = pending ? [] : (data?.rows ?? []).filter((r) => returns || r.status === filter);
  const chosen = rows.filter((r) => selected.includes(r.id));
  const preparing = filter === "WAITING_HANDOVER";
  const canDraft = chosen.length > 0 && chosen.every((r) => !r.shipment);
  const registered = chosen.length > 0 && chosen.every((r) => r.shipment?.mode === "CDEK");
  const ready = registered && chosen.every((r) => r.shipment?.invoiceId);
  function resetFilters() {
    page([]);
    reset();
  }
  function reset() {
    expand(false);
    mark([]);
    note({});
  }
  async function batch(action: "draft" | "track" | "invoice" | "copy" | "pdf") {
    if (!chosen.length || busy) return;
    if (
      action === "track" &&
      !window.confirm("Все выбранные посылки уже переданы службе? Покупатели получат трек-номера.")
    )
      return;
    wait(true);
    note({});
    try {
      if (action === "pdf") {
        await invoices(chosen);
        return;
      }
      if (action === "copy") {
        const body = chosen
          .map(
            (r) =>
              "Заказ № " +
              r.number +
              " · " +
              (r.recipient ? carriers[r.recipient.carrier] : "Доставка") +
              "\nОткуда: " +
              sender(r) +
              "\nКуда: " +
              recipient(r) +
              "\n" +
              (r.shipment ? formatBox(r.shipment.parcel) : ""),
          )
          .join("\n\n");
        await navigator.clipboard.writeText(body);
        toast("Данные для вызова курьера скопированы");
        return;
      }
      const errors: Record<string, string> = {};
      for (const r of chosen) {
        try {
          if (action === "draft")
            await api("/shipping/" + r.id + "/draft", { method: "PUT", body: { ...options[template], onlyNew: true } });
          if (action === "track")
            await api("/requests/" + r.id + "/tracking", { body: { trackingNumber: tracks[r.id]?.trim() } });
          if (action === "invoice" && !r.shipment?.invoiceId)
            await api("/shipping/cdek/" + r.id + "/invoice", { body: {} });
        } catch (e) {
          errors[r.id] = e instanceof ApiError ? e.message : "Не удалось сохранить. Обновите список";
        }
      }
      expand(false);
      note(errors);
      if (action !== "invoice") mark(Object.keys(errors));
      toast("Обработано " + (chosen.length - Object.keys(errors).length) + " из " + chosen.length);
      await mutate();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Операция не выполнена", { tone: "error" });
    } finally {
      wait(false);
    }
  }
  const actions = !returns && (
    <aside id="shipment-actions" className={card + " grid gap-4 lg:sticky lg:top-24"}>
      <h2 className="text-xl font-bold">Выбрано · {chosen.length}</h2>
      {preparing && (
        <>
          {options.length ? (
            <>
              <Select
                aria-label="Упаковка"
                value={String(template)}
                onChange={(value) => pick(Number(value))}
                options={options.map((p, i) => ({ value: String(i), label: `${p.name} · ${p.weight} г` }))}
              />
              <Button disabled={busy || !canDraft || !options[template]} onClick={() => batch("draft")}>
                Создать черновики
              </Button>
              <p className="text-xs text-ink-2">Выберите заказы без черновиков. Один шаблон на каждую посылку.</p>
            </>
          ) : (
            <Link href="/settings/shipping#dispatch" className="text-indigo underline">
              Добавить шаблон упаковки
            </Link>
          )}
          <Button
            variant="secondary"
            disabled={busy || !chosen.length || chosen.some((r) => !r.shipment)}
            onClick={() => batch("copy")}
          >
            Данные для курьера
          </Button>
          <p className="text-xs text-ink-2">
            Скопируйте данные и оформите вызов в службе. Отметьте вызов в карточке заказа.
          </p>
          <Button
            disabled={
              busy ||
              !chosen.length ||
              chosen.some((r) => (tracks[r.id]?.trim().length ?? 0) < 4) ||
              new Set(chosen.map((r) => tracks[r.id]?.trim())).size !== chosen.length
            }
            onClick={() => batch("track")}
          >
            Передать треки
          </Button>
          <p className="text-xs text-ink-2">Укажите отдельный трек для каждого заказа после передачи посылок.</p>
        </>
      )}
      <Button
        variant="secondary"
        disabled={busy || !chosen.length}
        onClick={() => {
          try {
            printSheets(chosen);
          } catch {
            toast("Разрешите открытие окна печати", { tone: "error" });
          }
        }}
      >
        Печать адресных листов
      </Button>
      <p className="text-xs text-ink-2">В окне печати можно сохранить один PDF. Это листы для упаковки.</p>
      {registered && (
        <Button disabled={busy} onClick={() => batch(ready ? "pdf" : "invoice")}>
          {ready ? "Накладные СДЭК в PDF" : "Запросить накладные"}
        </Button>
      )}
      {busy && <p role="status">Обрабатываем отправления…</p>}
    </aside>
  );
  if (error) return <ErrorState message="Не удалось открыть отправления" onRetry={() => mutate()} />;
  if (!data)
    return (
      <div className="py-16 text-center">
        <Spinner />
      </div>
    );
  return (
    <main className="mx-auto max-w-5xl space-y-4 px-4 py-6 md:space-y-6 md:py-8">
      <div className="flex flex-wrap justify-between gap-2 text-sm text-indigo">
        <Link href="/sales">← Продажи</Link>
        <Link href="/settings/shipping#dispatch">Настроить отправку →</Link>
      </div>
      <TitleWithKanji kanji="発送">
        <h1 className="text-3xl font-bold md:text-4xl">Отправления</h1>
      </TitleWithKanji>
      {!data.rows.length &&
      !pages.length &&
      !data.next &&
      !Object.values(data.totals ?? {}).some(Boolean) &&
      !query &&
      !service &&
      !payer ? (
        <EmptyState art={<Furoshiki className="mb-2 h-36" />} title="Отправлений пока нет" />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {[
              ["WAITING_HANDOVER", "К отправке"],
              ["IN_TRANSIT", "В пути"],
              ["RETURNS", "Возвраты"],
            ].map(([key, label]) => (
              <button
                key={key}
                disabled={busy}
                aria-pressed={filter === key}
                className={chip(filter === key)}
                onClick={() => {
                  select(key);
                  resetFilters();
                }}
              >
                {label}
                {data.totals && <span className="ml-1.5 tabular-nums opacity-80">{data.totals[key]}</span>}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-[2fr_1fr_1fr]">
            <Input
              type="search"
              aria-label="Поиск отправлений"
              maxLength={100}
              disabled={busy}
              className="col-span-2 lg:col-span-1 lg:h-13"
              placeholder="Заказ, трек, вещь или получатель"
              value={query}
              onChange={(e) => {
                search(e.target.value);
                resetFilters();
              }}
            />
            <Select
              disabled={busy}
              aria-label="Служба"
              value={service}
              onChange={(value) => {
                carrier(value);
                resetFilters();
              }}
              options={[
                { value: "", label: "Все службы" },
                ...Object.entries(carriers).map(([value, label]) => ({ value, label })),
              ]}
            />
            <Select
              disabled={busy}
              aria-label="Оплата доставки"
              value={payer}
              onChange={(v) => {
                setPayer(v);
                resetFilters();
              }}
              options={[
                { value: "", label: "Кто платит" },
                { value: "BUYER", label: "Покупатель" },
                { value: "SELLER", label: "Продавец" },
              ]}
            />
          </div>
          {pending ? (
            <div role="status" className="py-10 text-center">
              <Spinner />
            </div>
          ) : !rows.length ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              {query.trim() || service || payer ? (
                <>
                  <p>Нет подходящих заказов</p>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      search("");
                      carrier("");
                      setPayer("");
                      resetFilters();
                    }}
                  >
                    Сбросить фильтры
                  </Button>
                </>
              ) : (
                <p>
                  {preparing
                    ? "Нет заказов к отправке"
                    : returns
                      ? "Заявок на возврат пока нет"
                      : "Нет отправлений в пути"}
                </p>
              )}
            </div>
          ) : (
            <div
              className={"grid grid-cols-1 items-start gap-5 " + (returns ? "" : "lg:grid-cols-[minmax(0,1fr)_320px]")}
            >
              <div className="grid min-w-0 gap-3">
                {!returns && (
                  <div className="sticky top-16 z-10 flex items-center justify-between gap-2 rounded-2xl bg-surface px-3 py-2 shadow-[var(--shadow-paper)] lg:static">
                    <button
                      disabled={busy}
                      className="text-left text-sm text-indigo underline"
                      onClick={() => mark(chosen.length === rows.length ? [] : rows.map((r) => r.id))}
                    >
                      {chosen.length === rows.length ? "Снять выделение" : "Выбрать все на странице"}
                    </button>
                    {chosen.length > 0 && (
                      <button
                        onClick={() => expand(true)}
                        className="rounded-full bg-indigo px-3 py-2 text-sm text-white lg:hidden"
                      >
                        Действия · {chosen.length}
                      </button>
                    )}
                  </div>
                )}
                {rows.map((r) => (
                  <article
                    key={r.id}
                    className={card + " grid gap-3 break-words " + (selected.includes(r.id) ? "border-indigo" : "")}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-3 font-bold">
                        {!returns && (
                          <input
                            type="checkbox"
                            className="size-5 accent-indigo"
                            disabled={busy}
                            aria-label={"Выбрать заказ № " + r.number}
                            checked={selected.includes(r.id)}
                            onChange={(e) =>
                              mark(e.target.checked ? [...selected, r.id] : selected.filter((x) => x !== r.id))
                            }
                          />
                        )}
                        № {r.number}
                      </label>
                      <Link className="text-sm text-indigo underline" href={"/shipping/" + r.id}>
                        Открыть →
                      </Link>
                    </div>
                    <p className="font-medium">{title(r)}</p>
                    {r.recipient ? (
                      <div className="grid gap-1 border-t border-dashed border-line pt-3 text-sm">
                        <p className="font-medium text-indigo">
                          {carriers[r.recipient.carrier]} · {r.recipient.city}
                        </p>
                        <p className="text-ink-2">
                          {r.recipient.kind === "POINT" ? "Отделение" : "До двери"} · {r.recipient.address}{" "}
                          {r.recipient.postalCode}
                        </p>
                        <p className="text-ink-2">
                          {r.recipient.name} · {r.recipient.phone}
                        </p>
                      </div>
                    ) : (
                      <p className="text-sm text-ink-2">{recipient(r)}</p>
                    )}
                    {r.recipient?.payer && (
                      <span className="w-fit rounded-full bg-indigo/10 px-3 py-1 text-xs font-medium text-indigo">
                        {paymentLabel(r.recipient.payer)}
                      </span>
                    )}
                    {r.shipment && (
                      <p className="text-sm">
                        {r.shipment.mode === "CDEK"
                          ? "Зарегистрировано"
                          : r.shipment.mode === "SUBMITTING"
                            ? "Проверьте регистрацию"
                            : "Черновик"}{" "}
                        · {formatBox(r.shipment.parcel)}
                      </p>
                    )}
                    {r.deliveryLog?.length > 0 && <p className="text-sm text-indigo">{r.deliveryLog.at(-1)?.title}</p>}
                    {preparing ? (
                      <Input
                        caption="Трек-номер после передачи"
                        aria-label={`Трек-номер заказа № ${r.number}`}
                        maxLength={40}
                        disabled={busy}
                        value={tracks[r.id] ?? ""}
                        onChange={(e) => record({ ...tracks, [r.id]: e.target.value })}
                      />
                    ) : (
                      <b>{r.trackingNumber}</b>
                    )}
                    {messages[r.id] && (
                      <p role="alert" className="text-shu">
                        {messages[r.id]}
                      </p>
                    )}
                  </article>
                ))}
              </div>
              {expanded ? (
                <Modal open title="Действия с отправлениями" onClose={() => expand(false)}>
                  {actions}
                </Modal>
              ) : (
                actions
              )}
            </div>
          )}
          <div className="flex justify-between gap-3">
            {pages.length > 0 && (
              <Button
                disabled={busy}
                variant="secondary"
                onClick={() => {
                  page(pages.slice(0, -1));
                  reset();
                }}
              >
                Назад
              </Button>
            )}
            {!pending && data.next && (
              <Button
                disabled={busy}
                onClick={() => {
                  page([...pages, data.next!]);
                  reset();
                }}
              >
                Следующие заказы
              </Button>
            )}
          </div>
        </>
      )}
    </main>
  );
}
