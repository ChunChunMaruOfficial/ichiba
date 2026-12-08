import type { AuditAction, SellerActivity } from '../generated/prisma/client.js';

/**
 * Одно человеческое название действия для журнала и Telegram-уведомлений.
 * Формулировки — из позиции продукта («вещь», «сделка», «предложение цены»).
 * Все виды, у которых нет внятного русского описания, не логируются вовсе:
 * в журнале не бывает безликих «выполнил действие <код>».
 */
export const labels: Record<AuditAction, string> = {
  PRODUCT_CREATED: '🆕 завёл вещь',
  PRODUCT_UPDATED: '✏️ изменил вещь',
  PRODUCT_DELETED: '🗑 удалил вещь',
  PRICE_CHANGED: '💰 изменил цену',
  STOCK_CHANGED: '📦 изменил наличие',
  PRODUCT_PUBLISHED: '🟢 выставил на продажу',
  PRODUCT_UNPUBLISHED: '🙈 снял с продажи',
  PRODUCT_SOLD: '✅ продал вещь',
  PRODUCT_RESERVED: '🔒 вещь зарезервирована',
  PRODUCT_SCHEDULED: '🗓 запланировал публикацию',
  PRODUCT_BUMPED: '⬆️ поднял в ленте',
  IMAGE_ADDED: '📷 добавил фото',
  IMAGE_REMOVED: '📷 убрал фото',
  PROFILE_UPDATED: '👤 изменил профиль',
  BOT_CONNECTED: '🔗 подключил Телеграм',
  BOT_DISCONNECTED: '🔌 отключил Телеграм',
  BOT_COMMAND: '🤖 команда боту',
  BOT_CALLBACK: '🤖 нажал кнопку бота',
  BOT_MESSAGE_RECEIVED: '💬 написал боту',
  LOGIN: '🔑 вошёл',
  LOGOUT: '🔑 вышел',
  OFFER_ACCEPTED: '🤝 принял предложение цены',
  OFFER_DECLINED: '✖️ отклонил предложение цены',
  OFFER_COUNTERED: '↔️ предложил встречную цену',
  LIKERS_OFFER: '🏷 дал скидку тем, кто сохранил вещь',
  AUCTION_CANCELLED: '🔨 отменил аукцион',
  BRAND_APPLIED: '🏮 подал заявку на «Бренд»',
  BID_PLACED: '🔨 сделал ставку',
  AUTOBID_SET: '⚙️ включил автоставку',
  AUTOBID_REMOVED: '⚙️ снял автоставку',
  FAVORITED: '❤️ сохранил вещь',
  UNFAVORITED: '💔 убрал вещь из избранного',
  CART_ADDED: '🛒 положил вещь в корзину',
  CART_REMOVED: '🛒 убрал вещь из корзины',
  FOLLOWED: '➕ подписался',
  UNFOLLOWED: '➖ отписался',
  COLLECTION_CHANGED: '🗂 обновил подборку',
  REVIEW_CREATED: '⭐️ оставил отзыв',
  REVIEW_UPDATED: '✏️ изменил отзыв',
  REVIEW_REPLIED: '💬 ответил на отзыв',
  MESSAGE_EDITED: '💬 изменил сообщение в чате',
  MESSAGE_DELETED: '💬 удалил сообщение в чате',
  MESSAGE_PINNED: '📌 закрепил сообщение',
  REACTION_ADDED: '🙂 отреагировал на сообщение',
  REPORT_FILED: '🚩 отправил жалобу',
  COMPLAINT_CREATED: '📮 обратился в поддержку',
  JOURNAL_SUBMITTED: '📰 отправил статью в журнал',
  JOURNAL_ARTICLE_EDITED: '📰 изменил свою статью',
  ASSISTANT_ASKED: '🧠 спросил ассистента',
  LOOK_CREATED: '👗 собрал образ',
  LOOK_UPDATED: '✏️ изменил образ',
  LOOK_DELETED: '🗑 удалил образ',
  IMPORT_TOGGLED: '🔄 переключил импорт',
  USER_REGISTERED: '👋 зарегистрировался',
  BRAND_REGISTERED: '🏮 получил статус бренда',
  OFFER_MADE: '💸 предложил цену',
  SUGGESTION_SENT: '💡 предложил улучшение',
  ORDER_STATUS_CHANGED: '📦 движение по сделке',
  BUYER_MESSAGE_REPLIED: '💬 ответил покупателю',
  // Держится только для старых строк: новые записи так не помечаются.
  SELLER_ACTION: '• действие',
};
export type NoticeRow = Pick<
  SellerActivity,
  'kind' | 'action' | 'sellerDisplayName' | 'userId' | 'entityTitle' | 'entityId' | 'at' | 'changes' | 'source' | 'metadata'
>;
const channels = { web: 'сайт', bot: 'бот', api: 'API', system: 'система' };
const time = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Minsk',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const clean = (s: string, max = 100) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);

/** Слово «Администратор» в боте доступно только личному чату владельца. */
export const adminChat = (chat: string, from: string, type: string, configured = process.env.ADMIN_TELEGRAM_CHAT_ID) =>
  !!configured && /^[1-9]\d*$/.test(configured) && type === 'private' && chat === configured && from === chat;
const val = (v: unknown): string =>
  clean(v == null ? '—' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v), 65);

/** Кто действует: для вещей и сделки это продавец/магазин, для покупательских — просто имя. */
const sellerVoiced: Partial<Record<AuditAction, true>> = {
  PRODUCT_CREATED: true, PRODUCT_UPDATED: true, PRODUCT_DELETED: true, PRICE_CHANGED: true, STOCK_CHANGED: true,
  PRODUCT_PUBLISHED: true, PRODUCT_UNPUBLISHED: true, PRODUCT_SOLD: true, PRODUCT_RESERVED: true, PRODUCT_SCHEDULED: true,
  PRODUCT_BUMPED: true, IMAGE_ADDED: true, IMAGE_REMOVED: true, PROFILE_UPDATED: true, BOT_CONNECTED: true,
  BOT_DISCONNECTED: true, LOGIN: true, LOGOUT: true, LIKERS_OFFER: true, AUCTION_CANCELLED: true,
  OFFER_ACCEPTED: true, OFFER_DECLINED: true, OFFER_COUNTERED: true, LOOK_CREATED: true, LOOK_UPDATED: true,
  LOOK_DELETED: true, IMPORT_TOGGLED: true, ORDER_STATUS_CHANGED: true,
};

/** Суффикс, который не надо строить из таблицы изменений (detail живёт своей жизнью). */
const noDiffSuffix: Partial<Record<AuditAction, true>> = {
  FAVORITED: true, UNFAVORITED: true, CART_ADDED: true, CART_REMOVED: true, FOLLOWED: true, UNFOLLOWED: true,
  COLLECTION_CHANGED: true, LOOK_UPDATED: true, LOOK_DELETED: true, AUTOBID_SET: true, AUTOBID_REMOVED: true,
  MESSAGE_EDITED: true, MESSAGE_DELETED: true, MESSAGE_PINNED: true, REACTION_ADDED: true, REPORT_FILED: true,
  COMPLAINT_CREATED: true, JOURNAL_SUBMITTED: true, JOURNAL_ARTICLE_EDITED: true, ASSISTANT_ASKED: true,
  SUGGESTION_SENT: true,
};

/**
 * Старые строки журнала (до того, как каждая таблица получила своё событие) помечены видом SELLER_ACTION
 * и несут в metadata.operation имя операции вида `table.update` или `Controller.handler`. Разворачиваем их
 * в внятную подпись: без словаря остаётся просто «действие с источником магазина».
 */
const OPERATION_NOUNS: [RegExp, string][] = [
  [/^shopsource|^shop_?source/i, 'источник магазина'],
  [/^tgsource|^tg_?source/i, 'телеграм-канал'],
  [/^shopproduct/i, 'товар магазина'],
  [/^favorite/i, 'избранное'],
  [/^cart/i, 'корзина'],
  [/^follow/i, 'подписки'],
  [/^collection.?item/i, 'вещь в подборке'],
  [/^collection/i, 'подборка'],
  [/^review/i, 'отзыв'],
  [/^message.?pin/i, 'закреплённое сообщение'],
  [/^message.?reaction/i, 'реакция'],
  [/^message/i, 'сообщение'],
  [/^report/i, 'жалоба'],
  [/^complaint/i, 'обращение'],
  [/^journal/i, 'статья журнала'],
  [/^assistantmessage|^assistant/i, 'диалог с ассистентом'],
  [/^look.?item/i, 'вещь в образе'],
  [/^look/i, 'образ'],
  [/^bid/i, 'ставка'],
  [/^autobid/i, 'автоставка'],
  [/^notification/i, 'уведомление'],
  [/^devicekey/i, 'устройство входа'],
];
const OPERATION_VERBS: [RegExp, string][] = [
  [/update/i, 'изменение'],
  [/create|insert/i, 'создание'],
  [/delete|remove|destroy/i, 'удаление'],
  [/toggle|switch/i, 'переключение'],
  [/place|put|add/i, 'добавление'],
];

export function describeOperation(operation: string): string {
  const verb = OPERATION_VERBS.find(([re]) => re.test(operation))?.[1] ?? 'действие';
  const noun = OPERATION_NOUNS.find(([re]) => re.test(operation))?.[1];
  return noun ? `${verb} · ${noun}` : verb;
}

const systemLabels: Partial<Record<AuditAction, string>> = {
  PRODUCT_CREATED: 'вещь добавлена',
  PRODUCT_DELETED: 'вещь удалена',
  PRODUCT_UPDATED: 'вещь изменена',
  PRODUCT_PUBLISHED: 'вещь выставлена на продажу',
  PRODUCT_UNPUBLISHED: 'вещь снята с продажи',
  PRODUCT_RESERVED: 'вещь зарезервирована под сделку',
  PRICE_CHANGED: 'цена изменена',
  STOCK_CHANGED: 'наличие изменено',
  ORDER_STATUS_CHANGED: 'движение по сделке',
  IMAGE_ADDED: 'фото добавлено',
  IMAGE_REMOVED: 'фото убрано',
  PRODUCT_SOLD: 'вещь продана',
  PRODUCT_SCHEDULED: 'публикация запланирована',
  PRODUCT_BUMPED: 'вещь поднята в ленте',
  IMPORT_TOGGLED: 'импорт переключён',
};
const plural = new Intl.PluralRules('ru');
function products(n: number) {
  const form = plural.select(n);
  return n + ' ' + (form === 'one' ? 'вещи' : 'вещей');
}

/** Склонённых падежей не строим: «подписался на: Nick» проще и не ломается. */
const ontoTargets: Partial<Record<AuditAction, true>> = { FOLLOWED: true, UNFOLLOWED: true };

/** Шаг сделки из legacy-кода `deal_<status>` живой русской фразой. */
const dealWords: Record<string, string> = {
  pending_seller: 'ждал ответа продавца',
  accepted: 'принял сделку',
  declined: 'отклонил сделку',
  counter_offered: 'предложил встречную цену по сделке',
  waiting_payment: 'ожидает выбора способа получения',
  waiting_handover: 'ждёт передачи',
  handed_over: 'передал вещь',
  in_transit: 'отправил вещь',
  received: 'подтвердил получение',
  completed: 'завершил сделку',
  cancelled: 'отменил сделку',
  disputed: 'открыл спор по сделке',
};

/** На кого жаловались (Report.targetType). */
const reportTargets: Record<string, string> = {
  LISTING: 'на вещь',
  USER: 'на продавца',
  REVIEW: 'на отзыв',
  APPEAL: 'обжалование блокировки',
};

export function formatEvent(r: NoticeRow) {
  // Шаг сделки описываем живее, чем «движение по сделке».
  const dealWord = r.kind === 'ORDER_STATUS_CHANGED' && r.action?.startsWith('deal_') ? dealWords[r.action.slice(5)] : undefined;
  const [icon, ...rest] = (dealWord ? labels[r.kind].split(' ')[0] + ' ' + dealWord : labels[r.kind]).split(' ');
  const words = rest; // остальное — уже фраза
  const seller = clean(r.sellerDisplayName ?? r.userId, 60);
  const d = (r.changes ?? {}) as Record<string, { old: unknown; new: unknown }>;
  const meta = (r.metadata ?? {}) as Record<string, unknown>;
  const title = r.entityTitle ? ' «' + clean(r.entityTitle) + '»' : '';
  const command = typeof meta.command === 'string' ? meta.command : undefined;
  let suffix = '';
  if (r.kind === 'BID_PLACED') {
    const amount = (d.amount as { new?: unknown } | undefined)?.new;
    suffix = amount != null ? ' — ' + val(amount) + ' BYN' : '';
  } else if (r.kind === 'AUTOBID_SET') {
    suffix = ' — до ' + val(meta.limit) + ' BYN';
  } else if (r.kind === 'REVIEW_CREATED') {
    suffix = meta.stars != null ? ' — ' + meta.stars + '★' : '';
  } else if (r.kind === 'REACTION_ADDED') {
    suffix = typeof meta.emoji === 'string' ? ' — ' + meta.emoji : '';
  } else if (ontoTargets[r.kind] && r.entityTitle) {
    suffix = ': ' + clean(r.entityTitle, 40);
  } else if (r.kind === 'IMPORT_TOGGLED') {
    const on = (d.enabled as { new?: unknown } | undefined)?.new;
    suffix = typeof on === 'boolean' ? (on ? ' — включён' : ' — на паузе') : '';
  } else if (r.kind === 'REPORT_FILED') {
    const target = typeof meta.target === 'string' ? reportTargets[meta.target] : undefined;
    if (target && target !== 'на вещь') suffix = ' ' + target;
  } else if (r.kind === 'OFFER_MADE') {
    const amount = (d.amount as { new?: unknown } | undefined)?.new;
    const round = (d.round as { new?: unknown } | undefined)?.new;
    suffix = (amount != null ? ' — ' + val(amount) + ' BYN' : '') + (round != null && Number(round) > 1 ? ' (раунд ' + String(round) + ')' : '');
  } else if (r.kind === 'PRODUCT_CREATED' && d.price?.new != null) {
    suffix = ' — ' + val(d.price.new) + ' BYN';
  } else if (r.kind !== 'PRODUCT_CREATED' && r.kind !== 'PRODUCT_DELETED' && !noDiffSuffix[r.kind]) {
    suffix = Object.entries(d)
      .filter(([key]) => key !== 'amount')
      .sort(([a], [b]) => Number(b === 'price') - Number(a === 'price'))
      .slice(0, 3)
      .map(([key, v]) => (key === 'price' ? '' : key + ' ') + val(v.old) + ' → ' + val(v.new) + (key === 'price' ? ' BYN' : ''))
      .join(', ');
    suffix = suffix ? ': ' + suffix : '';
  }
  // Живой вопрос человеку ассистенту — самое информативное, что можно показать админу.
  if (r.kind === 'ASSISTANT_ASKED' && typeof meta.question === 'string') suffix = ': «' + clean(meta.question, 60) + '»';
  if (r.kind === 'SUGGESTION_SENT' && typeof meta.text === 'string') suffix = ': «' + clean(meta.text, 60) + '»';
  const titlePart = ontoTargets[r.kind] ? '' : title; // у подписок цель уже названа в суффиксе
  const subject = sellerVoiced[r.kind] ? (r.source === 'system' ? 'Аккаунт ' : 'Пользователь ') + seller : seller;
  const rawOperation = r.kind === 'SELLER_ACTION' && typeof meta.operation === 'string' ? meta.operation : undefined;
  // Уже русская формулировка из триггера (например «Регистрация пользователя») — как есть, англ. код — через словарь.
  const kindWords = rawOperation !== undefined ? (/[а-яё]/i.test(rawOperation) ? rawOperation.toLowerCase() : describeOperation(rawOperation)) : words.join(' ');
  return (
    icon +
    ' ' +
    subject +
    ' ' +
    kindWords +
    titlePart +
    suffix +
    (command ? ' ' + clean(command, 28) : '') +
    ' · ' +
    time.format(r.at) +
    ' · ' +
    channels[r.source]
  );
}
export function aggregate(rows: NoticeRow[]) {
  if (!rows.length) return '';
  const first = rows[0];
  if (rows.length === 1) return formatEvent(first);
  const items = new Map<string, string>();
  for (const r of rows) if (r.entityId && r.entityTitle) items.set(r.entityId, clean(r.entityTitle));
  const list = Array.from(items.values()).slice(0, 5);
  const name = clean(first.sellerDisplayName ?? first.userId, 60);
  const subject = sellerVoiced[first.kind] ? (first.source === 'system' ? 'Аккаунт ' : 'Пользователь ') + name : name;
  const heading =
    first.kind === 'PRICE_CHANGED' && items.size
      ? '💰 ' + subject + ' · цены изменены у ' + products(items.size)
      : labels[first.kind] + ' · ' + subject + ' · действий: ' + rows.length;
  return [heading, ...list, time.format(first.at) + ' · ' + channels[first.source]].join('\n');
}
export const minskDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Minsk' }).format(d);
