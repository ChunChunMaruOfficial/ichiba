import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Queue } from 'bullmq';
import { Prisma, type AuditAction } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { activityContext } from './context.js';

type Event = {
  seller: string;
  kind: AuditAction;
  code?: string;
  entityType?: string;
  entityId?: string;
  detail?: string | null;
  listingId?: string | null;
  command?: string;
  sellerOnly?: boolean;
};
const logger = new Logger('ActivityLog');

/**
 * Событийный пинок журнала (item 13): после того как события легли в sellerActivity, админ-боту (AdminLogNotifier)
 * ставится отложенная задача — она собирает всё накопленное за окно 45 с и отправляет одним сообщением. Задача с
 * одним jobId не дублируется, так что десять событий подряд дают один прогон. Крон-тик раз в две минуты остаётся
 * страховкой (перезапуск, пропущенный пинок).
 */
let notifyQueue: Queue | null = null;
function nudgeJournal() {
  const url = process.env.REDIS_URL;
  if (!url || !process.env.ADMIN_TELEGRAM_CHAT_ID) return;
  try {
    notifyQueue ??= new Queue('ichiba-seller-notices', { connection: { url } });
    void notifyQueue
      .add('deliver', {}, { jobId: 'dispatch', removeOnComplete: true, removeOnFail: true, delay: 45_000, attempts: 6, backoff: { type: 'exponential', delay: 2000 } })
      .catch((e: Error) => logger.warn(`journal nudge: ${e.message}`));
  } catch (e) {
    logger.warn(`journal nudge: ${(e as Error).message}`);
  }
}

@Injectable()
export class ActivityLogService {
  constructor(private readonly db: PrismaService) {}

  static log(db: PrismaService, event: Event) {
    const ctx = activityContext.getStore();
    const { seller, kind, code, listingId, entityType, entityId } = event;
    void (async () => {
      const user = await db.user.findFirst({
        where: {
          id: seller,
          ...(event.sellerOnly
            ? { OR: [{ listings: { some: {} } }, { brandVerifiedAt: { not: null } }, { catalogApprovedAt: { not: null } }] }
            : {}),
        },
        select: { username: true, brandName: true, brandVerifiedAt: true },
      });
      if (!user) return;
      const item = listingId ? await db.listing.findUnique({ where: { id: listingId }, select: { title: true, market: true } }) : null;
      await db.sellerActivity.create({
        data: {
          userId: seller,
          sellerDisplayName: (user.brandVerifiedAt && user.brandName) || user.username,
          detail: event.detail?.slice(0, 300),
          kind,
          action: code ?? kind.toLowerCase(),
          source: ctx?.source ?? 'system',
          listingId,
          entityType: entityType ?? (listingId ? 'product' : 'user'),
          entityId: entityId ?? listingId ?? seller,
          entityTitle: item?.title,
          market: item?.market,
          pending: true,
          metadata: { ...ctx?.metadata, ...(event.command ? { command: event.command } : {}) },
        },
      });
      nudgeJournal();
    })().catch(() => logger.warn(`Не удалось записать ${kind}`));
  }

  @Cron('*/2 * * * * *')
  async flush() {
    try {
      await this.db.$executeRaw`WITH batch AS (SELECT id FROM activity_inbox ORDER BY created_at,id LIMIT 1000 FOR UPDATE SKIP LOCKED),
        moved AS (DELETE FROM activity_inbox USING batch WHERE activity_inbox.id=batch.id RETURNING activity_inbox.*)
        INSERT INTO seller_activity_log (id,seller_id,seller_display_name,legacy_code,action,source,entity_type,entity_id,entity_title,listing_id,market,changes,metadata,created_at,pending)
        SELECT id,seller_id,seller_display_name,legacy_code,action,source,entity_type,entity_id,entity_title,listing_id,market,changes,metadata,created_at,true FROM moved ON CONFLICT (id) DO NOTHING`;
      nudgeJournal();
    } catch {
      logger.warn('Не удалось перенести события из очереди аудита');
    }
  }

  @Cron('0 17 3 * * *', { timeZone: 'Europe/Minsk' })
  async prune() {
    const n = Number(process.env.ACTIVITY_RETENTION_MONTHS ?? 12);
    if (!Number.isInteger(n) || n < 1 || n > 1200) {
      logger.warn('Некорректный ACTIVITY_RETENTION_MONTHS');
      return;
    }
    await this.db.$transaction([
      this.db.$executeRaw(Prisma.sql`DELETE FROM activity_inbox WHERE created_at < now() - make_interval(months => ${n}::int)`),
      this.db.$executeRaw(Prisma.sql`DELETE FROM seller_activity_log WHERE created_at < now() - make_interval(months => ${n}::int)`),
    ]);
  }
}
