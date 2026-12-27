"use client";
import { useState } from "react";
import { ConnectionInfo } from "@/components/shipping-services";
import { Button, Spinner, ErrorState, Modal, IconCheck, IconChevronRight } from "@/components/ui";
import { useToast } from "@/components/toast";
import { api, ApiError } from "@/lib/api";
import type { Me } from "@/lib/types";
import {
  blank,
  box,
  card,
  chip,
  codes, carriers, type Carrier, type Origin, type Parcel,
  route,
  formatBox,
  ContactFields,
  RecipientFields,
  ParcelFields,
  useShippingProfile,
  type Profile,
  type Dispatch,
  type Recipient,
} from "@/components/shipping";

type ShippingPart = "both" | "sending" | "receiving";

export function ShippingSettings({ me, part = "both" }: { me: Me; part?: ShippingPart }) {
  const { data, error, mutate } = useShippingProfile(me.id);
  if (error) return <ErrorState message="Не удалось загрузить адреса" onRetry={() => mutate()} />;
  if (!data)
    return (
      <div className="py-16 text-center">
        <Spinner />
      </div>
    );
  return (
    <Book key={me.id} me={me} profile={data} part={part} update={(p) => void mutate(p, false)} />
  );
}
function Book({
  me,
  profile,
  part,
  update,
}: {
  me: Me;
  profile: Profile;
  part: ShippingPart;
  update: (v: Profile) => void;
}) {
  const toast = useToast();
  const [editing, set] = useState<{ index: number; a: Recipient } | null>(null);
  const [busy, wait] = useState(false);
  const [service, setService] = useState<{ code: Carrier; origin: Origin } | null>(null);
  const [parcel, setParcel] = useState<{ index: number; value: Parcel } | null>(null);
  const d = profile.dispatch;
  const excluded = profile.disabledCarriers ?? [];
  function toggleCarrier(code: Carrier) {
    const disabledCarriers = excluded.includes(code) ? excluded.filter(k => k !== code) : [...excluded, code];
    void save({ ...profile, disabledCarriers });
  }
  const connected = service && d?.carriers.includes(service.code);
  function openService(code: Carrier) {
    const origin = d?.origins?.[code] ?? d?.origin ?? { name: "", phone: me.phone ?? "", city: me.city ?? "", address: "" };
    setService({ code, origin });
  }
  function connect(code: Carrier, origin: Origin) {
    const enabled = d?.carriers ?? [];
    // Snapshot legacy senders before updating the default for future connections.
    const origins = Object.fromEntries(enabled.map(k => [k, d?.origins?.[k] ?? d?.origin]));
    void save({ ...profile, dispatch: {
      ...d, origin, origins: { ...origins, [code]: origin },
      carriers: enabled.includes(code) ? enabled : [...enabled, code], templates: d?.templates ?? [],
    } });
  }
  function disconnect(code: Carrier) {
    if (!d || d.carriers.length < 2 || !confirm("Отключить службу для новых заказов?")) return;
    const remaining = d.carriers.filter(k => k !== code);
    const origins = { ...d.origins };
    delete origins[code];
    void save({ ...profile, dispatch: { ...d, carriers: remaining, origins, origin: origins[remaining[0]] ?? d.origin } });
  }
  function saveBoxes(templates: Parcel[]) {
    if (d) void save({ ...profile, dispatch: { ...d, templates } });
  }
  const list = profile.addresses;
  const threshold = me.isBrand ? me.freeShippingFrom : null;
  const effectivePayer = threshold != null && d?.payer !== "SELLER" ? "BUYER" : (d?.payer ?? "CHOICE");
  async function save(p: Profile) {
    wait(true);
    try {
      const result = await api<Profile>("/shipping/profile", {
        method: "PUT",
        body: { ...p, dispatch: p.dispatch },
      });
      update(result);
      set(null);
      setService(null);
      setParcel(null);
      toast("Настройки доставки сохранены");
    } catch (e) {
      toast(e instanceof ApiError ? Object.values(e.fields)[0] || e.message : "Не удалось сохранить", {
        tone: "error",
      });
    } finally {
      wait(false);
    }
  }
  return (
    <div className="space-y-8">
      {part !== "sending" && <section className="space-y-4">
        <h3 className="text-lg font-bold">Мои адреса</h3>
        {!editing &&
          list.map((a, i) => (
            <article key={i} className={card + " break-words " + (i === 0 ? "border-indigo/50" : "")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">{route(a.carrier)}</h3>
                {!i && (
                  <span className="rounded-full bg-indigo/10 px-3 py-1 text-xs font-medium text-indigo">Основной</span>
                )}
              </div>
              <p className="mt-3">
                {a.city}, {a.address} {a.postalCode}
              </p>
              <p className="mt-1 text-sm text-ink-2">
                {a.kind === "POINT" ? "Самовывоз из отделения" : "До двери"} · {a.name} · {a.phone}
              </p>
              {!editing && (
                <div className="mt-4 flex flex-wrap gap-4 border-t border-line pt-3 text-sm font-medium text-indigo">
                  <button disabled={busy} onClick={() => set({ a, index: i })}>
                    Изменить
                  </button>
                  {i > 0 && (
                    <button
                      disabled={busy}
                      onClick={() => save({ ...profile, addresses: [a, ...list.filter((x) => x !== a)] })}
                    >
                      Сделать основным
                    </button>
                  )}
                  <button
                    className="text-shu"
                    disabled={busy}
                    onClick={() => {
                      if (confirm("Удалить адрес из адресной книги?"))
                        void save({ ...profile, addresses: list.filter((x) => x !== a) });
                    }}
                  >
                    Удалить
                  </button>
                </div>
              )}
            </article>
          ))}
        {editing ? (
          <form
            className={card + " grid gap-5"}
            onSubmit={(e) => {
              e.preventDefault();
              const addresses = list.slice();
              addresses[editing.index] = editing.a;
              void save({ ...profile, addresses });
            }}
          >
            <h3 className="font-bold">{editing.index === list.length ? "Новый адрес" : "Изменить адрес"}</h3>
            <RecipientFields value={editing.a} onChange={(a) => set({ ...editing, a })} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={busy}>
                Сохранить адрес
              </Button>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => set(null)}>
                Отмена
              </Button>
            </div>
          </form>
        ) : (
          list.length < 15 && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => set({ a: blank(me.phone ?? ""), index: list.length })}
            >
              ＋ Добавить адрес
            </Button>
          )
        )}
      </section>}
      {part !== "receiving" && <section className={part === "both" ? "space-y-4 border-t border-line pt-6" : "space-y-4"}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold">Службы доставки</h3>
          <a className="text-sm text-indigo hover:underline" href="/sales/shipping">Отправления →</a>
        </div>
        <div className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface">
          {codes.map(code => {
            const on = d?.carriers.includes(code);
            const disabled = excluded.includes(code);
            return (
              <div key={code} className="flex items-center gap-x-3 px-4 py-2">
                <button type="button" disabled={busy || !!editing || disabled} onClick={() => openService(code)}
                  className="flex min-h-14 flex-1 flex-col items-start justify-center gap-1 text-left enabled:hover:text-indigo disabled:text-muted sm:flex-row sm:items-center sm:gap-2">
                  <span className="sm:flex-1 font-semibold">
                    <span className={disabled ? "line-through" : ""}>{carriers[code]}</span>
                    <span className="block text-xs font-normal text-muted">{code === "CDEK" ? "Россия" : "Беларусь"}</span>
                  </span>
                  {!disabled && (on ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo">
                      <IconCheck className="size-4" /> Подключено
                    </span>
                  ) : <span className="text-sm text-indigo">Подключить</span>)}
                  {!disabled && <IconChevronRight className="hidden size-4 text-muted sm:block" />}
                </button>
                {(me.isBrand || disabled) && (
                  <button type="button" disabled={busy || !!editing} onClick={() => toggleCarrier(code)}
                    aria-label={(disabled ? "Использовать " : "Не использовать ") + carriers[code]}
                    className="min-h-11 text-sm text-indigo underline-offset-4 hover:underline disabled:opacity-50">
                    {disabled ? "Использовать" : "Не использовать"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {(d?.carriers ?? codes).every(code => excluded.includes(code)) && (
          <p role="status" className="text-sm text-shu">Доставка недоступна покупателям. Включите хотя бы одну службу.</p>
        )}
        {service && (
          <Modal open title={route(service.code)} onClose={() => { if (!busy) setService(null); }}>
            <form className="grid gap-4" onSubmit={e => { e.preventDefault(); connect(service.code, service.origin); }}>
              <ContactFields sender value={service.origin} onChange={origin => setService({ ...service, origin })} />
              {me.isBrand ? <ConnectionInfo sellerId={me.id} service={carriers[service.code]} /> :
                <p className="text-sm text-muted">Отправление оформляется вручную.</p>}
              <Button block type="submit" loading={busy}>{connected ? "Сохранить" : "Подключить"}</Button>
              {connected && d && d.carriers.length > 1 && (
                <button type="button" disabled={busy} className="text-sm text-shu" onClick={() => disconnect(service.code)}>Отключить службу</button>
              )}
            </form>
          </Modal>
        )}
        {d && (
          <>
          <fieldset className={card + " space-y-3"}>
            <legend className="font-bold">Кто оплачивает доставку</legend>
            <div className="flex flex-wrap gap-2">
              {(["CHOICE", "SELLER", "BUYER"] as const)
                .filter((payer) => threshold == null || payer !== "CHOICE")
                .map((payer) => (
                  <button
                    key={payer}
                    type="button"
                    aria-pressed={effectivePayer === payer}
                    className={chip(effectivePayer === payer)}
                    disabled={busy || !!editing} onClick={() => void save({ ...profile, dispatch: { ...d, payer } })}
                  >
                    {threshold != null && payer === "BUYER"
                      ? "По сумме заказа"
                      : { CHOICE: "На выбор покупателя", SELLER: "Я, продавец", BUYER: "Покупатель" }[payer]}
                  </button>
                ))}
            </div>
            <p className="text-sm text-ink-2">
              {d?.payer === "SELLER"
                ? "Вы оплачиваете доставку. Покупатель увидит это при оформлении."
                : threshold != null
                  ? `От ${threshold} BYN доставку оплачивает бренд, до этой суммы — покупатель. Пока действует порог, покупатель не выбирает плательщика.`
                  : d?.payer === "BUYER"
                    ? "Доставку оплачивает покупатель отдельно от товара."
                    : "Покупатель выбирает плательщика для каждого заказа. Вы увидите его выбор до принятия заказа."}{" "}
              Условие действует для новых заказов.
            </p>
          </fieldset>
            <div className="space-y-3 pt-3">
              <h3 className="text-lg font-bold">Шаблоны упаковки</h3>
              {d.templates.map((v, i) => (
                <button key={i} type="button" disabled={busy || !!editing} onClick={() => setParcel({ index: i, value: v })}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-4 text-left hover:border-indigo/50">
                  <svg aria-hidden viewBox="0 0 24 24" className="size-8 shrink-0 text-indigo" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
                    <path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4" />
                  </svg>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <b className="truncate">{v.name}</b>
                      {!i && <span className="rounded-full bg-indigo/10 px-2 py-0.5 text-xs text-indigo">Основной</span>}
                    </span>
                    <span className="mt-1 block text-sm text-muted">{formatBox(v)}</span>
                  </span>
                  <IconChevronRight className="size-4 text-muted" />
                </button>
              ))}
              {d.templates.length < 20 && (
                <Button variant="secondary" disabled={busy || !!editing} onClick={() => setParcel({ index: d.templates.length, value: { ...box } })}>
                  ＋ Добавить шаблон
                </Button>
              )}
            </div>
            {parcel && (
              <Modal open title={parcel.index === d.templates.length ? "Новая упаковка" : "Изменить упаковку"} onClose={() => { if (!busy) setParcel(null); }}>
                <form className="grid gap-4" onSubmit={e => {
                  e.preventDefault();
                  const templates = [...d.templates];
                  templates[parcel.index] = parcel.value;
                  saveBoxes(templates);
                }}>
                  <ParcelFields value={parcel.value} onChange={value => setParcel({ ...parcel, value })} />
                  <p className="text-sm text-muted">Укажите вес вместе с упаковкой.</p>
                  <Button block type="submit" loading={busy}>Сохранить шаблон</Button>
                  {parcel.index > 0 && (
                    <button type="button" disabled={busy} className="text-sm text-indigo"
                      onClick={() => saveBoxes([parcel.value, ...d.templates.filter((_, i) => i !== parcel.index)])}>Сделать основным</button>
                  )}
                  {parcel.index < d.templates.length && (
                    <button type="button" disabled={busy} className="text-sm text-shu" onClick={() => {
                      if (confirm("Удалить шаблон упаковки?")) saveBoxes(d.templates.filter((_, i) => i !== parcel.index));
                    }}>Удалить шаблон</button>
                  )}
                </form>
              </Modal>
            )}
          </>
        )}
      </section>}
    </div>
  );
}
