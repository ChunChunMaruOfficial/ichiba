export interface NotificationRow {
  id: string;
  type: string;
  payload: {
    title?: string;
    price?: number;
    amount?: number;
    actorName?: string | null;
    buyer?: string;
    seller?: string;
    by?: string;
    reason?: string;
    bidder?: string;
    runnerUp?: boolean;
    requestId?: string;
    listingId?: string;
    offerId?: string;
    newPrice?: number;
    oldPrice?: number;
    trackingNumber?: string;
    deliveryTitle?: string;
    auto?: boolean;
    confirmed?: boolean;
    buyNow?: boolean;
    rating?: number;
    reviewId?: string;
    reminder?: boolean;
    /** deal_completed: sizes sold from a «Несколько размеров» listing. */
    sizes?: string[];
    /** brand_approved / brand_rejected */
    brand?: string;
    note?: string | null;
    /** journal_published: the article's address; journal_rejected: it was taken off the journal, not just returned. */
    slug?: string;
    unpublished?: boolean;
    /** dispute_resolved: complete | cancel. */
    outcome?: string;
    /** request_new: «Сшить по моим меркам» — the buyer's measurements are in the deal. */
    sewn?: boolean;
    /** telegram_linked: the Telegram username the account was linked to. */
    tgUsername?: string | null;
    /** request_reminder / offer_reminder: hours left to answer (24 or 6). */
    hours?: number;
  };
  readAt: string | null;
  createdAt: string;
  /** Small photo of the item the notification is about (list endpoint only). */
  cover?: string | null;
}

/** Human text for every notification type (frame 15). */
const NOTIFICATION_TEXT: Record<string, (p: NotificationRow["payload"]) => string> = {
  request_new: (p) => (p.sewn ? `${p.actorName || "@" + p.buyer} просит сшить «${p.title}» по своим меркам за ${p.price} BYN` : `${p.actorName || "@" + p.buyer} хочет купить «${p.title}» за ${p.price} BYN`),
  request_accepted: (p) => (p.confirmed ? `${p.actorName || "@" + p.buyer} выбрал способ получения «${p.title}» — договоритесь о передаче` : `${p.actorName || "@" + p.seller} подтвердил запрос на «${p.title}»`),
  request_declined: (p) => `Продавец отклонил запрос на «${p.title}»${p.reason ? `: ${p.reason.toLowerCase()}` : ""}`,
  request_cancelled: (p) => `Сделка по «${p.title}» отменена`,
  // The seller gets this one with a reason; the buyer's copy means the seller didn't answer in time.
  request_expired: (p) => (p.reason ? `Запрос на «${p.title}» отменён: ${p.reason.toLowerCase()}` : `Запрос на «${p.title}» отменён — не было ответа 48 часов`),
  request_reminder: (p) => `Запрос на «${p.title}» ждёт ответа — осталось ${p.hours ?? 24} ч`,
  dispute_opened: (p) => `${p.by === "buyer" ? "Покупатель" : "Продавец"} открыл спор по «${p.title}»${p.reason ? `: ${p.reason}` : ""} — сделка заморожена до решения администратора`,
  deal_handed_over: (p) => `Продавец отметил «${p.title}» как переданную — подтвердите получение`,
  deal_delivery: (p) => p.title + " · " + p.deliveryTitle,
  deal_in_transit: (p) => `«${p.title}» в пути${p.trackingNumber ? `, трек ${p.trackingNumber}` : ""}`,
  brand_approved: (p) => `Статус бренда «${p.brand}» подтверждён — печать «Бренд» уже на ваших вещах`,
  brand_rejected: (p) => `Заявка на статус бренда «${p.brand}» отклонена${p.note ? `: ${p.note}` : ""}`,
  journal_published: (p) => `Ваша статья «${p.title}» вышла в журнале ichiba`,
  telegram_linked: (p) => `К аккаунту подключён Telegram${p.tgUsername ? ` @${p.tgUsername}` : ""}. Не вы? Отключите его в настройках и смените пароль`,
  journal_rejected: (p) => `${p.unpublished ? "Статья снята с журнала" : "Статью вернули на доработку"}: «${p.title}»${p.note ? ` — ${p.note}` : ""}`,
  catalog_approved: () => "Магазин одобрен. Новые вещи и винтаж можно размещать в основном каталоге",
  catalog_rejected: (p) => `Заявка на размещение в основном каталоге отклонена${p.note ? `: ${p.note}` : ""}`,
  dispute_resolved: (p) => `Спор по «${p.title}» решён: ${p.outcome === "complete" ? "сделка завершена" : "сделка отменена"}${p.reason ? ` — ${p.reason}` : ""}`,
  deal_completed: (p) => `Сделка по «${p.title}» завершена${p.sizes?.length ? ` · продан размер ${p.sizes.join(", ")} — уберите его из наличия` : ""}`,
  price_drop: (p) => `Цена снижена: «${p.title}» — ${p.newPrice} BYN вместо ${p.oldPrice}`,
  item_reserved: (p) => `«${p.title}» из избранного зарезервирована`,
  item_sold: (p) => `«${p.title}» из избранного продана — посмотрите похожие`,
  item_available: (p) => `«${p.title}» снова в продаже`,
  offer_new: (p) => `${p.actorName || "@" + p.buyer} предлагает ${p.amount} BYN за «${p.title}»${p.price != null ? ` вместо ${p.price}` : ""}`,
  offer_countered: (p) => `@${p.by} предлагает ${p.amount} BYN за «${p.title}»`,
  offer_accepted: (p) => `Предложение ${p.amount} BYN за «${p.title}» принято`,
  offer_declined: (p) => (p.auto ? `Продавец не готов продать «${p.title}» за ${p.amount} BYN` : `Предложение ${p.amount} BYN за «${p.title}» отклонено`),
  offer_expired: (p) => `Предложение ${p.amount} BYN за «${p.title}» истекло`,
  offer_reminder: (p) => `Предложение ${p.amount} BYN за «${p.title}» ждёт ответа — осталось ${p.hours ?? 24} ч`,
  saved_search: p => "Новые вещи по поиску «" + p.title + "»",
  follow_new_item: (p) => `${p.actorName || "@" + p.seller} выставил «${p.title}»`,
  listing_blocked: (p) => `«${p.title}» снята модератором${p.reason ? `: ${p.reason}` : ""}`,
  listing_unblocked: (p) => `«${p.title}» снова опубликована`,
  auction_bid: (p) => `Новая ставка ${p.amount} BYN на «${p.title}»`,
  auction_outbid: (p) => (p.auto ? `Ваша автоставка на «${p.title}» исчерпана: теперь ${p.amount} BYN` : `Вашу ставку на «${p.title}» перебили: теперь ${p.amount} BYN`),
  auction_won: (p) => (p.buyNow ? `Вы выкупили «${p.title}» за ${p.amount} BYN — выберите способ получения` : `Вы выиграли аукцион «${p.title}» за ${p.amount} BYN — выберите способ получения`),
  auction_runner_up: (p) => `Победитель не вышел на связь — «${p.title}» ваша за ${p.amount} BYN. Выберите способ получения`,
  auction_sold: (p) => (p.buyNow ? `«${p.title}» выкупили по цене «Купить сейчас»: ${p.amount} BYN` : `Аукцион «${p.title}» завершён: ${p.amount} BYN`),
  auction_bought_out: (p) => `«${p.title}» выкупили по цене «Купить сейчас» (${p.amount} BYN) — аукцион завершён`,
  review_new: (p) => `${p.actorName || "@" + p.buyer} оставил отзыв: ${"★".repeat(p.rating ?? 0)}${p.title ? ` — «${p.title}»` : ""}`,
  review_reply: (p) => `${p.actorName || "@" + p.seller} ответил на ваш отзыв`,
  review_request: (p) => p.reminder ? "Как вам покупка? Оставьте отзыв о товаре" : "Покупка подтверждена — оставьте отзыв о товаре",
  listing_scheduled_published: (p) => `«${p.title}» опубликована по расписанию`,
  listing_schedule_failed: (p) => `Не получилось опубликовать «${p.title}» по расписанию${p.reason ? `: ${p.reason.toLowerCase()}` : ""} — откройте черновик`,
  offer_likers: (p) => `${p.actorName || "@" + p.seller} снизил цену для вас: «${p.title}» за ${p.amount} BYN вместо ${p.price} — 48 часов`,
  offer_auto_accepted: (p) => `Предложение ${p.actorName || "@" + p.buyer} ${p.amount} BYN за «${p.title}» принято автоматически — сделка открыта`,
  auction_no_sale: (p) => (p.reason === "reserve" ? `Аукцион «${p.title}» завершён: резервная цена не достигнута` : `Аукцион «${p.title}» завершён без продажи — вещь осталась в продаже`),
};

export const notificationText = (n: Pick<NotificationRow, "type" | "payload">) => NOTIFICATION_TEXT[n.type]?.(n.payload) ?? "Новое уведомление";

export const notificationHref = (n: Pick<NotificationRow, "type" | "payload">) => {
  const p = n.payload;
  if ((n.type === "auction_won" || n.type === "auction_runner_up") && p.listingId && p.requestId) return `/buy/${p.listingId}?request=${p.requestId}`;
  if ((n.type === "offer_accepted" || n.type === "offer_auto_accepted") && p.requestId) return `/deals/${p.requestId}`;
  if (n.type === "listing_schedule_failed" && p.listingId) return `/item/${p.listingId}/edit`;
  // A saved item was sold: what is like it, not the page of a thing that can't be bought.
  if (n.type === "item_sold" && p.listingId) return `/item/${p.listingId}/similar`;
  if (n.type === "review_request" && p.requestId) return `/deals/${p.requestId}#review`;
  if (n.type === "review_new" || n.type === "review_reply") return p.requestId ? `/deals/${p.requestId}#review` : "/wardrobe?tab=reviews";
  if (n.type.startsWith("offer_") && p.listingId) return n.type === "offer_new" ? "/sales" : `/item/${p.listingId}`;
  if (n.type === "journal_published" && p.slug) return `/journal/${p.slug}`;
  if (n.type === "journal_rejected") return "/journal/mine";
  if (n.type === "telegram_linked") return "/settings#telegram";
  if (n.type === "deal_delivery" && p.requestId) return "/shipping/" + p.requestId;
  if (p.requestId) return `/deals/${p.requestId}`;
  if (p.listingId) return `/item/${p.listingId}`;
  return "/notifications";
};
