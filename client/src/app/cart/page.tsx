"use client";

import { RollingNumber } from "@/components/live-count";
import { TitleWithKanji } from "@/components/sections";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { guestCart, useGuestCart } from "@/lib/guest-cart";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { ManekiNeko } from "@/components/shop/maneki-neko";
import { Nefuda } from "@/components/shop/nefuda";
import { Receipt } from "@/components/shop/receipt";
import { ItemCard } from "@/components/item-card";
import { Masonry } from "@/components/masonry";
import { Avatar } from "@/components/avatar";
import { Badge, Button, ButtonLink, EmptyState, ErrorState, Field, IconX, Input, OptionCard, Skeleton, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { DELIVERY_WAY, type DeliveryWay, deliveryWays, items as itemsLabel, PRICE_ON_REQUEST } from "@/lib/labels";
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
 * request per seller: the checkout in the side panel picks each seller's way of receiving, while the phone, the
 * address and the comment are filled in once for everyone; one submit sends a request to every seller.
 */
function Cart({ me }: { me: Me | null }) {
  const money = useMoney();
  const guestItems = useGuestCart();
  const server = useSWR<{ groups: CartGroup[]; count: number }>(me ? "/cart" : null);
  // A guest's cart: the browser keeps ids (and sizes), the API shows them grouped like a signed-in cart.
  const guest = useSWR<{ groups: CartGroup[]; count: number }>(!me && guestItems.length ? ["/cart/preview", JSON.stringify(guestItems)] : null, () => api("/cart/preview", { body: { items: guestItems } }));
  const { data: loaded, error, mutate } = me ? server : guest;
  const data = me ? loaded : guestItems.length ? loaded : { groups: [], count: 0 };
  const { requireAuth, refresh } = useSession();
  const toast = useToast();
  const [sent, setSent] = useState<Deal[]>([]);
  const [checkout, setCheckout] = useState(false);
  const [methods, setMethods] = useState<Record<string, DeliveryWay>>({});
  const [editedPhone, setPhone] = useState<string>();
  const phone = editedPhone ?? me?.phone ?? "";
  const [comment, setComment] = useState("");
  const [point, setPoint] = useState("");
  const [pointError, setPointError] = useState("");
  const [fails, setFails] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);


  const remove = async (listingId: string) => {
    // Размер нужен, чтобы «Вернуть» положило вещь обратно ровно как была.
    const size = data?.groups.flatMap((g) => g.items).find((i) => i.id === listingId)?.size ?? null;
    if (!me) {
      guestCart.remove(listingId);
      toast("Товар убран из корзины", { action: { label: "Вернуть", onClick: () => guestCart.add(listingId, size) } });
      return;
    }
    await mutate((d) => d && { ...d, groups: d.groups.map((g) => ({ ...g, items: g.items.filter((i) => i.id !== listingId) })).filter((g) => g.items.length) }, { revalidate: false });
    try {
      await api(`/cart/${listingId}`, { method: "DELETE" });
      void refresh();
      toast("Товар убран из корзины", {
        action: {
          label: "Вернуть",
          onClick: () => {
            void api(`/cart/${listingId}`, { body: { size: size ?? undefined } }).then(() => {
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

  // Groups whose items can be bought right now: they make the total and the buy button.
  const buyable = (data?.groups ?? []).map((g) => ({ g, items: g.items.filter((i) => i.status === "PUBLISHED") })).filter((x) => x.items.length);
  const totalCount = buyable.reduce((s, x) => s + x.items.length, 0);
  const grand = buyable.reduce((s, x) => s + x.g.total, 0);
  const allNegotiable = buyable.length > 0 && buyable.every(({ items }) => items.every((i) => i.price == null));
  const anyNegotiable = buyable.some(({ items }) => items.some((i) => i.price == null));
  const grandLabel = !buyable.length ? "" : allNegotiable ? PRICE_ON_REQUEST : anyNegotiable ? `от ${money.format(grand)}` : money.format(grand);
  const anyDelivery = buyable.some(({ g }) => wayOf(g) === "DELIVERY");
  // Flat card list in the feed's order: seller groups only matter once the checkout splits the request.
  const cards: Card[] = (data?.groups ?? []).flatMap((g) => g.items);

  function wayOf(g: CartGroup) {
    return methods[g.seller.id] ?? deliveryWays(g.deliveryOptions)[0];
  }

  const buy = () => (me ? setCheckout(true) : requireAuth(() => setCheckout(true)));

  const submitAll = async () => {
    const targets = buyable.filter(({ g }) => deliveryWays(g.deliveryOptions).length > 0);
    if (!targets.length) return;
    const addressMissing = targets.some(({ g }) => wayOf(g) === "DELIVERY" && !point.trim());
    setPointError(addressMissing ? "Укажите город и адрес доставки" : "");
    if (addressMissing) return;
    setBusy(true);
    const deals: Deal[] = [];
    const errors: Record<string, string> = {};
    let priceChanged = false;
    // One request per seller, all in parallel: the way the deals themselves work.
    await Promise.all(
      targets.map(async ({ g, items }) => {
        const way = wayOf(g);
        const anyNeg = items.some((i) => i.price == null);
        try {
          const d = await api<Deal>("/requests", {
            body: {
              listingIds: items.map((i) => i.id),
              // The total shown is sent along: a price the seller changed meanwhile comes back as PRICE_CHANGED.
              ...(anyNeg ? {} : { expectedTotal: g.total }),
              deliveryMethod: way,
              deliveryPoint: way === "DELIVERY" ? point : null,
              contactPhone: phone || null,
              buyerComment: comment || null,
            },
          });
          deals.push(d);
        } catch (e) {
          errors[g.seller.id] = e instanceof ApiError ? e.message : "Не удалось отправить запрос";
          if (e instanceof ApiError && e.code === "PRICE_CHANGED") priceChanged = true;
        }
      }),
    );
    setBusy(false);
    setFails(errors);
    if (priceChanged) void mutate();
    if (deals.length) {
      setSent((s) => [...s, ...deals]);
      if (!Object.keys(errors).length) {
        setCheckout(false);
        void mutate();
        void refresh();
      }
    }
  };

  const checkoutForm = (idp: string, wide: boolean) =>
    checkout && (
      <form
        className="flex flex-col gap-4 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submitAll();
        }}
      >
        <Field label="Телефон для связи" htmlFor={`${idp}-cart-phone`} hint="Покажем продавцу только после подтверждения">
          <Input id={`${idp}-cart-phone`} name="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        {anyDelivery && (
          <Field label="Город и адрес доставки" htmlFor={`${idp}-cart-point`} required error={pointError}>
            <Input id={`${idp}-cart-point`} name="deliveryPoint" autoComplete="street-address" value={point} onChange={(e) => setPoint(e.target.value)} error={pointError} placeholder="Минск, ул. Притыцкого, 29, кв. 12" />
          </Field>
        )}
        <Field label="Комментарий продавцам" htmlFor={`${idp}-cart-comment`} hint={`Придёт первым сообщением в чат каждому · ${comment.length}/300`}>
          <Textarea id={`${idp}-cart-comment`} maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} className="min-h-20" />
        </Field>
        {/* Each seller picks up only their way of receiving. */}
        {buyable.map(({ g }) => {
          const available = g.items.filter((i) => i.status === "PUBLISHED");
          const ways = deliveryWays(g.deliveryOptions);
          if (!available.length || !ways.length) return null;
          return (
            <fieldset key={g.seller.id} className="min-w-0">
              <legend className="mb-2 flex w-full flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium text-ink-2">
                  Получение у{" "}
                  <Link href={`/u/${g.seller.username}`} className="inline-flex items-center gap-1.5 align-middle hover:underline">
                    <Avatar username={g.seller.username} avatar={g.seller.avatar} className="size-5" />@{g.seller.username}
                  </Link>
                </span>
                <Nefuda className="tabular text-[15px] font-bold"><RollingNumber value={g.total} format={money.format} /></Nefuda>
              </legend>
              <div className={clsx("grid gap-2", wide ? "grid-cols-2" : "grid-cols-1")}>
                {ways.length === 1 ? (
                  // One way only: a fact, not a choice.
                  <OptionCard fixed seal={DELIVERY_WAY[ways[0]].seal} title={DELIVERY_WAY[ways[0]].only} hint={DELIVERY_WAY[ways[0]].hint} />
                ) : (
                  ways.map((d) => (
                    <OptionCard key={d} name={`delivery-${idp}-${g.seller.id}`} checked={wayOf(g) === d} onChange={() => setMethods((m) => ({ ...m, [g.seller.id]: d }))} seal={DELIVERY_WAY[d].seal} title={DELIVERY_WAY[d].title} hint={d === "IN_PERSON" ? "Обсудите в чате" : "Оплачивается отдельно"} />
                  ))
                )}
              </div>
              {fails[g.seller.id] && (
                <p role="alert" className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
                  {fails[g.seller.id]}
                </p>
              )}
            </fieldset>
          );
        })}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <span className="text-ink-2">
            К оплате
            <span className="block text-sm text-muted">при получении</span>
          </span>
          <Nefuda className="tabular ml-4 text-[26px] font-bold leading-tight">{anyNegotiable || !buyable.length ? grandLabel : <RollingNumber value={grand} format={money.format} />}</Nefuda>
        </div>
        <Button type="submit" size="lg" block loading={busy}>
          {busy ? "Отправляем запрос…" : buyable.length > 1 ? "Отправить запросы продавцам" : "Отправить запрос продавцу"}
        </Button>
        <p className="text-xs text-muted">
          <Badge tone="muted">48 ч</Badge> на ответ продавца. До подтверждения вещи не резервируются.
        </p>
        <button type="button" onClick={() => setCheckout(false)} className="text-sm text-ink-2 underline underline-offset-4 hover:text-ink">
          Вернуться к вещам
        </button>
      </form>
    );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 md:px-6 md:py-10">
      <TitleWithKanji kanji="買物籠">
        <h1 className="rise text-3xl font-bold tracking-tight md:text-4xl">
          Корзина{data && data.count > 0 && <span className="ml-2 text-xl font-normal text-muted">· {itemsLabel(data.count)}</span>}
        </h1>
      </TitleWithKanji>
      {sent.length > 0 && (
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
      ) : data.groups.length === 0 ? (
        <div className="mt-8">
          <EmptyState art={<ManekiNeko className="mb-2 h-44" />} title="Корзина пуста" hint="Собирайте вещи одного продавца в один запрос — так проще договориться о передаче">
            <ButtonLink href="/">Смотреть вещи</ButtonLink>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-8 flex flex-col gap-8 lg:flex-row">
          {/* Без items-start: aside тянется на высоту сетки карточек, и sticky-панели есть куда «ехать».
              The cards, exactly as the feed lays them out — Pinterest masonry, photos keep their proportions;
              ✕ on hover lifts the item out of the cart. Two columns on phones, three from tablet width up. */}
          <div className="min-w-0 flex-1">
            <div className="lg:hidden">{checkoutForm("m", true)}</div>
            <Masonry
              items={cards}
              source="search"
              breakpoints={[
                [0, 2],
                [720, 3],
              ]}
              overlayPos="tl"
              overlay={(card) => (
                <button
                  type="button"
                  aria-label={`Убрать «${card.title}» из корзины`}
                  onClick={() => void remove(card.id)}
                  className="grid size-8 place-items-center rounded-full bg-surface/90 text-ink shadow-md backdrop-blur transition-opacity duration-200 hover:bg-surface hover:opacity-100 md:opacity-0 [.relative:focus-within_&]:opacity-100 [.relative:hover_&]:opacity-100"
                >
                  <IconX className="size-4" />
                </button>
              )}
            />
          </div>

          {/* The checkout column: one long receipt — the shop's header, every seller as a position line, the
              totals, the barcode; the bottom of the paper is the «Купить всё» button. No card behind it: the
              receipt itself is the panel, and it sticks while the cards scroll past. */}
          <aside className="hidden w-[340px] shrink-0 lg:block">
            <div className="sticky top-24">
              {checkout ? (
                <div className="flex flex-col gap-4 rounded-[28px] bg-surface p-5 shadow-[var(--shadow-paper)]">{checkoutForm("d", false)}</div>
              ) : buyable.length > 0 ? (
                <>
                  <Receipt
                    lines={buyable.flatMap(({ g, items }) => [
                      // The seller's line: just the name, no price and no avatar — like a section on a receipt.
                      { name: `@${g.seller.username}` },
                      ...items.map((i) => ({
                        name: <Link href={`/item/${i.id}`} className="block truncate hover:underline">{i.title}</Link>,
                        price: i.price == null ? "договорная" : money.format(i.price),
                        indent: true,
                      })),
                    ])}
                    footerLines={[{ name: "Позиций", price: String(totalCount) }]}
                    sum={grandLabel}
                    note="при получении"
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
                  <p className="text-sm text-ink-2">Эти вещи сейчас недоступны для покупки — уберите их или зайдите позже.</p>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Phones: the receipt rides at the bottom of the viewport while the page scrolls and parks itself
          (sticky) right above the footer instead of covering it. */}
      {buyable.length > 0 && !checkout && (
        <div className="sticky bottom-[calc(76px+env(safe-area-inset-bottom))] z-40 mx-auto mt-6 -mb-2 max-w-sm lg:hidden">
          <Receipt compact lines={[]} sum={grandLabel} note={itemsLabel(totalCount)} onBuy={buy} />
        </div>
      )}
    </div>
  );
}
