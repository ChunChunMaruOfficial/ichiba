import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Queue, Worker } from 'bullmq';
import { totals } from '../../activity/commands.js';
import { adminChat, aggregate, minskDay } from '../../activity/messages.js';
import { withJobLock } from '../../common/job-lock.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.js';
import { TelegramError } from '../bot-api.js';
import { siteUrl } from '../cards.js';
import { allowlisted, logPrefsOf, ownerUsername, patchTgAdmin, stateOf } from './access.js';
import { groupOf } from './activity-labels.js';
import { AdminBotService } from './admin-bot.js';

const WINDOW = 45000;
const NAME = 'ichiba-seller-notices';
@Injectable()
export class AdminLogNotifier implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('AdminLog');
  private queue?: Queue;
  private worker?: Worker;
  private nextTry = 0;
  private failures = 0;
  constructor(
    private readonly db: PrismaService,
    private readonly redis: RedisService,
    private readonly bot: AdminBotService,
  ) {}

  onApplicationBootstrap() {
    const url = process.env.REDIS_URL;
    if (!url || !this.bot.enabled || !process.env.ADMIN_TELEGRAM_CHAT_ID) return;
    const connection = { url };
    this.queue = new Queue(NAME, { connection });
    this.worker = new Worker(NAME, async () => this.deliver(), { connection, concurrency: 1, limiter: { max: 1, duration: 1100 } });
    const warn = () => this.logger.warn('Очередь уведомлений временно недоступна');
    this.queue.on('error', warn);
    this.worker.on('error', warn);
  }
  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
  }

  @Cron('0 * * * * *')
  async sweep() {
    if (this.bot.enabled) await withJobLock(this.redis, 'activity.sweep', 60000, () => this.bot.sweepExpired());
  }
  @Cron('*/2 * * * * *')
  async tick() {
    if (!this.bot.enabled || !process.env.ADMIN_TELEGRAM_CHAT_ID || Date.now() < this.nextTry) return;
    if (this.queue) {
      // The single job only wakes the consumer. Its payload lives in PostgreSQL across Redis restarts.
      await this.queue.add(
        'deliver',
        {},
        { jobId: 'dispatch', removeOnComplete: true, removeOnFail: true, attempts: 6, backoff: { type: 'exponential', delay: 2000 } },
      );
    } else await withJobLock(this.redis, NAME, 60000, () => this.deliver());
  }
  private async deliver() {
    if (Date.now() < this.nextTry) return;
    try {
      await this.run();
      this.failures = 0;
    } catch (e) {
      const ms =
        e instanceof TelegramError && e.code === 429
          ? Math.max(1, e.retryAfter ?? 1) * 1000
          : Math.min(300000, 2000 * 2 ** Math.min(8, this.failures++));
      this.nextTry = Date.now() + ms;
      if (this.worker && e instanceof TelegramError && e.code === 429) await this.worker.rateLimit(ms);
      this.logger.warn('Повтор доставки через ' + Math.ceil(ms / 1000) + ' с');
      throw e;
    }
  }
  private async run() {
    const chat = process.env.ADMIN_TELEGRAM_CHAT_ID;
    if (!chat || !adminChat(chat, chat, 'private') || !allowlisted(chat)) return;
    const admins = await this.db.user.findMany({
      where: { tgChatId: chat, role: 'ADMIN', deletedAt: null, blockedAt: null },
      select: { id: true, tgUsername: true, tgSessionVersion: true, sessionVersion: true, tgAdmin: true },
    });
    const admin = admins.find((a) => a.tgSessionVersion === a.sessionVersion && ownerUsername(a.tgUsername ?? undefined));
    if (!admin) return;
    const prefs = logPrefsOf(stateOf(admin.tgAdmin));
    const settings = await this.db.activitySettings.upsert({ where: { id: chat }, create: { id: chat }, update: {} });
    const now = new Date();
    const day = minskDay(now);
    const journal = siteUrl('/admin/log');
    const send = (text: string) => this.bot.call('sendMessage', {
      chat_id: chat, text,
      ...(journal ? { reply_markup: { inline_keyboard: [[{ text: 'Открыть журнал', url: journal }]] } } : {}),
    });
    if (settings.digest || prefs.mode !== 'instant') {
      await this.db.sellerActivity.updateMany({ where: { pending: true, at: { lte: now } }, data: { pending: false } });
      if (prefs.mode === 'off') return;
      if (settings.digest) {
        const previous = minskDay(new Date(+now - 86400000));
        if (now >= new Date(day + 'T09:00:00+03:00') && settings.digestDay !== previous) {
          await send(await totals(this.db, previous, settings.muted));
          await this.db.activitySettings.update({ where: { id: chat }, data: { digestDay: previous } });
        }
      } else {
        const from = prefs.digestAt && new Date(prefs.digestAt);
        if (from && +now - +from < 3600000) return;
        if (from) {
          const counts = await this.db.sellerActivity.groupBy({
            by: ['action'],
            where: { at: { gt: from, lte: now }, userId: { notIn: settings.muted } },
            _count: true,
          });
          const n = counts.filter((g) => !prefs.off.includes(groupOf(g.action))).reduce((sum, g) => sum + g._count, 0);
          if (n) await send('📜 Журнал за час · событий: ' + n);
        }
        await patchTgAdmin(this.db, admin.id, 'log', { digestAt: now.toISOString() }, true);
      }
      return;
    }
    const first = await this.db.sellerActivity.findFirst({
      where: { pending: true, at: { lte: new Date(+now - WINDOW) } },
      orderBy: [{ at: 'asc' }, { id: 'asc' }],
    });
    if (!first) return;
    const rows = await this.db.sellerActivity.findMany({
      where: {
        pending: true,
        userId: first.userId,
        kind: first.kind,
        source: first.source,
        at: { gte: first.at, lte: new Date(+first.at + WINDOW) },
      },
      orderBy: [{ at: 'asc' }, { id: 'asc' }],
    });
    if (
      rows.length &&
      !settings.muted.includes(first.userId) &&
      (!settings.filter.length || settings.filter.includes(first.kind)) &&
      !prefs.off.includes(groupOf(first.action))
    ) {
      await send(aggregate(rows));
    }
    // A concurrent insert in the same window still has its own pending flag.
    for (let i = 0; i < rows.length; i += 1000)
      await this.db.sellerActivity.updateMany({
        where: { id: { in: rows.slice(i, i + 1000).map((r) => r.id) } },
        data: { pending: false },
      });
  }
}
