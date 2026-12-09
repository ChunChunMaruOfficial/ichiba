"use client";

import { TitleWithKanji } from "@/components/sections";
import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { guestCart, useGuestCart } from "@/lib/guest-cart";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { ManekiNeko } from "@/components/shop/maneki-neko";
import { Nefuda } from "@/components/shop/nefuda";
import { Badge, Button, ButtonLink, EmptyState, ErrorState, Field, IconX, Input, OptionCard, Skeleton, StatusBadge, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { conditionLabel, DELIVERY_WAY, type DeliveryWay, deliveryWays, items as itemsLabel, PRICE_ON_REQUEST } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import type { CartGroup, Deal, Me } from "@/lib/types";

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
 * Cart (frame 12), laid out like a usual marketplace's: one sheet holds every seller — a compact header with the
 * seller's nick and their total, then dense rows of items — and one «Купить» button underneath. Deals still run one
 * request per seller, so buying unfolds a shared checkout: each seller picks up only their way of receiving, while
 * the phone, the address and the comment are filled in once for everyone; one submit sends a request to every seller.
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
  const [phone, setPhone] = useState("");
  const [comment, setComment] = useState("");
  const [point, setPoint] = useState("");
  const [pointError, setPointError] = useState("");
  const [fails, setFails] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // The phone comes with the session, which resolves after the first render here.
  useEffect(() => {
    if (me?.phone) setPhone((p) => p || me.phone!);
  }, [me]);

  const remove = async (listingId: string) => {
    if (!me) return guestCart.remove(listingId);
    await mutate((d) => d && { ...d, groups: d.groups.map((g) => ({ ...g, items: g.items.filter((i) => i.id !== listingId) })).filter((g) => g.items.length) }, { revalidate: false });
    try {
      await api(`/cart/${listingId}`, { method: "DELETE" });
      void refresh();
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

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 md:px-6 md:py-10">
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
        <div className="rise mt-8 overflow-hidden rounded-3xl bg-surface shadow-[var(--shadow-paper)]">
          {/* Every seller is a section of the same sheet: header, their items, (in checkout) their way of receiving. */}
          <div className="divide-y divide-line/70">
            {data.groups.map((g) => (
              <SellerBlock
                key={g.seller.id}
                group={g}
                checkout={checkout}
                method={wayOf(g)}
                onMethod={(d) => setMethods((m) => ({ ...m, [g.seller.id]: d }))}
                fail={fails[g.seller.id]}
                onRemove={remove}
              />
            ))}
          </div>

          {buyable.length > 0 &&
            (checkout ? (
              <form
                className="flex flex-col gap-4 border-t border-line bg-kraft/25 p-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitAll();
                }}
              >
                <Field label="Телефон для связи" htmlFor="cart-phone" hint="Покажем продавцу только после подтверждения">
                  <Input id="cart-phone" name="phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </Field>
                {anyDelivery && (
                  <Field label="Город и адрес доставки" htmlFor="cart-point" required error={pointError}>
                    <Input id="cart-point" name="deliveryPoint" autoComplete="street-address" value={point} onChange={(e) => setPoint(e.target.value)} error={pointError} placeholder="Минск, ул. Притыцкого, 29, кв. 12" />
                  </Field>
                )}
                <Field label="Комментарий продавцам" htmlFor="cart-comment" hint={`Придёт первым сообщением в чат каждому · ${comment.length}/300`}>
                  <Textarea id="cart-comment" maxLength={300} value={comment} onChange={(e) => setComment(e.target.value)} className="min-h-20" />
                </Field>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-ink-2">
                    К оплате
                    <span className="block text-sm text-muted">при получении</span>
                  </span>
                  <Nefuda className="tabular ml-4 text-[28px] font-bold leading-tight">{grandLabel}</Nefuda>
                </div>
                <Link href="/terms#returns" className="text-sm text-ink-2 underline underline-offset-4">
                  Возврат, обмен и гарантии
                </Link>
                <Button type="submit" size="lg" block loading={busy}>
                  {busy ? "Отправляем запрос…" : buyable.length > 1 ? "Отправить запросы продавцам" : "Отправить запрос продавцу"}
                </Button>
                <p className="text-xs text-muted">
                  <Badge tone="muted">48 ч</Badge> на ответ продавца. До подтверждения вещи не резервируются.
                </p>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line p-5">
                <div className="min-w-0">
                  <span className="text-ink-2">
                    К оплате
                    <span className="block text-sm text-muted">при получении</span>
                  </span>
                  <Nefuda className="tabular mt-1 text-[26px] font-bold leading-tight">{grandLabel}</Nefuda>
                </div>
                <Button size="lg" onClick={buy}>
                  Купить · {itemsLabel(totalCount)}
                </Button>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

/** One seller's part of the cart sheet: a compact header (nick, city, their total on the paper tag), dense item
    rows, and — in checkout — only their way of receiving: the rest of the form is shared for everyone. */
function SellerBlock({ group: g, checkout, method, onMethod, fail, onRemove }: { group: CartGroup; checkout: boolean; method?: DeliveryWay; onMethod: (d: DeliveryWay) => void; fail?: string; onRemove: (id: string) => void }) {
  const money = useMoney();
  const available = g.items.filter((i) => i.status === "PUBLISHED");
  const ways = deliveryWays(g.deliveryOptions);
  // Items «по договорённости» have no price: with some of them the total is a floor («от N BYN»), with only them
  // there is no number at all.
  const negotiable = available.filter((i) => i.price == null).length;
  const totalLabel = !negotiable ? money.format(g.total) : negotiable === available.length ? PRICE_ON_REQUEST : `от ${money.format(g.total)}`;
  // One item: its own price row says it all, the shop's tag would just repeat the same number above it.
  const single = available.length === 1;
  return (
    <section>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pb-1 pt-4 md:px-5">
        <div className="min-w-0">
          <Link href={`/u/${g.seller.username}`} className="block truncate font-semibold hover:underline">
            @{g.seller.username}
          </Link>
          {g.seller.city && <span className="text-sm text-muted">{g.seller.city}</span>}
        </div>
        {/* The shop's paper tag, as on the item page: compact, so the nick keeps its room. */}
        {!single && (
          <Nefuda className="tabular shrink-0 text-[20px] font-bold leading-tight">
            {totalLabel}
            {g.discountPercent > 0 && <s className="ml-1.5 text-xs font-medium opacity-60">{g.subtotal}</s>}
          </Nefuda>
        )}
      </header>
      {(g.discountPercent > 0 || g.nextTier) && (
        <p className={clsx("mx-4 mb-3 rounded-xl px-3 py-2 text-sm md:mx-5", g.discountPercent > 0 ? "bg-ok-soft text-ok" : "bg-kraft/60")}>
          {g.discountPercent > 0 && (
            <b className="font-semibold">
              Скидка за комплект −{g.discountPercent}%: −{money.format(g.discount)}.{" "}
            </b>
          )}
          {g.nextTier && (
            <>
              Добавьте ещё {itemsLabel(g.nextTier.needItems)} от @{g.seller.username} — скидка {g.nextTier.percent}%.{" "}
              <Link href={`/u/${g.seller.username}`} className="underline underline-offset-4">
                В гардероб
              </Link>
            </>
          )}
        </p>
      )}
      <ul>
        {g.items.map((i) => (
          <li key={i.id} className={clsx("flex items-center gap-3 px-4 py-2.5 md:px-5", i.status !== "PUBLISHED" && "opacity-60")}>
            <Link href={`/item/${i.id}`} className="w-14 shrink-0 overflow-hidden rounded-lg bg-skeleton" style={{ aspectRatio: "4 / 5" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {i.cover && <img src={i.cover.urls.s} alt="" width={56} height={70} className="size-full object-contain" />}
            </Link>
            <div className="min-w-0 flex-1">
              <Link href={`/item/${i.id}`} className="block truncate font-medium hover:underline">
                {i.title}
              </Link>
              <p className="text-sm text-ink-2">{[i.size, i.condition && conditionLabel(i.condition, i.hasTags)].filter(Boolean).join(" · ")}</p>
              {i.status !== "PUBLISHED" && <StatusBadge status={i.status} className="mt-1" />}
            </div>
            {single ? (
              <Nefuda className="tabular shrink-0 self-center text-[17px] font-bold leading-tight">{i.price == null ? PRICE_ON_REQUEST : money.format(i.price)}</Nefuda>
            ) : (
              <p className="tabular shrink-0 font-semibold">{money.format(i.price)}</p>
            )}
            <button aria-label={`Убрать «${i.title}» из корзины`} onClick={() => onRemove(i.id)} className="grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-ink/5">
              <IconX className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      {checkout && available.length > 0 && ways.length > 0 && (
        <fieldset className="px-4 pb-4 pt-1 md:px-5">
          <legend className="mb-2 text-sm font-medium text-ink-2">Способ получения</legend>
          {ways.length === 1 ? (
            // One way only: a fact, not a choice.
            <OptionCard fixed seal={DELIVERY_WAY[ways[0]].seal} title={DELIVERY_WAY[ways[0]].only} hint={DELIVERY_WAY[ways[0]].hint} />
          ) : (
            <div role="radiogroup" aria-label={`Способ получения у @${g.seller.username}`} className="grid grid-cols-2 gap-2">
              {ways.map((d) => (
                <OptionCard key={d} name={`delivery-${g.seller.id}`} checked={method === d} onChange={() => onMethod(d)} seal={DELIVERY_WAY[d].seal} title={DELIVERY_WAY[d].title} hint={d === "IN_PERSON" ? "Обсудите в чате" : "Оплачивается отдельно"} />
              ))}
            </div>
          )}
          {fail && (
            <p role="alert" className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {fail}
            </p>
          )}
        </fieldset>
      )}
      {available.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted md:px-5">Эти вещи сейчас недоступны для покупки.</p>
      ) : (
        !ways.length && <p className="mx-4 mb-4 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn md:mx-5">У этих вещей нет общего способа получения — купите их по отдельности.</p>
      )}
    </section>
  );
}
