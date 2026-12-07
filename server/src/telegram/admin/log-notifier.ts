import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Queue, Worker } from 'bullmq';
import { adminChat, formatEvent } from '../../activity/messages.js';
import { withJobLock } from '../../common/job-lock.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.js';
import { TelegramError } from '../bot-api.js';
import { siteUrl } from '../cards.js';
import { allowlisted, ownerUsername } from './access.js';
import { AdminBotService } from './admin-bot.js';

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
    const journal = siteUrl('/admin/log');
    const send = (text: string) => this.bot.call('sendMessage', {
      chat_id: chat, text,
      ...(journal ? { reply_markup: { inline_keyboard: [[{ text: 'Открыть журнал', url: journal }]] } } : {}),
    });
    const rows = await this.db.sellerActivity.findMany({
      where: { pending: true },
      orderBy: [{ at: 'asc' }, { id: 'asc' }],
      take: 8,
    });
    let text = '';
    const ids: string[] = [];
    for (const row of rows) {
      const line = formatEvent(row);
      if (text.length + line.length + 2 > 4000) break;
      text += (text ? '\n\n' : '') + line;
      ids.push(row.id);
    }
    if (!ids.length) return;
    await send(text);
    await this.db.sellerActivity.updateMany({ where: { id: { in: ids } }, data: { pending: false } });
  }
}
