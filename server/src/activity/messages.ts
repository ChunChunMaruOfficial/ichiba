import type { AuditAction, SellerActivity } from '../generated/prisma/client.js';

export const labels: Record<AuditAction, string> = {
  PRODUCT_CREATED: '🟢 добавил товар',
  PRODUCT_UPDATED: '✏️ изменил товар',
  PRODUCT_DELETED: '🗑 удалил товар',
  PRICE_CHANGED: '💰 изменил цену',
  STOCK_CHANGED: '📦 изменил наличие',
  PRODUCT_PUBLISHED: '🟢 опубликовал товар',
  PRODUCT_UNPUBLISHED: '🙈 снял с продажи',
  PRODUCT_SOLD: '✅ отметил проданным',
  PRODUCT_SCHEDULED: '🗓 изменил расписание',
  PRODUCT_BUMPED: '⬆️ поднял товар',
  IMAGE_ADDED: '📷 добавил фото',
  IMAGE_REMOVED: '📷 удалил фото',
  PROFILE_UPDATED: '👤 изменил профиль',
  BOT_CONNECTED: '🔗 подключил бота',
  BOT_DISCONNECTED: '🔌 отключил бота',
  BOT_COMMAND: '🤖 отправил команду',
  BOT_CALLBACK: '🤖 нажал кнопку',
  BOT_MESSAGE_RECEIVED: '💬 написал боту',
  ORDER_STATUS_CHANGED: '📦 изменил статус заказа',
  BUYER_MESSAGE_REPLIED: '💬 ответил покупателю',
  LOGIN: '🔑 вошёл',
  LOGOUT: '🔑 вышел',
  OFFER_ACCEPTED: '🤝 принял предложение',
  OFFER_DECLINED: '✖️ отклонил предложение',
  OFFER_COUNTERED: '↔️ предложил встречную цену',
  LIKERS_OFFER: '🏷 предложил скидку',
  AUCTION_CANCELLED: '🔨 отменил аукцион',
  BRAND_APPLIED: '🏮 подал заявку бренда',
  LOOK_CREATED: '👗 создал образ',
  SELLER_ACTION: '• выполнил действие',
};
export type NoticeRow = Pick<
  SellerActivity,
  'kind' | 'sellerDisplayName' | 'userId' | 'entityTitle' | 'entityId' | 'at' | 'changes' | 'source' | 'metadata'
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
const val = (v: unknown): string =>
  clean(v == null ? '—' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v), 65);
export const adminChat = (chat: string, from: string, type: string, configured = process.env.ADMIN_TELEGRAM_CHAT_ID) =>
  !!configured && /^[1-9]\d*$/.test(configured) && type === 'private' && chat === configured && from === chat;
const systemLabels: Partial<Record<AuditAction, string>> = {
  PRODUCT_CREATED: 'товар добавлен',
  PRODUCT_DELETED: 'товар удалён',
  PRODUCT_UPDATED: 'товар изменён',
  PRODUCT_PUBLISHED: 'товар опубликован',
  PRODUCT_UNPUBLISHED: 'товар снят с продажи',
  PRICE_CHANGED: 'цена изменена',
  STOCK_CHANGED: 'наличие изменено',
  ORDER_STATUS_CHANGED: 'статус заказа изменён',
  IMAGE_ADDED: 'фото добавлено',
  IMAGE_REMOVED: 'фото удалено',
  PRODUCT_SOLD: 'товар продан',
  PRODUCT_SCHEDULED: 'расписание изменено',
};
const plural = new Intl.PluralRules('ru');
function products(n: number) {
  const form = plural.select(n);
  return n + ' ' + (form === 'one' ? 'товара' : 'товаров');
}
export function formatEvent(r: NoticeRow) {
  const [icon, ...words] = labels[r.kind].split(' ');
  const seller = clean(r.sellerDisplayName ?? r.userId, 60);
  const d = r.changes as Record<string, { old: unknown; new: unknown }>;
  const title = r.entityTitle ? ' «' + clean(r.entityTitle) + '»' : '';
  const command = (r.metadata as Record<string, unknown>)?.command;
  let suffix = '';
  if (r.kind === 'PRODUCT_CREATED' && d.price?.new != null) suffix = ' — ' + val(d.price.new) + ' BYN';
  else if (r.kind !== 'PRODUCT_CREATED' && r.kind !== 'PRODUCT_DELETED') {
    suffix = Object.entries(d)
      .sort(([a], [b]) => Number(b === 'price') - Number(a === 'price'))
      .slice(0, 3)
      .map(([key, v]) => (key === 'price' ? '' : key + ' ') + val(v.old) + ' → ' + val(v.new) + (key === 'price' ? ' BYN' : ''))
      .join(', ');
    suffix = suffix ? ': ' + suffix : '';
  }
  // Plain Telegram text: HTML and Markdown metacharacters are literal.
  const action =
    r.source === 'system'
      ? 'Аккаунт ' + seller + ' · ' + (systemLabels[r.kind] ?? words.join(' '))
      : 'Пользователь ' + seller + ' ' + words.join(' ');
  return (
    icon +
    ' ' +
    action +
    title +
    suffix +
    (typeof command === 'string'
      ? ' ' + clean(command, 28)
      : r.kind === 'SELLER_ACTION'
        ? ' ' + clean(String((r.metadata as Record<string, unknown>).operation ?? ''), 90)
        : '') +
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
  const heading =
    first.kind === 'PRICE_CHANGED' && items.size
      ? '💰 ' + (first.source === 'system' ? 'Магазин ' : 'Продавец ') + name + ' · цены изменены у ' + products(items.size)
      : labels[first.kind] + ' · ' + name + ' · действий: ' + rows.length;
  return [heading, ...list, time.format(first.at) + ' · ' + channels[first.source]].join('\n');
}
export const minskDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Minsk' }).format(d);
