"use client";
import { IconArrowUpRight } from "@/components/ui";
import { paymentLabel } from "@/components/shipping";
import { Registration, Rate, type SavedDraft } from "@/components/shipping-services";
import { DeliveryHistory, type DeliveryEvent } from "@/components/delivery-history";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { RequireAuth } from "@/components/require-auth";
import { Button, ErrorState, Spinner, Field, Input } from "@/components/ui";
import { TitleWithKanji } from "@/components/sections";
import { useToast } from "@/components/toast";
import { api, ApiError } from "@/lib/api";
import type { Deal, Me, RequestStatus } from "@/lib/types";
import {
  card,
  chip,
  box,
  ParcelFields,
  formatAddress,
  formatBox,
  route,
  useShippingProfile,
  type Recipient,
  type Parcel,
} from "@/components/shipping";

type Order = Deal & { deliveryLog?: DeliveryEvent[]; recipient: Recipient | null; shipment: SavedDraft | null };
const stages: Record<RequestStatus, string> = {
  CREATED: "Создано",
  COUNTER_OFFERED: "Встречное предложение",
  PENDING_SELLER: "Заявка создана",
  ACCEPTED: "Заказ принят",
  WAITING_PAYMENT: "Ожидается оплата",
  WAITING_HANDOVER: "Подготовка к отправке",
  HANDED_OVER: "Передано",
  IN_TRANSIT: "В пути",
  RECEIVED: "Получено",
  COMPLETED: "Сделка завершена",
  DISPUTED: "Открыт спор",
  DECLINED: "Заявка отклонена",
  CANCELLED: "Отменено",
};
const date = (v: string) =>
  new Date(v).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return (
    <RequireAuth reason="чтобы посмотреть доставку">{(me) => <Shipment key={id + me.id} id={id} me={me} />}</RequireAuth>
  );
}
function Shipment({ id, me }: { id: string; me: Me }) {
  const {
    data: d,
    error,
    mutate,
  } = useSWR<Order>(["/requests/" + id, me.id], () => api<Order>("/requests/" + id), { refreshInterval: 30000 });
  const seller = d?.role === "seller";
  const profile = useShippingProfile(seller ? me.id : undefined);
  const toast = useToast();
  const [chosen, pick] = useState<Parcel>();
  const [track, enter] = useState("");
  const [busy, wait] = useState(false);
  if (error || (d && d.deliveryMethod !== "DELIVERY"))
    return <ErrorState message="Доставка недоступна" onRetry={() => mutate()} />;
  if (!d)
    return (
      <div className="py-16 text-center">
        <Spinner />
      </div>
    );
  const settings = profile.data?.dispatch;
  const parcel = chosen ?? d.shipment?.parcel ?? settings?.templates[0] ?? box;
  const address = d.recipient
    ? formatAddress(d.recipient)
    : [d.deliveryPoint, d.counterpart.phone].filter(Boolean).join(", ");
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Скопировано");
    } catch {
      toast("Выделите текст и скопируйте вручную", { tone: "error" });
    }
  }
  async function save(handover: boolean) {
    wait(true);
    try {
      if (handover) await api("/requests/" + id + "/tracking", { body: { trackingNumber: track } });
      else await api("/shipping/" + id + "/draft", { method: "PUT", body: parcel });
      toast(handover ? "Трек-номер отправлен покупателю" : "Упаковка сохранена");
      await mutate();
      if (!handover) pick(undefined);
    } catch (e) {
      toast(e instanceof ApiError ? Object.values(e.fields)[0] || e.message : "Не удалось сохранить", { tone: "error" });
    } finally {
      wait(false);
    }
  }
  const preparing = seller && d.status === "WAITING_HANDOVER";
  const carrier = d.recipient?.carrier;
  const manual = !d.shipment?.mode || d.shipment.mode === "MANUAL";
  const sites = { BELPOST: "https://belpost.by/", EUROPOST: "https://evropochta.by/", CDEK: "https://cdek.by/" };
  const origin = d.shipment?.origin ?? (d.recipient && settings?.origins?.[d.recipient.carrier]) ?? settings?.origin;
  const showRecipient = !!address && (!seller || !["PENDING_SELLER", "DECLINED", "CANCELLED", "ACCEPTED"].includes(d.status));
  const fields = d.recipient
    ? [
        ["Имя", d.recipient.name],
        ["Телефон", d.recipient.phone],
        ["Город", d.recipient.city],
        [d.recipient.kind === "POINT" ? "Пункт выдачи" : "До двери", d.recipient.address],
        ["Индекс", d.recipient.postalCode],
      ]
    : [["Адрес", d.deliveryPoint], ["Телефон", d.counterpart.phone]];
  return (
    <div className={"mx-auto space-y-6 px-4 py-8 " + (showRecipient ? "max-w-6xl" : "max-w-2xl")}>
      <header className="flex items-center justify-between gap-3 text-sm">
        <Link className="text-ink-2 hover:underline" href={"/deals/" + id}>
          ← К сделке №{d.number}
        </Link>
        <TitleWithKanji className="text-right sm:text-base" kanji="便">
          {carrier ? route(carrier) : "Доставка"}
        </TitleWithKanji>
      </header>
      <div className={showRecipient ? "grid items-start gap-6 lg:grid-cols-[3fr_2fr] lg:gap-12" : ""}>
        <section className={card + " min-w-0 space-y-3 [overflow-wrap:anywhere]"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{stages[d.status]}</h2>
            <span className="ml-auto text-right text-sm text-ink-2">{paymentLabel(d.deliveryPayer)}</span>
          </div>
          <p className="text-ink-2">{d.items.map((i) => i.title).join(" · ")}</p>
          {d.trackingNumber && (
            <div className="border-y border-dashed border-line py-4">
              <p className="text-xs text-ink-2">Трек-номер</p>
              <button
                className="text-left font-bold text-indigo underline underline-offset-4"
                onClick={() => copy(d.trackingNumber!)}
              >
                {d.trackingNumber} ⧉
              </button>
            </div>
          )}
          {!!d.events?.length && (
            <ol aria-label="История сделки" className="ml-2 border-l border-line">
              {d.events?.map((e, i) => (
                <li key={i} className="relative flex flex-wrap justify-between gap-1 py-2 pl-5 text-sm">
                  <span
                    className={
                      "absolute top-3 -left-1.5 size-3 rounded-full " + (i === d.events!.length - 1 ? "bg-shu" : "bg-indigo")
                    }
                  />
                  {stages[e.status]}
                  <time className="text-ink-2">{date(e.at)}</time>
                </li>
              ))}
            </ol>
          )}
        </section>
        {showRecipient && (
          <section className="min-w-0 px-1 lg:pt-6">
            <h2 className="text-lg font-bold">{preparing ? "Проверьте получателя" : "Получатель"}</h2>
            <dl className="mt-2 mb-4 divide-y divide-line text-sm">
              {fields.map(([label, value]) => value && (
                <div key={label} className="grid grid-cols-[6.5rem_1fr] items-baseline gap-3 py-2.5">
                  <dt className="text-ink-2">{label}</dt>
                  <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
            <Button size="sm" variant="secondary" onClick={() => copy(address)}>
              Скопировать данные
            </Button>
          </section>
        )}
      </div>
      <div className="max-w-2xl space-y-6">
        {preparing && manual && (
          <section className={card + " space-y-4 break-words"}>
            <h2 className="text-lg font-bold">Подготовьте посылку</h2>
            {d.shipment && (
              <p className="text-sm text-indigo">
                Сохранено {date(d.shipment.preparedAt)} · {formatBox(d.shipment.parcel)}
              </p>
            )}
            {origin && (
              <p>
                Отправитель · {origin.name}, {origin.phone}, {origin.city}, {origin.address}
              </p>
            )}
            <Link className="block text-sm text-indigo underline" href="/settings#shipping">
              {settings ? "Настроить отправку" : "Заполнить данные отправителя →"}
            </Link>
            {settings && manual && (
              <form
                className="grid gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(false);
                }}
              >
                <div className="flex flex-wrap gap-2">
                  {settings.templates.map((p, i) => (
                    <button type="button" className={chip(p === parcel)} key={i} onClick={() => pick(p)}>
                      {p.name}
                    </button>
                  ))}
                </div>
                {d.recipient && <Rate business={!!me.isBrand} a={d.recipient} weight={parcel.weight} />}
                <ParcelFields value={parcel} onChange={pick} />
                <Button type="submit" loading={busy}>
                  Сохранить упаковку
                </Button>
                <p className="text-sm text-ink-2">
                  Сохранение в Ichiba не отправляет заявку перевозчику.
                </p>
                {d.shipment && !chosen && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      copy(
                        [
                          address,
                          paymentLabel(d.deliveryPayer),
                          origin?.name,
                          origin?.phone,
                          origin?.city,
                          origin?.address,
                          formatBox(d.shipment!.parcel),
                        ].join("\n"),
                      )
                    }
                  >
                    Скопировать данные посылки
                  </Button>
                )}
              </form>
            )}
          </section>
        )}
        {seller && d.recipient?.carrier === "CDEK" && d.shipment && ["WAITING_HANDOVER", "IN_TRANSIT"].includes(d.status) && (
          <Registration
            key={d.shipment.preparedAt}
            id={id}
            sellerId={me.id}
            buyerPays={d.deliveryPayer === "BUYER"}
            draft={d.shipment}
            refresh={() => void mutate()}
            enter={enter}
          />
        )}
        {preparing && carrier && manual && (
          <section className={card + " space-y-3"}>
            <h2 className="font-bold">{carrier === "CDEK" && d.shipment ? "Оформление вручную" : "Оформите отправление"}</h2>
            <p className="text-sm text-ink-2">Передайте посылку в отделение или оформите её на сайте службы. Сохраните трек-номер.</p>
            <a href={sites[carrier]} target="_blank" rel="noreferrer" className="inline-block text-indigo underline underline-offset-4">
              Открыть сайт службы <IconArrowUpRight />
            </a>
          </section>
        )}
        {seller && d.status === "WAITING_HANDOVER" && (
          <form
            className={card + " grid gap-4"}
            onSubmit={(e) => {
              e.preventDefault();
              void save(true);
            }}
          >
            <h2 className="font-bold">После передачи посылки</h2>
            <Field
              label="Трек-номер"
              htmlFor="tracking"
              hint="Укажите номер из квитанции. Покупатель получит уведомление."
            >
              <Input
                id="tracking"
                required
                minLength={4}
                maxLength={40}
                value={track}
                onChange={(e) => enter(e.target.value)}
              />
            </Field>
            <Button type="submit" loading={busy}>
              Отправить трек покупателю
            </Button>
          </form>
        )}
        <DeliveryHistory deal={d} refresh={() => void mutate()} />
      </div>
    </div>
  );
}
