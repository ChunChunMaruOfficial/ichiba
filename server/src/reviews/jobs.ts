import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { botToken, tg, TelegramError } from '../telegram/bot-api.js';
import { tgPrefsOf } from '../telegram/texts.js';
import { enqueue } from './workflow.js';

@Injectable()
export class ReviewJobs {
  private logger = new Logger('ReviewJobs');
  constructor(private db: PrismaService) {}
  @Cron('0 2 * * *', { timeZone: 'Europe/Minsk' })
  metrics() {
    return this.db.$executeRaw`INSERT INTO seller_metrics (seller_id,response_rate_30d,avg_response_time_hours,updated_at)
      SELECT sellers.id, COALESCE(avg((r.reply IS NOT NULL AND r."replyModeration"='clean')::int) FILTER(WHERE r.id IS NOT NULL),0),
        avg(extract(epoch FROM (r."repliedAt"-r."createdAt"))/3600) FILTER(WHERE r.reply IS NOT NULL AND r."replyModeration"='clean'),now()
      FROM (SELECT DISTINCT "sellerId" AS id FROM "Review" UNION SELECT seller_id FROM seller_metrics) sellers
      LEFT JOIN "Review" r ON sellers.id=r."sellerId" AND NOT r.hidden AND r."createdAt">=now()-interval '30 days'
      GROUP BY sellers.id ON CONFLICT (seller_id) DO UPDATE SET response_rate_30d=excluded.response_rate_30d,
      avg_response_time_hours=excluded.avg_response_time_hours,updated_at=excluded.updated_at`;
  }
  @Cron('0 9 * * 1', { timeZone: 'Europe/Minsk' })
  async digest(at = new Date()) {
    const local = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Minsk',
      weekday: 'short',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(at);
    if (local.find((p) => p.type === 'weekday')?.value !== 'Mon' || Number(local.find((p) => p.type === 'hour')?.value) < 9) return;
    const rows = await this.db.$queryRaw<{ id: string; week: string; n: number; pending: number; avg: number | null; rate: number }[]>`
      WITH bounds AS (SELECT date_trunc('week',${at}::timestamptz AT TIME ZONE 'Europe/Minsk') AS monday)
      SELECT u.id, b.monday::date::text AS week,count(r.id)::int n,
        count(r.id) FILTER(WHERE r.reply IS NULL OR r."replyModeration"<>'clean')::int pending,
        avg(r.rating)::float8 avg,coalesce(m.response_rate_30d,0) rate
      FROM "User" u CROSS JOIN bounds b LEFT JOIN seller_metrics m ON m.seller_id=u.id
      LEFT JOIN "Review" r ON r."sellerId"=u.id AND NOT r.hidden AND r."createdAt">=(b.monday-interval '7 days') AT TIME ZONE 'Europe/Minsk'
        AND r."createdAt"<b.monday AT TIME ZONE 'Europe/Minsk'
      WHERE u."tgChatId" IS NOT NULL AND EXISTS(SELECT 1 FROM "Listing" l WHERE l."sellerId"=u.id)
      GROUP BY u.id,b.monday,m.response_rate_30d`;
    for (const r of rows)
      await enqueue(
        this.db,
        'digest:' + r.week,
        'Отзывы за неделю · новых ' +
          r.n +
          ', без ответа ' +
          r.pending +
          ', средний балл ' +
          (r.avg?.toFixed(1) ?? '—') +
          ', доля ответов за 30 дней ' +
          Math.round(r.rate * 100) +
          '%',
        [r.id],
      );
  }
  @Cron('* * * * *')
  async deliver() {
    if (!botToken()) return;
    // Lease one row at a time. A crashed worker releases it by timeout.
    for (let i = 0; i < 50; i++) {
      const [job] = await this.db.$queryRaw<{ id: string; recipientId: string; text: string; event: string; attempts: number }[]>`
        UPDATE "ReviewDelivery" SET "dueAt"=now()+interval '2 minutes',attempts=attempts+1
        WHERE id=(SELECT id FROM "ReviewDelivery" WHERE "sentAt" IS NULL AND "dueAt"<=now()
        ORDER BY "dueAt",id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`;
      if (!job) return;
      try {
        const u = await this.db.user.findUnique({ where: { id: job.recipientId }, select:{tgChatId:true,blockedAt:true,deletedAt:true,tgSessionVersion:true,sessionVersion:true,role:true,tgPrefs:true} });
        const adminEvent = job.event.startsWith('admin:');
        const category = job.event.startsWith('digest:') ? 'digest' : job.event.startsWith('message:') ? 'chat' : 'deals';
        if (
          u?.tgChatId &&
          !u.blockedAt &&
          !u.deletedAt &&
          u.tgSessionVersion === u.sessionVersion &&
          (!adminEvent || u.role === 'ADMIN') &&
          (adminEvent || tgPrefsOf(u.tgPrefs)[category])
        )
          await tg('sendMessage', { chat_id: u.tgChatId, text: job.text });
        await this.db.reviewDelivery.update({ where: { id: job.id }, data: { sentAt: new Date() } });
      } catch (e) {
        const seconds = e instanceof TelegramError && e.retryAfter ? e.retryAfter : Math.min(86400, 2 ** Math.min(16, job.attempts) * 30);
        await this.db.reviewDelivery.update({ where: { id: job.id }, data: { dueAt: new Date(Date.now() + seconds * 1000) } });
        this.logger.warn('Отложена доставка ' + job.id);
      }
    }
  }
}
