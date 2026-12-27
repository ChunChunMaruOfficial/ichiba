import { z } from 'zod';
import { categoryBySlug } from '../../catalog/catalog.js';
import { PUBLIC_PROFILE } from '../../users/visibility.js';
import { emailPrefsOf } from '../../mail/mail.module.js';
import { NOTIFY_GROUPS } from '../../mail/templates.js';
import type { Tool } from '../types.js';

const args = z.object({ scope: z.enum(['catalog', 'account', 'mail']) }).strict();
export const mailLabels = {
  requests: 'заявки на покупку', offers: 'предложения цены', auctions: 'итоги аукционов',
  reviews: 'отзывы', disputes: 'споры', moderation: 'решения модерации',
};

export const overview: Tool<z.infer<typeof args>> = {
  name: 'overview',
  kind: 'read',
  about: 'catalog — что тут продают, статистика открытого каталога по категориям, не продажи. account — мой профиль, вещи, избранное и завершённые сделки. mail — какие письма мне включены.',
  args,
  async run({ prisma, userId }, { scope }) {
    if (scope === 'catalog') {
      const groups = await prisma.listing.groupBy({
        by: ['category'], where: { status: 'PUBLISHED', hiddenByAdmin: false, seller: { ...PUBLIC_PROFILE, blockedAt: null } },
        _count: { _all: true },
      });
      const total = groups.reduce((n, g) => n + g._count._all, 0);
      const top = groups.sort((a, b) => b._count._all - a._count._all).slice(0, 5)
        .map(g => `${categoryBySlug(g.category)?.label ?? 'Другие вещи'} — ${g._count._all}`);
      const report = total ? [`Сейчас в каталоге ${total} объявлений. Больше всего вещей в этих категориях`, ...top].join('\n')
        : 'Сейчас в каталоге нет открытых объявлений.';
      return { report, data: report };
    }
    if (scope === 'mail') {
      const u = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { notifyEmail: true, emailPrefs: true } });
      const off = emailPrefsOf(u.emailPrefs).notifyOff;
      const enabled = NOTIFY_GROUPS.filter(k => !off.includes(k));
      const report = !u.notifyEmail ? 'Почта для уведомлений не подключена. Подтвердите адрес в настройках.'
        : enabled.length ? 'На почту приходят уведомления про ' + enabled.map(k => mailLabels[k]).join(', ') + '.' : 'Все шесть групп почтовых уведомлений выключены.';
      return { report, data: { report, linked: !!u.notifyEmail, disabled: off }, links: ['settings_email'] };
    }
    const [u, items, fav, bought, sold] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true, city: true, brandVerifiedAt: true } }),
      prisma.listing.groupBy({ by: ['status'], where: { sellerId: userId, status: { in: ['PUBLISHED', 'DRAFT', 'RESERVED'] } }, _count: true }),
      prisma.favorite.count({ where: { userId } }),
      prisma.buyRequest.count({ where: { buyerId: userId, status: 'COMPLETED' } }),
      prisma.buyRequest.count({ where: { sellerId: userId, status: 'COMPLETED' } }),
    ]);
    const counts = Object.fromEntries(items.map(g => [g.status, g._count]));
    const report = [
      [`@${u.username}`, u.brandVerifiedAt && 'бренд', u.city].filter(Boolean).join(' · '),
      `В продаже — ${counts.PUBLISHED ?? 0}, в резерве — ${counts.RESERVED ?? 0}, черновиков — ${counts.DRAFT ?? 0}.`,
      `В избранном — ${fav}. Завершённых покупок — ${bought}, продаж — ${sold}.`,
    ].join('\n');
    return { report, data: report, links: ['wardrobe', 'purchases', 'stats'] };
  },
};
