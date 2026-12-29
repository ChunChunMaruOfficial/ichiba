"use client";
import { IconArrowUpRight } from "@/components/ui";
import { useId, useState } from "react";
import useSWR from "swr";
import Link from "next/link";
import { api } from "@/lib/api";
import { Select } from "./select";
import { Points, Estimate } from "./shipping-services";
import { Field, Input } from "./ui";

export const carriers = { BELPOST: "Белпочта", EUROPOST: "Европочта", CDEK: "СДЭК" };
export type Carrier = keyof typeof carriers;
export const codes = Object.keys(carriers) as Carrier[];
export type Origin = { name: string; phone: string; city: string; address: string };
export type Payer = "BUYER" | "SELLER";
export function paymentLabel(p?: Payer | null) {
  return p === "SELLER"
    ? "Доставка за счёт продавца"
    : p === "BUYER"
      ? "Доставка за счёт покупателя"
      : "Уточните в чате, за чей счёт доставка";
}
export type Recipient = Origin & {
  payer?: Payer;
  pointCode?: string;
  carrier: Carrier;
  kind: "POINT" | "DOOR";
  postalCode: string;
};
export type Parcel = { name: string; weight: number; length: number; width: number; height: number };
export type Dispatch = {
  payer?: Payer | "CHOICE";
  origin: Origin;
  origins?: Partial<Record<Carrier, Origin>>;
  carriers: Carrier[];
  templates: Parcel[];
};
export type Profile = { payer?: Payer | "CHOICE"; disabledCarriers?: Carrier[]; revision: number; addresses: Recipient[]; dispatch: Dispatch | null };
export const blank = (phone = "", carrier: Carrier = "BELPOST"): Recipient => ({
  name: "",
  phone,
  city: "",
  address: "",
  postalCode: "",
  carrier,
  kind: "POINT",
});
export const box: Parcel = { name: "Пакет", weight: 500, length: 35, width: 25, height: 5 };
export const card = "rounded-3xl border border-line bg-surface p-5 shadow-[var(--shadow-paper)] sm:p-6";
export const chip = (on: boolean) =>
  "rounded-full border px-3 py-2 text-sm transition " +
  (on ? "border-indigo bg-indigo text-white" : "border-line hover:border-indigo");
export const route = (c: Carrier) => carriers[c] + " · " + (c === "CDEK" ? "Россия" : "Беларусь");
export const formatBox = (p: Parcel) => p.length + " × " + p.width + " × " + p.height + " см · " + p.weight + " г";
export const formatAddress = (a: Recipient) =>
  [route(a.carrier), a.kind === "POINT" ? "Пункт выдачи" : "До двери", a.city, a.address, a.postalCode, a.name, a.phone]
    .filter(Boolean)
    .join(", ");
export function useShippingProfile(id?: string) {
  return useSWR<Profile>(id ? ["/shipping/profile", id] : null, () => api<Profile>("/shipping/profile"));
}
export function ContactFields({
  value,
  onChange,
  postal,
  office,
  sender = false,
}: {
  value: Origin;
  onChange: (o: Origin) => void;
  postal?: React.ReactNode;
  office?: React.ReactNode;
  sender?: boolean;
}) {
  const id = useId();
  return (
    <div className={postal ? "grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3" : "grid gap-3"}>
      {(["name", "phone", "city", "address"] as const).map((k) => {
        if (k === "address" && office)
          return (
            <div key={k} className="col-span-full">
              {office}
            </div>
          );
        const label = {
          name: sender ? "Отправитель" : "ФИО получателя",
          phone: "Телефон",
          city: "Город",
          address: sender ? "Адрес отправления" : "Улица, дом, квартира",
        }[k];
        return (
          <div key={k} className={postal && k === "city" ? "contents" : "col-span-full min-w-0"}>
            <Field label={label} htmlFor={id + k} required>
              <Input
                id={id + k}
                required
                minLength={k === "city" ? 1 : 2}
                maxLength={{ name: 100, phone: 30, city: 60, address: sender ? 140 : 120 }[k]}
                type={k === "phone" ? "tel" : "text"}
                value={value[k]}
                onChange={(e) => onChange({ ...value, [k]: e.target.value })}
              />
            </Field>
            {k === "city" && postal}
          </div>
        );
      })}
    </div>
  );
}
export function RecipientFields({
  value: a,
  onChange: set,
  sellerId,
  options = codes,
}: {
  value: Recipient;
  onChange: (v: Recipient) => void;
  sellerId?: string;
  options?: Carrier[];
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Служба">
          <Select
            value={a.carrier}
            options={options.map((c) => ({ value: c, label: carriers[c] }))}
            onChange={(value) => {
              const carrier = value as Carrier;
              if (carrier !== a.carrier)
                set({
                  ...a,
                  carrier,
                  pointCode: undefined,
                  address: "",
                  postalCode: "",
                  city: (carrier === "CDEK") !== (a.carrier === "CDEK") ? "" : a.city,
                });
            }}
          />
        </Field>
        <Field label="Получение">
          <Select
            value={a.kind}
            options={[
              { value: "POINT", label: "В отделение" },
              { value: "DOOR", label: "До двери" },
            ]}
            onChange={(kind) => {
              if ((kind === "POINT" || kind === "DOOR") && kind !== a.kind)
                set({ ...a, kind, address: "", pointCode: undefined });
            }}
          />
        </Field>
      </div>
      <ContactFields
        value={a}
        onChange={(o) =>
          set({ ...a, ...o, pointCode: o.city === a.city && o.address === a.address ? a.pointCode : undefined })
        }
        office={a.kind === "POINT" && <Points key={a.carrier} a={a} change={set} sellerId={sellerId} />}
        postal={
          <Field label="Индекс" htmlFor={id} required={a.carrier === "BELPOST"}>
            <Input
              id={id}
              required={a.carrier === "BELPOST"}
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              placeholder="6 цифр"
              value={a.postalCode}
              onChange={(e) => set({ ...a, postalCode: e.target.value })}
            />
          </Field>
        }
      />
    </div>
  );
}
export function ParcelFields({ value: p, onChange: set }: { value: Parcel; onChange: (p: Parcel) => void }) {
  const id = useId();
  return (
    <div className="grid grid-cols-6 gap-3 [&>*]:col-span-2 [&>*:nth-child(-n+2)]:col-span-3">
      <Field label="Упаковка" htmlFor={id}>
        <Input id={id} required maxLength={50} value={p.name} onChange={(e) => set({ ...p, name: e.target.value })} />
      </Field>
      {(["weight", "length", "width", "height"] as const).map((k) => (
        <Field
          key={k}
          label={{ weight: "Вес, г", length: "Длина, см", width: "Ширина, см", height: "Высота, см" }[k]}
          htmlFor={id + k}
        >
          <Input
            id={id + k}
            required
            type="number"
            min={1}
            max={k === "weight" ? 100000 : 300}
            value={p[k] || ""}
            onChange={(e) => set({ ...p, [k]: Number(e.target.value) })}
          />
        </Field>
      ))}
    </div>
  );
}
export function useCheckoutShipping(
  id: string | undefined,
  ids: string[],
  phone: string,
  remaining: Record<string, number> = {},
) {
  const profile = useShippingProfile(id);
  const options = useSWR(id && ids.length ? ["/shipping/checkout", ids] : null, () =>
    api<Record<string, { carriers: Carrier[]; payer: Payer | "CHOICE" }>>("/shipping/checkout", { body: { ids } }),
  );
  const [payers, setPayers] = useState<Record<string, Payer>>({});
  function payer(s: string): Payer {
    if (remaining[s] === 0) return "SELLER";
    const rule = options.data?.[s]?.payer;
    if (remaining[s] > 0 && rule !== "SELLER") return "BUYER";
    return rule && rule !== "CHOICE" ? rule : (payers[s] ?? "BUYER");
  }
  const [editing, edit] = useState<Record<string, boolean>>({});
  const [edits, set] = useState<Record<string, Recipient>>({});
  function selection(s: string) {
    const allowed = options.data?.[s]?.carriers ?? codes;
    const saved = profile.data?.addresses.filter((a) => allowed.includes(a.carrier)) ?? [];
    const last = profile.data?.addresses[0];
    const fallback = blank(phone || last?.phone || "", allowed[0]);
    if (last) {
      fallback.name = last.name;
      if ((last.carrier === "CDEK") === (fallback.carrier === "CDEK")) fallback.city = last.city;
    }
    const current = allowed.includes(edits[s]?.carrier) ? edits[s] : (saved[0] ?? fallback);
    return { allowed, saved, current };
  }
  return {
    available: (s: string) => selection(s).allowed.length > 0,
    refreshAddresses: () => profile.mutate(),
    newPhone(s: string) {
      const number = selection(s).current.phone.trim();
      return profile.data?.addresses.some((a) => a.phone.replace(/\D/g, "") === number.replace(/\D/g, ""))
        ? ""
        : number;
    },
    complete(s: string) {
      if (!selection(s).allowed.length) return false;
      const a = selection(s).current;
      return (
        a.name.trim().length >= 2 &&
        !!a.city.trim() &&
        a.address.trim().length >= 2 &&
        /^[+\d() -]+$/.test(a.phone) &&
        /^\d{9,15}$/.test(a.phone.replace(/\D/g, "")) &&
        ((!a.postalCode && a.carrier !== "BELPOST") || /^\d{6}$/.test(a.postalCode))
      );
    },
    compatible(from: string, to: string) {
      const dest = selection(to);
      return !edits[to] && dest.allowed.includes(selection(from).current.carrier);
    },
    copy(from: string, targets: string[]) {
      const address = selection(from).current;
      set((prev) => ({ ...prev, ...Object.fromEntries(targets.map((id) => [id, { ...address }])) }));
    },
    recipient: (s: string) => ({ ...selection(s).current, payer: payer(s) }),
    ready: !!options.data && !!(profile.data || profile.error),
    render(s: string) {
      if (options.error)
        return (
          <button type="button" onClick={() => void options.mutate()}>
            Не удалось загрузить службы. Повторить
          </button>
        );
      if (!options.data || profile.isLoading) return <p>Загружаем адреса…</p>;
      const { allowed, saved, current } = selection(s);
      if (!allowed.length) return <p role="status" className="rounded-xl bg-ink/5 p-4 text-sm">Продавец отключил доставку. Уточните способ получения в чате.</p>;
      const change = (v: Recipient) => set((prev) => ({ ...prev, [s]: v }));
      return (
        <div className="grid min-w-0 gap-3">
          {saved.map((a, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                change(a);
                edit((prev) => ({ ...prev, [s]: false }));
              }}
              className={
                "rounded-2xl border p-3 text-left text-sm break-words " +
                (JSON.stringify(a) === JSON.stringify(current) ? "border-indigo bg-indigo/5" : "border-line")
              }
            >
              <b>
                {carriers[a.carrier]} · {a.city}
              </b>
              <br />
              {a.address} · {a.name}
            </button>
          ))}
          {saved.length > 0 && (
            <button
              type="button"
              className="text-left text-sm text-indigo underline"
              onClick={() => change(blank(phone, allowed[0]))}
            >
              Другой адрес
            </button>
          )}
          {!editing[s] && saved.some((a) => JSON.stringify(a) === JSON.stringify(current)) ? (
            <>
              <p className="text-sm break-words">{formatAddress(current)}</p>
              <button
                type="button"
                className="text-left text-sm underline"
                onClick={() => edit((prev) => ({ ...prev, [s]: true }))}
              >
                Изменить адрес для заказа
              </button>
            </>
          ) : (
            <RecipientFields sellerId={s} value={current} options={allowed} onChange={change} />
          )}
          <div className="space-y-1">
            {remaining[s] === 0 ? (
              <p className="text-sm font-semibold text-indigo">Доставка за счёт продавца</p>
            ) : remaining[s] == null && (options.data[s]?.payer ?? "CHOICE") === "CHOICE" ? (
              <div className="flex flex-wrap items-center justify-between gap-1 text-sm">
                <span>Кто несёт расходы</span>
                <div className="flex rounded-xl bg-ink/5 p-1">
                  {(["BUYER", "SELLER"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      className="min-h-9 rounded-lg px-3 transition-colors aria-pressed:bg-indigo aria-pressed:text-white"
                      aria-pressed={payer(s) === v}
                      onClick={() => setPayers((prev) => ({ ...prev, [s]: v }))}
                    >
                      {v === "BUYER" ? "Я" : "Продавец"}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-ink-2">
                {payer(s) === "SELLER" ? "Доставка за счёт продавца" : "Доставка за ваш счёт"}
              </p>
            )}
            <p className="text-xs text-muted">Доставка оплачивается отдельно. Кто рассчитается с перевозчиком, согласуйте с продавцом.</p>
            {payer(s) === "BUYER" && remaining[s] > 0 && (
              <p className="text-sm text-ink-2">До бесплатной доставки ещё {remaining[s]} BYN</p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-indigo [&_a]:no-underline hover:[&_a]:underline">
            {payer(s) === "BUYER" && <Estimate a={current} sellerId={s} key={JSON.stringify(current)} />}
            <Link href="/settings#addresses" target="_blank">
              Мои адреса <IconArrowUpRight />
            </Link>
          </div>
        </div>
      );
    },
  };
}
