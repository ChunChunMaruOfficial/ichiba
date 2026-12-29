"use client";
import { IconArrowUpRight } from "@/components/ui";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import useSWR from "swr";
import { api, ApiError } from "@/lib/api";
import type { Recipient, Parcel } from "./shipping";
import { Button, Field, Input, Textarea } from "./ui";

type Office = { city: string; address: string; code: string; lat?: number; lon?: number; postalCode?: string };
type Connection = { live: boolean; orders: boolean };
type Quote = { amount: number; currency: string; min?: number; max?: number; tariff: number };
function useConnection(id?: string) {
  return useSWR(id ? ["/shipping/connections", id] : null, () =>
    api<Record<string, Connection | null>>("/shipping/connections", { body: { ids: [id] } }),
  ).data?.[id ?? ""];
}
export function Points({ a, change, sellerId }: { a: Recipient; change: (v: Recipient) => void; sellerId?: string }) {
  const id = useId();
  const [q, set] = useState("");
  const [city, search] = useState("");
  const [map, show] = useState<Office>();
  const cdek = a.carrier === "CDEK",
    euro = a.carrier === "EUROPOST";
  const connected = useConnection(cdek ? sellerId : undefined);
  const { data, error, isLoading } = useSWR<Office[]>(
    cdek ? (connected && city ? ["cdek", sellerId, city] : null) : "/shipping/" + a.carrier.toLowerCase() + ".json",
    async () => {
      if (cdek) return api<Office[]>("/shipping/cdek/points", { body: { sellerId, city } });
      const r = await fetch("/shipping/" + a.carrier.toLowerCase() + ".json");
      if (!r.ok) throw Error();
      return r.json();
    },
  );
  const container = useRef<HTMLDivElement>(null);
  const searching = !cdek && !!q.trim();
  useEffect(() => {
    if (!searching) return;
    function dismiss(e: Event) {
      if (e.target instanceof Node && !container.current?.contains(e.target)) {
        set("");
        show(undefined);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [searching]);
  const field = useRef<HTMLTextAreaElement>(null);
  const prefix = a.pointCode && a.city ? a.city + ", " : "";
  const displayed = prefix + a.address;
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    function resize(node: HTMLTextAreaElement) {
      node.style.height = "auto";
      node.style.height = node.scrollHeight + node.offsetHeight - node.clientHeight + "px";
    }
    resize(el);
    if (typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width === el.clientWidth) return;
      width = el.clientWidth;
      resize(el);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [displayed]);
  function selectOffice(p: Office) {
    change({
      ...a,
      city: p.city || a.city,
      address: p.address,
      postalCode: p.postalCode ?? "",
      pointCode: p.code,
    });
    set("");
    search("");
    show(undefined);
  }
  const words = q.toLowerCase().trim().split(/\s+/);
  const rows = data
    ?.filter((p) => words.every((w) => (p.city + " " + p.address + " " + p.code).toLowerCase().includes(w)))
    .slice(0, 12);
  return (
    <div ref={container} className="grid gap-2 text-sm">
      <Field label={cdek ? "Адрес ПВЗ" : "Номер или адрес отделения"} htmlFor={id} required>
        <Textarea
          ref={field}
          id={id}
          rows={1}
          className="min-h-[3.25rem]! resize-none! overflow-hidden"
          required
          minLength={2}
          maxLength={120 + prefix.length}
          autoComplete="off"
          value={displayed}
          onKeyDown={e => {
            if (e.key === "Enter") e.preventDefault();
          }}
          onChange={e => {
            const el = e.currentTarget;
            const raw = el.value.replace(/[\r\n]+/g, " ");
            const skip = raw.startsWith(prefix) ? prefix.length : 0;
            const address = raw.slice(skip, skip + 120);
            const caret = Math.max(0, el.selectionStart - skip);
            change({ ...a, address, pointCode: undefined });
            if (skip) requestAnimationFrame(() => el.setSelectionRange(caret, caret));
            if (!cdek) set(address);
            show(undefined);
          }}
        />
      </Field>
      {(cdek || q.trim()) && (
        <>
          {(!cdek || connected) && (
            <>
              {cdek && (
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  disabled={a.city.trim().length < 2}
                  onClick={() => {
                    search(a.city.trim());
                    set("");
                    show(undefined);
                  }}
                >
                  Найти ПВЗ по городу выше
                </Button>
              )}
              {cdek && city && (
                <Input
                  type="search"
                  aria-label="Поиск отделения"
                  value={q}
                  onChange={(e) => {
                    set(e.target.value);
                    show(undefined);
                  }}
                  placeholder="Город, улица или номер"
                />
              )}
              {isLoading && <span>Ищем отделения…</span>}
              {error && <span>Справочник недоступен. Введите адрес вручную.</span>}
              {rows && (q.trim() || cdek) && (
                <div className="max-h-60 divide-y divide-line overflow-y-auto overscroll-contain">
                  {!rows.length && <p>Совпадений нет. Проверьте адрес у службы.</p>}
                  {rows.map((p) => (
                    <div key={p.code + p.address} className="py-2">
                      <button
                        type="button"
                        className="block w-full text-left hover:underline"
                        onClick={() => selectOffice(p)}
                      >
                        <b>{p.city ? p.city + "," : "Уточните город"}</b> {p.address} →
                      </button>
                      {p.lat && p.lon ? (
                        <button type="button" className="mt-1 text-indigo underline" onClick={() => show(p)}>
                          На карте
                        </button>
                      ) : (
                        <a
                          href={"https://yandex.by/maps/?text=" + encodeURIComponent(p.city + " " + p.address)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-indigo underline"
                        >
                          На карте <IconArrowUpRight />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {map?.lat && map.lon && (
                <>
                  <iframe
                    title="Расположение отделения"
                    referrerPolicy="no-referrer"
                    className="h-60 w-full rounded-xl"
                    src={
                      "https://www.openstreetmap.org/export/embed.html?bbox=" +
                      [map.lon - 0.008, map.lat - 0.005, map.lon + 0.008, map.lat + 0.005].join(",") +
                      "&layer=mapnik&marker=" +
                      map.lat +
                      "," +
                      map.lon
                    }
                  />
                  <button
                    type="button"
                    className="text-left text-indigo"
                    onClick={() => selectOffice(map)}
                  >
                    Выбрать · {[map.city, map.address].filter(Boolean).join(", ")}
                  </button>
                </>
              )}
            </>
          )}
          {euro ? (
            <a
              target="_blank"
              rel="noreferrer"
              className="text-indigo underline"
              href="https://evropochta.by/about/offices/"
            >
              Проверить на карте Европочты <IconArrowUpRight />
            </a>
          ) : cdek ? (
            <a
              target="_blank"
              rel="noreferrer"
              className="text-indigo underline"
              href="https://www.cdek.ru/ru/offices/"
            >
              Карта СДЭК <IconArrowUpRight />
            </a>
          ) : (
            <small>
              Неполный справочник ·{" "}
              <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                © OpenStreetMap, ODbL
              </a>
              . Сверьте индекс с{" "}
              <a className="underline" href="https://belpost.by/" target="_blank" rel="noreferrer">
                Белпочтой
              </a>
              .
            </small>
          )}
        </>
      )}
    </div>
  );
}
export function euroRate(grams: number, door: boolean) {
  if (grams < 10 || grams > 50000) return null;
  const kg = Math.ceil(grams / 1000);
  const cents = (kg <= 1 ? 528 : kg <= 2 ? 608 : kg <= 5 ? 712 : 1045) + Math.max(0, kg - 10) * 135 + (door ? 550 : 0);
  return (Math.round(cents * 1.2) / 100).toFixed(2);
}
export function Rate({ a, weight, business }: { a: Recipient; weight: number; business: boolean }) {
  if (a.carrier === "BELPOST")
    return (
      <a
        className="text-sm text-indigo underline"
        href="https://tarifikator.belpost.by/"
        target="_blank"
        rel="noreferrer"
      >
        Калькулятор Белпочты <IconArrowUpRight />
      </a>
    );
  if (a.carrier !== "EUROPOST") return null;
  if (!business)
    return (
      <a
        href="https://evropochta.by/services/tariffs_fl/"
        target="_blank"
        rel="noreferrer"
        className="text-sm text-indigo underline"
      >
        Тарифы Европочты для физических лиц <IconArrowUpRight />
      </a>
    );
  const price = euroRate(weight, a.kind === "DOOR");
  return (
    <div className="grid gap-1 text-sm text-ink-2">
      {price && (
        <>
          <b>
            Ориентировочно {price} BYN · {weight} г
          </b>
          Из отделения Европочты, с НДС, без надбавок. Уточните вес и итог у продавца.
        </>
      )}
      <a
        className="text-indigo underline"
        href="https://evropochta.by/services/tariffs_ur/"
        target="_blank"
        rel="noreferrer"
      >
        Тарифы для бизнеса от 01.10.2026 <IconArrowUpRight />
      </a>
    </div>
  );
}
const describe = (q: Quote) =>
  q.amount + " " + q.currency + (q.min && q.max ? " · " + q.min + "–" + q.max + " дн." : "") + " · тариф " + q.tariff;
export function Estimate({ a, sellerId }: { a: Recipient; sellerId: string }) {
  const connected = useConnection(a.carrier === "CDEK" ? sellerId : undefined);
  const { data } = useSWR(a.carrier === "EUROPOST" ? ["weight", sellerId] : null, () =>
    api<{ weight?: number; business?: boolean }>("/shipping/weight", { body: { ids: [sellerId] } }),
  );
  const [result, set] = useState("");
  if (a.carrier !== "CDEK") return <Rate business={!!data?.business} a={a} weight={data?.weight ?? 0} />;
  if (!connected?.live) return null;
  return (
    <div className="grid gap-2 text-sm">
      <button
        className="text-left text-indigo underline"
        type="button"
        onClick={async () => {
          try {
            set("Считаем…");
            set(
              "Для стандартной упаковки · " +
                describe(await api<Quote>("/shipping/cdek/estimate", { body: { sellerId, recipient: a } })),
            );
          } catch {
            set("Проверьте поля и выбранный ПВЗ. Если расчёт недоступен, уточните цену у продавца.");
          }
        }}
      >
        Рассчитать доставку СДЭК
      </button>
      {result}
    </div>
  );
}
export type SavedDraft = {
  origin: { name: string; phone: string; city: string; address: string };
  parcel: Parcel;
  mode?: string;
  preparedAt: string;
  invoiceId?: string;
};
export function Registration({
  buyerPays,
  id,
  sellerId,
  draft,
  refresh,
  enter,
}: {
  id: string;
  sellerId: string;
  buyerPays: boolean;
  draft: SavedDraft;
  refresh: () => void;
  enter: (v: string) => void;
}) {
  const connection = useConnection(sellerId);
  const [message, set] = useState(""),
    [busy, wait] = useState(false),
    [paid, confirmPaid] = useState(false);
  const [quote, price] = useState<Quote>();
  const base = "/shipping/cdek/" + id + "/";
  if (draft.mode === "SUBMITTING")
    return <p>Запрос передан. Сверьте заказ {id} в кабинете СДЭК перед дальнейшими действиями.</p>;
  if (!connection) return <p>Автоматическая регистрация недоступна. Оформите отправку в кабинете СДЭК.</p>;
  async function run(op: string) {
    wait(true);
    set("");
    try {
      if (op === "quote") price(await api<Quote>(base + op, { body: {} }));
      if (op === "register") {
        await api(base + op, { body: { paid, preparedAt: draft.preparedAt } });
        set("Заявка передана. Проверьте статус регистрации.");
      }
      if (op === "status") {
        const r = await api<{ trackingNumber?: string }>(base + op);
        if (r.trackingNumber) {
          enter(r.trackingNumber);
          set("Номер СДЭК · " + r.trackingNumber);
        } else set("Номер ещё не присвоен. Повторите позже.");
      }
      if (op === "invoice") {
        await api(base + op, { body: {} });
        set("Подождите несколько секунд до загрузки PDF.");
      }
    } catch (e) {
      set(e instanceof ApiError ? e.message : "Не удалось связаться со службой");
    } finally {
      wait(false);
      refresh();
    }
  }
  return (
    <section className="grid gap-3 rounded-3xl border border-line bg-surface p-5 text-sm">
      <h2 className="text-lg font-bold">СДЭК · {connection.live ? "договор продавца" : "тестовый режим"}</h2>
      {draft.mode === "CDEK" ? (
        <>
          <Button disabled={busy} onClick={() => run("status")}>
            Получить трек-номер
          </Button>
          {draft.invoiceId ? (
            <a href={"/api" + base + "invoice.pdf"} target="_blank" rel="noreferrer" className="text-indigo underline">
              Скачать накладную PDF <IconArrowUpRight />
            </a>
          ) : (
            <Button disabled={busy} variant="secondary" onClick={() => run("invoice")}>
              Подготовить накладную
            </Button>
          )}
        </>
      ) : (
        <>
          <Button disabled={busy} variant="secondary" onClick={() => run("quote")}>
            Рассчитать по сохранённому черновику
          </Button>
          {quote && <b>{describe(quote)}</b>}
          {buyerPays && (
            <p>Расходы несёт покупатель. Оформите отправку вручную. Согласуйте, кто заплатит перевозчику и как будут возмещены расходы.</p>
          )}
          {quote && !buyerPays && connection.live && connection.orders && (
            <>
              <label className="flex gap-3">
                <input type="checkbox" checked={paid} onChange={(e) => confirmPaid(e.target.checked)} />
                Заказ полностью оплачен. Подтверждаю передачу данных в СДЭК и оформление по договору без наложенного
                платежа.
              </label>
              <Button disabled={!paid || busy} onClick={() => run("register")}>
                Зарегистрировать в СДЭК
              </Button>
            </>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}

export function ConnectionInfo({ sellerId, service }: { sellerId: string; service: string }) {
  const c = useConnection(sellerId);
  const info = [
    ["Белпочта", "Справочник и карта · вручную", "https://belpost.by/biznesu/apiintegratsiyadlyabizn"],
    ["Европочта", "Справочник и расчёт · вручную", "https://evropochta.by/about/registration_entity/"],
    [
      "СДЭК",
      !c ? "Вручную" : !c.live ? "Тестовый режим" : c.orders ? "Настроены расчёт и регистрация" : "Настроен расчёт",
      "https://cdek.by/ru/integration/",
    ],
  ];
  return (
    <section className="rounded-3xl border border-line bg-surface px-5 py-4">
      <div className="divide-y divide-line">
        {info
          .filter(([name]) => name === service)
          .map(([name, status, href]) => (
            <div key={name} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <a
                className="font-medium text-indigo underline underline-offset-4"
                href={href}
                target="_blank"
                rel="noreferrer"
              >
                {name} <IconArrowUpRight />
              </a>
              <span className="text-ink-2">{status}</span>
            </div>
          ))}
      </div>
      <p className="text-xs text-ink-2">По ссылке — условия для бизнеса.</p>
    </section>
  );
}
