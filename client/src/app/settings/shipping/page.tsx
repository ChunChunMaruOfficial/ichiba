"use client";
import { useState } from "react";
import { ConnectionInfo } from "@/components/shipping-services";
import Link from "next/link";
import { RequireAuth } from "@/components/require-auth";
import { Button, Spinner, ErrorState } from "@/components/ui";
import { TitleWithKanji } from "@/components/sections";
import { useToast } from "@/components/toast";
import { api, ApiError } from "@/lib/api";
import type { Me } from "@/lib/types";
import {
  blank,
  box,
  card,
  chip,
  codes,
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

export default function ShippingPage() {
  return <RequireAuth reason="чтобы настроить доставку">{(me) => <Shipping key={me.id} me={me} />}</RequireAuth>;
}
function Shipping({ me }: { me: Me }) {
  const { data, error, mutate } = useShippingProfile(me.id);
  if (error) return <ErrorState message="Не удалось загрузить адреса" onRetry={() => mutate()} />;
  if (!data)
    return (
      <div className="py-16 text-center">
        <Spinner />
      </div>
    );
  return <Book me={me} initial={data} update={(p) => void mutate(p, false)} />;
}
function Book({ me, initial, update }: { me: Me; initial: Profile; update: (v: Profile) => void }) {
  const toast = useToast();
  const [profile, setProfile] = useState(initial);
  const [editing, set] = useState<{ index: number; a: Recipient } | null>(null);
  const [busy, wait] = useState(false);
  const [d, change] = useState<Dispatch>(
    initial.dispatch ?? {
      carriers: codes,
      origin: { name: "", phone: me.phone ?? "", city: "", address: "" },
      templates: [],
    },
  );
  const list = profile.addresses;
  async function save(p: Profile) {
    wait(true);
    try {
      const result = await api<Profile>("/shipping/profile", {
        method: "PUT",
        body: { ...p, dispatch: p.dispatch },
      });
      setProfile(result);
      update(result);
      set(null);
      toast("Настройки доставки сохранены");
    } catch (e) {
      toast(e instanceof ApiError ? Object.values(e.fields)[0] || e.message : "Не удалось сохранить", { tone: "error" });
    } finally {
      wait(false);
    }
  }
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-8 md:py-12">
      <Link href="/settings" className="text-sm text-ink-2 hover:underline">
        ← Настройки
      </Link>
      <TitleWithKanji kanji="配送">Доставка</TitleWithKanji>
      <section className="space-y-4">
        <h2 className="text-xl font-bold">Мои адреса</h2>
        <p className="text-sm text-ink-2">Основной адрес подставится при покупке, если продавец отправляет этой службой.</p>
        {list.map((a, i) => (
          <article key={i} className={card + " break-words " + (i === 0 ? "border-indigo/50" : "")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{route(a.carrier)}</h3>
              {!i && <span className="rounded-full bg-indigo/10 px-3 py-1 text-xs font-medium text-indigo">Основной</span>}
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
      </section>
      <form
        id="dispatch"
        className="scroll-mt-24 space-y-5 border-t border-line pt-8"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ ...profile, dispatch: d });
        }}
      >
        <h2 className="text-xl font-bold">{me.isBrand ? "Отправка от бренда" : "Мои отправления"}</h2>
        <p className="text-sm text-ink-2">
          Выберите службы для покупателей. Если автоматическое оформление недоступно, перенесите данные из черновика в
          кабинет службы.
        </p>
        <div className="flex flex-wrap gap-2">
          {codes.map((c) => {
            const on = d.carriers.includes(c);
            return (
              <button
                key={c}
                className={chip(on)}
                type="button"
                aria-pressed={on}
                onClick={() => change({ ...d, carriers: on ? d.carriers.filter((k) => k !== c) : [...d.carriers, c] })}
              >
                {route(c)}
              </button>
            );
          })}
        </div>
        <fieldset className={card + " space-y-3"}>
          <legend className="font-bold">Кто оплачивает доставку</legend>
          <div className="flex flex-wrap gap-2">
            {(["CHOICE", "SELLER", "BUYER"] as const).map((payer) => (
              <button
                key={payer}
                type="button"
                aria-pressed={(d.payer ?? "CHOICE") === payer}
                className={chip((d.payer ?? "CHOICE") === payer)}
                onClick={() => change({ ...d, payer })}
              >
                {{ CHOICE: "На выбор покупателя", SELLER: "Я, продавец", BUYER: "Покупатель" }[payer]}
              </button>
            ))}
          </div>
          <p className="text-sm text-ink-2">
            Условие действует для новых заказов. Стоимость доставки оплачивается отдельно от товара.
          </p>
        </fieldset>
        {!d.carriers.length && <p role="alert">Выберите хотя бы одну службу</p>}
        <div className={card}>
          <ContactFields sender value={d.origin} onChange={(origin) => change({ ...d, origin })} />
        </div>
        {me.isBrand ? (
          <ConnectionInfo key={profile.revision} sellerId={me.id} />
        ) : (
          <p className="text-sm text-ink-2">
            Сохраните черновик в заказе, перенесите данные в кабинет службы и укажите трек после отправки.
          </p>
        )}
        <h3 className="text-lg font-bold">Шаблоны упаковки</h3>
        <p className="text-sm text-ink-2">Первый шаблон подставится в черновик. Укажите вес вместе с упаковкой.</p>
        {d.templates.map((p, i) => (
          <div key={i} className={card + " space-y-4"}>
            <p className="text-sm text-ink-2">{formatBox(p)}</p>
            <ParcelFields
              value={p}
              onChange={(v) => change({ ...d, templates: d.templates.map((x, j) => (j === i ? v : x)) })}
            />
            <button
              type="button"
              className="text-sm text-shu"
              onClick={() => change({ ...d, templates: d.templates.filter((_, j) => j !== i) })}
            >
              Удалить шаблон
            </button>
          </div>
        ))}
        {d.templates.length < 20 && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => change({ ...d, templates: [...d.templates, { ...box }] })}
          >
            ＋ Добавить шаблон
          </Button>
        )}
        {editing && <p>Сначала сохраните или закройте адрес.</p>}
        <Button block type="submit" disabled={!d.carriers.length || !!editing} loading={busy}>
          Сохранить настройки отправки
        </Button>
      </form>
    </div>
  );
}
