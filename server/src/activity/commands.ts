import { Prisma, AuditAction } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { patchTgAdmin } from '../telegram/admin/access.js';
import { formatEvent, labels, minskDay } from './messages.js';

export const auditCommand = /^\/(activity|today|inactive|mute|unmute|digest|filter)(?:@\w+)?(?:\s+|$)/i;
export async function totals(db: PrismaService, day: string, muted: string[] = []) {
  const start = new Date(day + 'T00:00:00+03:00');
  const [r] = await db.$queryRaw<{ sellers: number; created: number; edited: number; removed: number }[]>`
    SELECT count(DISTINCT seller_id) FILTER(WHERE source <> 'system')::int AS sellers,
      count(DISTINCT entity_id) FILTER(WHERE action='PRODUCT_CREATED')::int AS created,
      count(DISTINCT entity_id) FILTER(WHERE action IN ('PRODUCT_UPDATED','PRICE_CHANGED','STOCK_CHANGED',
        'PRODUCT_PUBLISHED','PRODUCT_UNPUBLISHED','PRODUCT_SOLD','PRODUCT_SCHEDULED','PRODUCT_BUMPED','IMAGE_ADDED','IMAGE_REMOVED'))::int AS edited,
      count(DISTINCT entity_id) FILTER(WHERE action='PRODUCT_DELETED')::int AS removed
    FROM seller_activity_log WHERE created_at >= ${start.toISOString()}::timestamptz AND created_at < ${new Date(+start + 86400000).toISOString()}::timestamptz
      ${muted.length ? Prisma.sql`AND seller_id NOT IN (${Prisma.join(muted)})` : Prisma.empty}`;
  return (
    day +
    ' · Минск\nАктивных продавцов: ' +
    r.sellers +
    '\nТоваров добавлено: ' +
    r.created +
    ', изменено: ' +
    r.edited +
    ', удалено: ' +
    r.removed
  );
}
export async function command(db: PrismaService, chat: string, text: string, adminId?: string): Promise<string> {
  const match = auditCommand.exec(text);
  if (!match) return '';
  const cmd = match[1].toLowerCase(),
    arg = text.slice(match[0].length).trim();
  const prefs = await db.activitySettings.upsert({ where: { id: chat }, create: { id: chat }, update: {} });
  if (cmd === 'today') return totals(db, minskDay(new Date()));
  if (cmd === 'digest') {
    if (!['on', 'off'].includes(arg)) return '/digest on или /digest off';
    await db.activitySettings.update({ where: { id: chat }, data: { digest: arg === 'on' } });
    if (adminId) await patchTgAdmin(db, adminId, 'log', { mode: 'instant' }, true);
    return arg === 'on' ? 'Ежедневная сводка в 09:00 по Минску включена.' : 'Включены мгновенные уведомления.';
  }
  if (cmd === 'filter') {
    if (!arg)
      return (
        'Текущий фильтр: ' +
        (prefs.filter.join(', ') || 'все') +
        '\n/filter all — все события\n/filter PRICE_CHANGED,PRODUCT_CREATED — выбрать типы\n' +
        Object.entries(labels)
          .map(([k, v]) => k + ' ' + v)
          .join('\n')
      );
    const filter = arg === 'all' ? [] : [...new Set(arg.toUpperCase().split(/[,\s]+/))];
    if (filter.some((k) => !Object.hasOwn(AuditAction, k))) return 'Неизвестный тип. Список — /filter';
    await db.activitySettings.update({ where: { id: chat }, data: { filter: filter as AuditAction[] } });
    return 'Фильтр сохранён.';
  }
  if (cmd === 'inactive') {
    const days = arg ? Number(arg) : 7;
    if (!Number.isInteger(days) || days < 1 || days > 3650) return '/inactive <дней от 1 до 3650>';
    const users = await db.$queryRaw<{ username: string }[]>`SELECT u.username FROM "User" u WHERE u."deletedAt" IS NULL
      AND (u."brandVerifiedAt" IS NOT NULL OR u."catalogApprovedAt" IS NOT NULL OR EXISTS (SELECT FROM "Listing" l WHERE l."sellerId"=u.id))
      AND NOT EXISTS (SELECT FROM seller_activity_log a WHERE a.seller_id=u.id AND a.source <> 'system' AND a.created_at >= ${new Date(Date.now() - days * 86400000).toISOString()}::timestamptz)
      ORDER BY u.username`;
    return users.length
      ? 'Без действий за ' + days + ' дн. (' + users.length + ')\n' + users.map((u) => '@' + u.username).join('\n')
      : 'Все продавцы были активны.';
  }
  const nick = arg.replace(/^@/, '');
  const seller = nick
    ? await db.user.findFirst({ where: { OR: [{ id: nick }, { username: nick.toLowerCase() }] }, select: { id: true, username: true } })
    : null;
  if (nick && !seller) return 'Продавец не найден.';
  if (cmd === 'mute' || cmd === 'unmute') {
    if (!seller) return '/' + cmd + ' <@ник или ID>';
    const update =
      cmd === 'mute'
        ? Prisma.sql`array_append(array_remove(muted,${seller.id}),${seller.id})`
        : Prisma.sql`array_remove(muted,${seller.id})`;
    await db.$executeRaw`UPDATE seller_activity_settings SET muted=${update} WHERE id=${chat}`;
    return '@' + seller.username + (cmd === 'mute' ? ' — уведомления выключены.' : ' — уведомления включены.');
  }
  const rows = await db.sellerActivity.findMany({
    where: seller ? { userId: seller.id } : {},
    orderBy: [{ at: 'desc' }, { id: 'desc' }],
    take: 20,
  });
  return rows.length ? rows.map(formatEvent).join('\n') : 'Событий пока нет.';
}
