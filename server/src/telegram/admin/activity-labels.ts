import { a, clip, h, time } from './ui.js';

/** Codes of server-side triggers and recordActivity calls, in words, as client/src/app/admin/log names them.
 * Deal steps are `deal_<status>`. Anything that can't be described in plain Russian isn't logged at all. */
export const ACTIONS: Record<string, string> = {
  listing_created: 'Завёл вещь',
  listing_edited: 'Изменил вещь',
  listing_published: 'Выставил на продажу',
  listing_scheduled: 'Запланировал публикацию',
  listing_hidden: 'Снял с продажи',
  listing_bumped: 'Поднял в ленте',
  listing_sold: 'Продал вещь',
  listing_reserved: 'Вещь зарезервирована',
  listing_deleted: 'Удалил вещь',
  price_changed: 'Изменил цену',
  stock_changed: 'Изменил наличие',
  image_added: 'Добавил фото',
  image_removed: 'Убрал фото',
  profile_edited: 'Изменил профиль',
  login: 'Вошёл', logout: 'Вышел',
  bot_connected: 'Подключил Телеграм', bot_disconnected: 'Отключил Телеграм',
  bot_message_received: 'Написал боту', bot_command: 'Команда бота', bot_callback: 'Нажал кнопку бота',
  bid_placed: 'Сделал ставку', autobid_set: 'Включил автоставку', autobid_removed: 'Снял автоставку',
  favorited: 'Сохранил вещь', unfavorited: 'Убрал из избранного',
  cart_added: 'Положил в корзину', cart_removed: 'Убрал из корзины',
  followed: 'Подписался', unfollowed: 'Отписался',
  collection_changed: 'Обновил подборку',
  review_created: 'Оставил отзыв', review_updated: 'Изменил отзыв', review_reply: 'Ответил на отзыв',
  message_edited: 'Изменил сообщение', message_deleted: 'Удалил сообщение', message_pinned: 'Закрепил сообщение',
  reaction_added: 'Отреагировал на сообщение',
  report_filed: 'Отправил жалобу', complaint_created: 'Обратился в поддержку',
  journal_submitted: 'Отправил статью в журнал', journal_article_edited: 'Изменил статью',
  assistant_asked: 'Спросил ассистента',
  look_created: 'Собрал образ', look_updated: 'Изменил образ', look_deleted: 'Удалил образ',
  import_toggled: 'Переключил импорт',
  offer_countered: 'Встречная цена', offer_accepted: 'Принял предложение', offer_declined: 'Отклонил предложение',
  likers_offer: 'Скидка лайкнувшим', auction_cancelled: 'Отменил аукцион', brand_applied: 'Заявка на бренд',
  // Старые строки журнала до введения своих видов; расшифровываются сервером в detail.
  seller_action: 'Действие',
  buyer_message_replied: 'Ответил покупателю',
  offer_made: 'Предложил цену', suggestion_sent: 'Предложил улучшение',
  user_registered: 'Регистрация пользователя', brand_registered: 'Регистрация бренда',
};
const DEALS: Record<string, string> = {
  pending_seller: 'новый запрос',
  accepted: 'принял',
  declined: 'отклонил',
  counter_offered: 'встречная цена',
  waiting_payment: 'ждёт оплаты',
  waiting_handover: 'ждёт передачи',
  handed_over: 'передал',
  in_transit: 'отправил',
  received: 'получил',
  completed: 'завершена',
  cancelled: 'отменил',
  disputed: 'спор',
};
export const dealLabel = (status: string) => DEALS[status] ?? status;
export const actionLabel = (code: string) => (code.startsWith('deal_') ? `Сделка: ${dealLabel(code.slice(5))}` : (ACTIONS[code] ?? code));

const EMOJI: Record<string, string> = {
  listing_created: '🆕',
  listing_edited: '✏️',
  price_changed: '🏷',
  listing_published: '🟢',
  listing_scheduled: '🗓',
  listing_hidden: '⏸',
  listing_bumped: '⬆️',
  listing_sold: '💰',
  listing_reserved: '🔒',
  listing_deleted: '🗑',
  stock_changed: '📦',
  image_added: '📷', image_removed: '📷',
  bid_placed: '🔨', autobid_set: '⚙️', autobid_removed: '⚙️',
  favorited: '❤️', unfavorited: '💔',
  cart_added: '🛒', cart_removed: '🛒',
  followed: '➕', unfollowed: '➖', collection_changed: '🗂',
  review_created: '⭐️', review_updated: '✏️', review_reply: '💬',
  message_edited: '💬', message_deleted: '💬', message_pinned: '📌', reaction_added: '🙂',
  report_filed: '🚩', complaint_created: '📮',
  journal_submitted: '📰', journal_article_edited: '📰',
  assistant_asked: '🧠',
  look_created: '👗', look_updated: '✏️', look_deleted: '🗑',
  import_toggled: '🔄',
  offer_countered: '↔️', offer_accepted: '🤝', offer_declined: '✖️',
  likers_offer: '🏷', auction_cancelled: '🔨', brand_applied: '🏮', profile_edited: '👤',
};
export const actionEmoji = (code: string) => (code.startsWith('deal_') ? (code === 'deal_disputed' ? '⚠️' : code === 'deal_completed' ? '🎉' : '🤝') : (EMOJI[code] ?? '•'));

/** Groups an admin turns on and off for journal notifications. */
export const LOG_GROUPS = {
  listings: { label: '📦 Вещи: создание, правки, публикация, снятие', match: (c: string) => /^listing_(created|edited|published|scheduled|hidden|bumped|deleted|reserved)$/.test(c) || c === 'look_created' || c === 'look_updated' || c === 'look_deleted' || c === 'import_toggled' },
  prices: { label: '🏷 Цены и скидки', match: (c: string) => c === 'price_changed' || c === 'likers_offer' },
  sales: { label: '💰 Продажи и сделки', match: (c: string) => c === 'listing_sold' || c.startsWith('deal_') },
  offers: { label: '💬 Предложения и аукционы', match: (c: string) => c.startsWith('offer_') || c.startsWith('auction_') || c.startsWith('bid_') || c.startsWith('autobid_') },
  audience: { label: '👀 Интерес покупателей: избранное, корзина, подписки, отзывы', match: (c: string) => /^(favorited|unfavorited|cart_added|cart_removed|followed|unfollowed|collection_changed|review_created|review_updated|review_reply|message_edited|message_deleted|message_pinned|reaction_added|assistant_asked)$/.test(c) },
  account: { label: '👤 Профили, жалобы и заявки', match: (c: string) => c === 'profile_edited' || c === 'brand_applied' || c === 'report_filed' || c === 'complaint_created' || c === 'journal_submitted' || c === 'journal_article_edited' || c === 'user_registered' || c === 'brand_registered' || c === 'suggestion_sent' },
} as const;
export type LogGroup = keyof typeof LOG_GROUPS;
export const groupOf = (code: string): LogGroup => (Object.entries(LOG_GROUPS).find(([, g]) => g.match(code))?.[0] as LogGroup | undefined) ?? 'audience';

/**
 * Действия внутри каждой группы — для точечной настройки уведомлений (notify.actions):
 * код, человекочитаемая метка и эмодзи строки журнала. Восстанавливается из группы логически,
 * по тем же шаблонам, что в match().
 */
export const GROUP_ACTIONS: Record<LogGroup, Array<{ code: string; label: string }>> = {
  listings: [
    { code: 'listing_created', label: 'Создание вещи' },
    { code: 'listing_edited', label: 'Правки вещи' },
    { code: 'listing_published', label: 'Публикация' },
    { code: 'listing_scheduled', label: 'Отложенная публикация' },
    { code: 'listing_hidden', label: 'Снятие с продажи' },
    { code: 'listing_bumped', label: 'Подъём в ленте' },
    { code: 'listing_deleted', label: 'Удаление' },
    { code: 'listing_reserved', label: 'Резерв' },
    { code: 'look_created', label: 'Новый образ' },
    { code: 'look_updated', label: 'Правка образа' },
    { code: 'look_deleted', label: 'Удаление образа' },
    { code: 'import_toggled', label: 'Импорт вкл/выкл' },
  ],
  prices: [
    { code: 'price_changed', label: 'Смена цены' },
    { code: 'likers_offer', label: 'Скидка добавившим в ♥' },
  ],
  sales: [
    { code: 'listing_sold', label: 'Вещь продана' },
    ...['CREATED', 'PENDING_SELLER', 'ACCEPTED', 'DECLINED', 'COUNTER_OFFERED', 'WAITING_PAYMENT', 'WAITING_HANDOVER', 'HANDED_OVER', 'IN_TRANSIT', 'RECEIVED', 'COMPLETED', 'CANCELLED', 'DISPUTED'].map((s) => ({
      code: `deal_${s.toLowerCase()}`,
      label: `Сделка: ${s.charAt(0) + s.slice(1).toLowerCase().replace('_', ' ')}`,
    })),
  ],
  offers: [
    { code: 'offer_countered', label: 'Встречная цена' },
    { code: 'offer_accepted', label: 'Предложение принято' },
    { code: 'offer_declined', label: 'Предложение отклонено' },
    { code: 'bid_placed', label: 'Ставка в аукционе' },
    { code: 'autobid_set', label: 'Автоставка включена' },
    { code: 'autobid_removed', label: 'Автоставка снята' },
    { code: 'auction_cancelled', label: 'Аукцион отменён' },
  ],
  audience: [
    { code: 'favorited', label: 'Добавили в избранное' },
    { code: 'unfavorited', label: 'Убрали из избранного' },
    { code: 'cart_added', label: 'Добавили в корзину' },
    { code: 'cart_removed', label: 'Убрали из корзины' },
    { code: 'followed', label: 'Новый подписчик' },
    { code: 'unfollowed', label: 'Отписка' },
    { code: 'collection_changed', label: 'Смена подборки' },
    { code: 'review_created', label: 'Новый отзыв' },
    { code: 'review_updated', label: 'Отзыв изменён' },
    { code: 'review_reply', label: 'Ответ на отзыв' },
    { code: 'message_edited', label: 'Сообщение изменено' },
    { code: 'message_deleted', label: 'Сообщение удалено' },
    { code: 'message_pinned', label: 'Сообщение закреплено' },
    { code: 'reaction_added', label: 'Реакция' },
    { code: 'assistant_asked', label: 'Вопрос ассистенту' },
  ],
  account: [
    { code: 'profile_edited', label: 'Правка профиля' },
    { code: 'brand_applied', label: 'Заявка бренда' },
    { code: 'report_filed', label: 'Жалоба на вещь/юзера' },
    { code: 'complaint_created', label: 'Обращение' },
    { code: 'journal_submitted', label: 'Статья подана' },
    { code: 'journal_article_edited', label: 'Статья правится' },
    { code: 'user_registered', label: 'Регистрация' },
    { code: 'brand_registered', label: 'Регистрация бренда' },
    { code: 'suggestion_sent', label: 'Предложение improvement' },
  ],
};

/** Действия группы (для экрана точечной настройки уведомлений). */
export const groupActions = (g: LogGroup) => GROUP_ACTIONS[g] ?? [];

export interface LogRow {
  at: string | Date;
  action: string;
  detail: string | null;
  market: 'brands' | 'resale' | null;
  seller: { username: string; displayName?: string; brand: string | true | null } | null;
  listing: { id: string; title: string; status?: string } | null;
}

/** One line of the journal: time, who, what, which item. HTML. */
export function logLine(r: LogRow, withTime = true) {
  const who = r.seller ? `${h(r.seller.displayName ?? '@'+r.seller.username)}${r.seller.brand ? ' 🏮' : ''}` : '—';
  const item = r.listing ? ` ${a(`«${clip(r.listing.title, 40)}»`, `/item/${r.listing.id}`)}` : '';
  const detail = r.detail ? ` · <i>${h(clip(r.detail, 60))}</i>` : '';
  const market = r.market === 'resale' ? ' · втор.' : '';
  return `${withTime ? `<code>${time(r.at)}</code> ` : ''}${actionEmoji(r.action)} ${who} — ${h(actionLabel(r.action))}${item}${detail}${market}`;
}
