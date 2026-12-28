"use client";
import { PaymentChoice } from "@/components/erip";

import { ActiveOrders, PastOrders, SizePicker, Suggestions } from "./cart-rows";
import { quantity, selectCart, selectedSizes } from "@/lib/cart-selection";
import { TitleWithKanji } from "@/components/sections";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { carriers, paymentLabel, useCheckoutShipping } from "@/components/shipping";
import useSWR from "swr";
import { guestCart, useGuestCart } from "@/lib/guest-cart";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { ManekiNeko } from "@/components/shop/maneki-neko";
import { Nefuda } from "@/components/shop/nefuda";
import { Receipt } from "@/components/shop/receipt";
import { Masonry } from "@/components/masonry";
import { Avatar } from "@/components/avatar";
import { Button, ButtonLink, EmptyState, ErrorState, Field, IconCheck, IconHandshake, IconTruck, IconPlus, IconX, Input, Modal, Skeleton, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { shownSize, DELIVERY_WAY, type DeliveryWay, deliveryWays, items as itemsLabel, PRICE_ON_REQUEST } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import type { Card, CartGroup, Deal, Me } from "@/lib/types";

/** Guests have a cart too (kept in the browser); signing in is asked only at checkout. */
export default function CartPage() {
  const { me, loading } = useSession();
  if (loading) {
    return (
      <div className="mx-auto flex max-w-[1280px] flex-col gap-10 px-4 py-6 md:px-6 md:py-10">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-56 rounded-3xl" />
      </div>
    );
  }
  return <Cart me={me} />;
}

/**
 * Cart, dressed like every other list: the items are the same cards as on the home page (settings → «Оформление»
 * applies), in three columns with a sticky checkout column taking the fourth's place on desktop. On phones the
 * grid drops to two columns and the buy button parks on a fixed bar above the bottom nav. Deals still run one
 * request per seller. The sheet keeps addresses and comments separate until the buyer submits the summary.
 */
function Cart({ me }: { me: Me | null }) {
  const money = useMoney();
  const guestItems = useGuestCart();
  const server = useSWR<{ groups: CartGroup[]; count: number }>(me ? "/cart" : null);
  // A guest's cart: the browser keeps ids (and sizes), the API shows them grouped like a signed-in cart.
  const guest = useSWR<{ groups: CartGroup[]; count: number }>(!me && guestItems.length ? ["/cart/preview", JSON.stringify(guestItems)] : null, async () => api("/cart/preview", { body: { items: await guestCart.resolveArticles() } }));
  const { data: loaded, error, mutate } = me ? server : guest;
  const data = me ? loaded : guestItems.length ? loaded : { groups: [], count: 0 };
  const { requireAuth, refresh } = useSession();
  const toast = useToast();
  const active = useSWR<{ items: Deal[]; counts: { active: number; completed: number } }>(me ? "/purchases?tab=active" : null);
  const past = useSWR<{ items: Deal[] }>(me && active.data?.counts.completed ? "/purchases?tab=completed" : null);
  const orders = active.data?.items ?? [];
  const history = past.data?.items ?? [];
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [sizing, setSizing] = useState<Card | null>(null);
  const [sent, setSent] = useState<Deal[]>([]);
  const [checkout, setCheckout] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(0);

  const [erip, setErip] = useState<Record<string, boolean>>({});
  const [methods, setMethods] = useState<Record<string, DeliveryWay>>({});
  const [editedPhone, setPhone] = useState<string>();
  const phone = editedPhone ?? me?.phone ?? "";
  const groups = data?.groups ?? [];
  const buyable = selectCart(groups, excluded);
  const shipping = useCheckoutShipping(checkout ? me?.id : undefined, buyable.map(({ g }) => g.seller.id), phone,
    Object.fromEntries(buyable.flatMap(({ g }) => g.remaining == null ? [] : [[g.seller.id, g.remaining]])));
  const [fails, setFails] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);


  const toggle = (id: string, checked: boolean) => {
    setCheckout(false);
    const next = new Set(excluded);
    if (checked) next.delete(id);
    else next.add(id);
    setExcluded(next);
  };

  const saveSizes = async ([size, ...extraSizes]: string[]) => {
    if (!sizing || busy) return;
    setBusy(true);
    try {
      if (!me) guestCart.add(sizing.id, size, extraSizes);
      else {
        await api(`/cart/${sizing.id}`, { body: { size, extraSizes } });
        await mutate();
      }
      setSizing(null);
      setCheckout(false);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Не удалось сохранить размер", { tone: "error" });
    } finally { setBusy(false); }
  };

  const remove = async (listingId: string) => {
    // Размер нужен, чтобы «Вернуть» положило вещь обратно ровно как была.
    setCheckout(false);
    const item = groups.flatMap(g => g.items).find(i => i.id === listingId);
    const [size, ...extraSizes] = item ? selectedSizes(item) : [];
    if (!me) {
      guestCart.remove(listingId);
      toast("Товар убран из корзины", { action: { label: "Вернуть", onClick: () => guestCart.add(listingId, size, extraSizes) } });
      return;
    }
    await mutate((d) => d && { ...d, groups: d.groups.map((g) => ({ ...g, items: g.items.filter((i) => i.id !== listingId) })).filter((g) => g.items.length) }, { revalidate: false });
    try {
      await api(`/cart/${listingId}`, { method: "DELETE" });
      void mutate();
      void refresh();
      toast("Товар убран из корзины", {
        action: {
          label: "Вернуть",
          onClick: () => {
            void api(`/cart/${listingId}`, { body: { size, extraSizes } }).then(() => {
              void mutate();
              void refresh();
            }).catch(() => toast("Не удалось вернуть", { tone: "error" }));
          },
        },
      });
    } catch {
      toast("Не удалось удалить", { tone: "error" });
      void mutate();
    }
  };

  if (error) return <ErrorState message="Не удалось загрузить корзину" onRetry={() => mutate()} />;

  const totalCount = buyable.reduce((s, x) => s + x.g.availableCount, 0);
  const available = groups.flatMap(g => g.items.filter(i => i.status === "PUBLISHED"));
  const all = available.every(i => !excluded.has(i.id));
  const buyLabel = all ? "Купить всё" : "Купить выбранное";
  const invalid = buyable.find(({ g }) => !deliveryWays(g.deliveryOptions).length || g.availableCount > 20);
  const discount = buyable.reduce((n, { g }) => n + g.discount, 0);
  const grand = buyable.reduce((s, x) => s + x.g.total, 0);
  const allNegotiable = buyable.length > 0 && buyable.every(({ items }) => items.every((i) => i.price == null));
  const anyNegotiable = buyable.some(({ items }) => items.some((i) => i.price == null));
  const grandLabel = !buyable.length ? "" : allNegotiable ? PRICE_ON_REQUEST : anyNegotiable ? `от ${money.format(grand)}` : money.format(grand);
  const anyDelivery = buyable.some(({ g }) => wayOf(g) === "DELIVERY");
  // Flat card list in the feed's order: seller groups only matter once the checkout splits the request.
  const sellers = new Map(groups.map(g => [g.seller.id, g.seller]));
  const cards = groups.flatMap(g => g.items).sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
  const control = "grid size-8 shrink-0 place-items-center rounded-full shadow-sm ring-1 ring-ink/10 transition-colors md:size-9";

  function wayOf(g: CartGroup) {
    const ways = deliveryWays(g.deliveryOptions);
    return ways.includes(methods[g.seller.id]) ? methods[g.seller.id] : ways[0];
  }

  const startCheckout = () => {
    setEditing(buyable.length === 1 ? buyable[0].g.seller.id : null);
    setCopied(false);
    setSubmitted(0);
    setCheckout(true);
    const ids = buyable.map(({ items }) => items[0].id);
    if (ids.length) void api("/stats/checkout", { body: { ids } }).catch(() => {});
  };
  const buy = () => (me ? startCheckout() : requireAuth(startCheckout));

  const submitAll = async () => {
    if (busy || invalid || !me || guestItems.length) return;
    const targets = buyable;
    if (!targets.length) return;
    if (anyDelivery && (!shipping.ready || delivery.some(({g}) => !shipping.available(g.seller.id)))) return;
    const numbers = targets.map(({ g }) => wayOf(g) === "DELIVERY" ? shipping.newPhone(g.seller.id) : phone.trim());
    const rememberPhone = !me.phone && new Set(numbers.filter(Boolean)).size === 1;
    setBusy(true);
    const deals: Deal[] = [];
    const errors: Record<string, string> = {};
    let priceChanged = false;
    // One request per seller, all in parallel: the way the deals themselves work.
    await Promise.all(
      targets.map(async ({ g, items }, index) => {
        const way = wayOf(g);
        const anyNeg = items.some((i) => i.price == null);
        try {
          const d = await api<Deal>("/requests", {
            body: {
              listingIds: items.map((i) => i.id),
              // The total shown is sent along: a price the seller changed meanwhile comes back as PRICE_CHANGED.
              ...(anyNeg ? {} : { expectedTotal: g.total }),
              erip: !!g.seller.eripAvailable && !!erip[g.seller.id],
              deliveryMethod: way,
              recipient: way === "DELIVERY" ? shipping.recipient(g.seller.id) : undefined,
              contactPhone: phone || null,
              rememberPhone: rememberPhone && !!numbers[index],
              buyerComment: comments[g.seller.id]?.trim() || null,
            },
          });
          deals.push(d);
        } catch (e) {
          errors[g.seller.id] = e instanceof ApiError ? Object.values(e.fields)[0] || e.message : "Не удалось отправить запрос";
          if (e instanceof ApiError && e.code === "PRICE_CHANGED") priceChanged = true;
        }
      }),
    );
    setFails(errors);
    setEditing(null);
    setSubmitted(n => n + deals.length);
    if (deals.length) {
      const done = targets.filter(({g}) => !errors[g.seller.id]);
      setExcluded(prev => new Set([...prev, ...done.flatMap(({items}) => items.map(i => i.id))]));
      setComments(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => errors[id])));
    }
    if (priceChanged) void mutate();
    if (deals.length) {
      setSent((s) => [...s, ...deals]);
      if (anyDelivery) void shipping.refreshAddresses();
      void active.mutate();
      void refresh();
      await mutate().catch(() => undefined);
      if (!Object.keys(errors).length) setCheckout(false);
    }
    setBusy(false);
  };

  const current = checkout ? buyable.find(({g}) => g.seller.id === editing)?.g : undefined;
  const delivery = buyable.filter(({g}) => wayOf(g) === "DELIVERY");
  const missing = checkout ? delivery.filter(({g}) => !shipping.complete(g.seller.id)) : [];
  const sid = current?.seller.id ?? "";
  const copyTo = current && wayOf(current) === "DELIVERY" && shipping.ready
    ? missing.map(({g}) => g.seller.id).filter(id => id !== sid && shipping.compatible(sid, id)) : [];
  const next = missing.find(({g}) => g.seller.id !== sid && !(copied && copyTo.includes(g.seller.id)));
  const multiple = buyable.length > 1;
  const go = (id: string | null) => {
    setEditing(id);
    setCopied(false);
    document.getElementById("order-step")?.closest("[data-sheet-scroll]")?.scrollTo({ top: 0 });
  };
  const close = () => { if (!busy) setCheckout(false); };
  const name = (g: CartGroup) => g.items[0].seller.brand || g.seller.displayName || "@" + g.seller.username;
  const canSend = !!me && !guestItems.length && (!anyDelivery || shipping.ready);
  const checkoutForm = checkout && (
    <Modal open={checkout && !!buyable.length && !invalid} onClose={close}
      onBack={current && multiple ? () => go(null) : undefined} backLabel="К заказам"
      title={current && multiple ? "Заказ " + (buyable.findIndex(x => x.g === current)+1) + " из " + buyable.length : "Оформление"}>
      <form id="order-step" key={sid} className="grid min-w-0 grid-cols-1 gap-4" onSubmit={e => {
        e.preventDefault();
        if (busy) return;
        if (current) {
          if (wayOf(current) === "DELIVERY" && !shipping.complete(sid)) {
            toast("Проверьте адрес, телефон и индекс", { tone: "error" });
            return;
          }
          if (multiple) {
            if (copied && copyTo.length) shipping.copy(sid, copyTo);
            go(next?.g.seller.id ?? null);
            return;
          }
        }
        if (missing.length) go(missing[0].g.seller.id);
        else if (canSend) void submitAll();
      }}>
        {submitted > 0 && <p role="status" className="text-sm text-indigo">Уже отправлено: {submitted}. Осталось проверить следующие заказы.</p>}
        {current ? <>
          <div className="max-h-[26svh] space-y-3 overflow-y-auto border-b border-line pb-4">
            {current.items.map(i => (
              <div key={i.id} className="flex items-center gap-3">
                <div className="h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-skeleton">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {i.cover && <img src={i.cover.urls.s} alt="" className="size-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs text-muted">
                    <Avatar username={current.seller.username} avatar={current.seller.avatar} className="size-5 shrink-0" />
                    <span className="truncate">{name(current)}</span>
                  </div>
                  <p className="mt-1 break-words text-[15px] font-semibold leading-snug">{i.title}</p>
                  <p className="mt-1 text-sm text-muted">{selectedSizes(i).join(", ") || i.size}</p>
                </div>
                {(multiple || current.items.length > 1) && <span className="tabular text-sm font-semibold">{i.price == null ? PRICE_ON_REQUEST : money.format(i.price * quantity(i))}</span>}
              </div>
            ))}
          </div>
          {current.discountPercent > 0 && <p className="text-sm text-indigo">Скидка −{current.discountPercent}% · экономия {money.format(current.discount)}</p>}
          {deliveryWays(current.deliveryOptions).length > 1 ?
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-ink/5 p-1">{deliveryWays(current.deliveryOptions).map(d =>
              <button type="button" key={d} aria-pressed={wayOf(current) === d}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl px-1 text-sm font-medium leading-tight transition-colors aria-pressed:bg-indigo aria-pressed:text-white"
                onClick={() => { setMethods(m => ({ ...m, [sid]: d })); setCopied(false); }}>
                {d === "IN_PERSON" ? <IconHandshake className="size-5 shrink-0" /> : <IconTruck className="size-5 shrink-0" />}
                {DELIVERY_WAY[d].title}
              </button>)}</div>
            : <h3 className="font-semibold">{DELIVERY_WAY[wayOf(current)].title}</h3>}
          {wayOf(current) === "DELIVERY" ? <>
            {shipping.render(sid)}
            {copyTo.length > 0 && <label className="flex items-center gap-3 rounded-xl bg-ink/5 p-3 text-sm">
              <input type="checkbox" className="size-5 shrink-0 accent-indigo" checked={copied} onChange={e => setCopied(e.target.checked)} />
              Использовать этот адрес и для других заказов без адреса ({copyTo.length})
            </label>}
          </> : !multiple && (
<Field label="Телефон для встречи" htmlFor="cart-phone">
              <Input id="cart-phone" type="tel" autoComplete="tel" maxLength={30} value={phone} onChange={e => setPhone(e.target.value)} />
            </Field>
          )}
          {current.seller.eripAvailable && current.total > 0 && <PaymentChoice value={!!erip[sid]} change={v => setErip(prev => ({ ...prev, [sid]: v }))} />}
          <details className="group">
            <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm font-medium text-indigo [&::-webkit-details-marker]:hidden"><IconPlus className="size-4 transition-transform group-open:rotate-45" />Комментарий продавцу</summary>
            <Textarea className="mt-3 min-h-20" aria-label="Комментарий продавцу" maxLength={300} value={comments[sid] ?? ""}
              onChange={e => setComments({...comments, [sid]: e.target.value})} />
          </details>
          {fails[sid] && <p role="alert" className="text-sm text-danger">{fails[sid]}</p>}
        </> : <div className="min-w-0 divide-y divide-line">
          {buyable.map(({g}) => {
            const id = g.seller.id;
            const address = wayOf(g) === "DELIVERY" && shipping.ready && shipping.complete(id) ? shipping.recipient(id) : null;
            return <button key={id} type="button" disabled={busy} onClick={() => go(id)}
              className="flex w-full min-w-0 items-start gap-3 py-3 text-left focus:not-focus-visible:outline-none">
              <Avatar username={g.seller.username} avatar={g.seller.avatar} className="size-8 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="flex justify-between gap-2"><b className="truncate">{name(g)}</b><b className="shrink-0 tabular">{money.format(g.total)}</b></span>
                <span className="block truncate text-sm text-muted">{itemsLabel(g.availableCount)} · {g.items.map(i => i.title).join(", ")}</span>
                {g.seller.eripAvailable && <span className="block text-sm">{erip[id] ? "ЕРИП" : "Оплата при получении"}</span>}
                <span className="mt-1 block break-words text-sm text-indigo">{wayOf(g) === "IN_PERSON" ? "Передача лично" : address ?
                  [carriers[address.carrier],address.city,address.address].join(" · ") : "Указать адрес"}</span>
                {address && <span className="block text-xs text-muted">{paymentLabel(address.payer)}</span>}
                {g.discountPercent > 0 && <span className="text-xs text-indigo">Скидка −{g.discountPercent}%</span>}
                {fails[id] && <span role="alert" className="block text-sm text-danger">{fails[id]}</span>}
              </span><span aria-hidden className="self-center text-xl text-muted">›</span>
            </button>;
          })}
        </div>}
        {(!current || !multiple) && <>
          {!current && buyable.some(({g}) => wayOf(g) === "IN_PERSON") &&
            <Field label="Телефон для встречи" htmlFor="cart-phone">
              <Input id="cart-phone" type="tel" autoComplete="tel" maxLength={30} value={phone} onChange={e => setPhone(e.target.value)} />
            </Field>}
          <div className="flex items-center justify-between border-t border-line pt-4">
            <span className="text-lg font-semibold">Итого</span><Nefuda className="tabular text-xl font-bold">{grandLabel}</Nefuda>
          </div>
        </>}
        <Button type="submit" block loading={busy} disabled={current ? (wayOf(current) === "DELIVERY" && (!shipping.ready || !shipping.available(sid))) : !missing.length && !canSend}>
          {current && multiple ? (next ? "Далее" : "К сводке") : !current && missing.length ? "Указать доставку" :
            multiple ? "Отправить запросы продавцам" : "Отправить запрос продавцу"}
        </Button>
      </form>
    </Modal>
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 md:px-6 md:py-10">
      <TitleWithKanji kanji="買物籠">
        <h1 className="rise text-3xl font-bold tracking-tight md:text-4xl">
          Корзина{cards.length > 0 && <span className="ml-2 text-xl font-normal text-muted">· {itemsLabel(cards.reduce((n, i) => n + quantity(i), 0))}</span>}
        </h1>
      </TitleWithKanji>
      {sizing && <SizePicker item={sizing} busy={busy} close={() => setSizing(null)} save={saveSizes} />}
      {!checkout && <ActiveOrders orders={orders} count={active.data?.counts.active ?? orders.length} />}

      {sent.length > 0 && !orders.length && (
        <div className="mt-6 rounded-2xl bg-ok-soft p-4 text-sm text-ok">
          {sent.length === 1 ? "Запрос отправлен продавцу." : `Отправлено запросов: ${sent.length}.`} Мы сообщим, когда продавец ответит.{" "}
          {sent.length === 1 ? (
            <Link href={sent[0].threadId ? `/messages/${sent[0].threadId}` : `/deals/${sent[0].id}`} className="font-semibold underline">
              Открыть переписку
            </Link>
          ) : (
            <Link href="/purchases" className="font-semibold underline">
              Мои покупки
            </Link>
          )}
        </div>
      )}

      {!data ? (
        <div className="mt-8 flex flex-col gap-4">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-56 rounded-3xl" />
          ))}
        </div>
      ) : !cards.length ? (
        <div className="mt-8">
          <EmptyState art={<ManekiNeko className="mb-2 h-44" />} title="Корзина пуста">
            <ButtonLink href="/">Смотреть вещи</ButtonLink>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-8 flex flex-col gap-8 lg:flex-row">
          <div className="min-w-0 flex-1">
            {checkoutForm}
            {invalid && <p role="alert" className="mb-4 text-sm text-danger">{invalid.g.availableCount > 20 ? "Выберите до 20 вещей одного продавца" : "У выбранных вещей нет общего способа получения. Оформите их отдельно."}</p>}
            <Masonry items={cards} source="search" breakpoints={[[0, 2], [720, 3]]} overlayPos="row" overlay={card => {
              const seller = sellers.get(card.seller.id);
              const sizes = selectedSizes(card);
              const live = card.status === "PUBLISHED";
              return (
                <div className="pointer-events-none absolute inset-2 flex flex-col items-start justify-between">
                  <div className="flex w-full items-center gap-1.5">
                    <Link href={`/u/${card.seller.username}`} aria-label={`Профиль @${card.seller.username}`}
                      className="pointer-events-auto mr-auto rounded-full shadow-sm ring-2 ring-surface">
                      <Avatar username={card.seller.username} avatar={seller?.avatar} className="size-7 md:size-8" />
                    </Link>
                    {live && <label className="pointer-events-auto relative cursor-pointer">
                      <input type="checkbox" className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                        aria-label={`Выбрать «${card.title}»`} disabled={busy} checked={!excluded.has(card.id)}
                        onChange={e => toggle(card.id, e.target.checked)} />
                      <span className={clsx(control, "bg-surface text-transparent peer-checked:bg-indigo peer-checked:text-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-indigo")}>
                        <IconCheck className="size-5 stroke-[2.4]" />
                      </span>
                    </label>}
                    <button type="button" disabled={busy} aria-label={`Убрать «${card.title}» из корзины`} onClick={() => void remove(card.id)}
                      className={clsx(control, "pointer-events-auto bg-surface text-ink hover:text-shu")}><IconX className="size-5" /></button>
                  </div>
                  {!!card.stockSizes?.length && live && <button type="button" disabled={busy} onClick={() => setSizing(card)}
                    aria-label={`Изменить размер: ${card.title}`} className="pointer-events-auto mt-auto max-w-[47%] self-end truncate rounded-full bg-surface/95 px-2.5 py-1.5 text-xs font-semibold shadow-sm">
                    {sizes.length > 2 ? `Размеры · ${sizes.length}` : sizes.join(", ") || "Размер"}
                  </button>}
                  {!card.stockSizes?.length && shownSize(card.size) && <span className="mt-auto max-w-[47%] self-end truncate rounded-full bg-surface/95 px-2.5 py-1.5 text-xs font-semibold shadow-sm">{card.size}</span>}
                </div>
              );
            }} />
          </div>

          {/* The checkout column: one long receipt — the shop's header, every seller as a position line, the
              totals, the barcode; the bottom of the paper is the «Купить всё» button. No card behind it: the
              receipt itself is the panel, and it sticks while the cards scroll past. */}
          <aside className="hidden w-[340px] shrink-0 lg:block">
            <div className="sticky top-24">
              {buyable.length > 0 && !invalid ? (
                <>
                  <Receipt buyLabel={buyLabel} busy={busy}
                    lines={buyable.flatMap(({ g, items }) => [
                      // The seller's line: just the name, no price and no avatar — like a section on a receipt.
                      { name: g.items[0].seller.brand || `@${g.seller.username}` },
                      ...items.map((i) => ({
                        name: <Link href={`/item/${i.id}`} className="block truncate hover:underline">{i.title}{selectedSizes(i).length ? ` · ${selectedSizes(i).join(", ")}` : ""}</Link>,
                        price: i.price == null ? "договорная" : money.format(i.price * quantity(i)),
                        indent: true,
                      })),
                    ])}
                    footerLines={[{ name: "Позиций", price: String(totalCount) }, ...(discount ? [{ name: "Скидка", price: "−" + money.format(discount) }] : [])]}
                    sum={grandLabel}
                    note={buyable.some(({g}) => g.seller.eripAvailable) ? "за вещи" : "при получении"}
                    onBuy={buy}
                  />
                  <p className="mt-3 text-center text-sm">
                    <Link href="/terms#returns" className="text-ink-2 underline underline-offset-4 hover:text-ink">
                      Возврат, обмен и гарантии
                    </Link>
                  </p>
                </>
              ) : (
                <div className="rounded-[28px] bg-surface p-5 shadow-[var(--shadow-paper)]">
                  <p className="text-sm text-ink-2">{available.length ? "Выберите вещи для оформления" : "Эти вещи сейчас недоступны для покупки"}</p>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Phones: the receipt rides at the bottom of the viewport while the page scrolls and parks itself
          (sticky) right above the footer instead of covering it. */}
      {!checkout && <PastOrders orders={history} onChange={() => void past.mutate()} />}
      {!checkout && data && (!me || active.data) && !orders.length && (!cards.length || !active.data?.counts.completed) && <Suggestions exclude={new Set([...cards, ...history.flatMap(d => d.items)].map(i => i.id))} />}
      {buyable.length > 0 && !invalid && !checkout && (
        <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 mx-auto mt-6 -mb-2 max-w-sm lg:hidden">
          <Receipt compact buyLabel={buyLabel} busy={busy} lines={[]} sum={grandLabel} note={itemsLabel(totalCount)} onBuy={buy} />
        </div>
      )}
    </div>
  );
}
