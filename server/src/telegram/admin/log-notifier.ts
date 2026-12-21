import { botEnabled } from '../bot-api.js';
import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Queue, Worker } from 'bullmq';
import { adminChat, formatEvent } from '../../activity/messages.js';
import { withJobLock } from '../../common/job-lock.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.js';
import { TelegramError } from '../bot-api.js';
import { siteUrl } from '../cards.js';
import { allowlisted, patchTgAdmin, logPrefsOf, stateOf } from './access.js';
import { LOG_GROUPS, groupOf } from './activity-labels.js';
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
    if (!url || (!this.bot.enabled && !botEnabled()) || !process.env.ADMIN_TELEGRAM_CHAT_ID) return;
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
  /** Safety net (item 13): events nudge the queue themselves; this catches a missed nudge or a restart. */
  @Cron('0 */2 * * * *')
  async tick() {
    if ((!this.bot.enabled && !botEnabled()) || !process.env.ADMIN_TELEGRAM_CHAT_ID || Date.now() < this.nextTry) return;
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
      select: { id: true, tgChatId: true, tgUsername: true, tgSessionVersion: true, sessionVersion: true, tgAdmin: true },
    });
    const admin = admins.find((a) => a.tgSessionVersion === a.sessionVersion && allowlisted(a.tgChatId ?? ''));
    if (!admin) return;
    // Настройки уведомлений админа (🔔 в боте): режим, выключенные группы, точечно замьюченные действия
    // и устаревший общий фильтр типов в activitySettings. Уважаем всё.
    const prefs = logPrefsOf(stateOf(admin.tgAdmin));
    const now = new Date();
    if (prefs.mode === 'off') {
      await this.db.sellerActivity.updateMany({where:{pending:true,at:{lte:now}},data:{pending:false}});
      return;
    }
    const hourly = prefs.mode === 'hourly';
    if (hourly && prefs.digestAt && now.getTime() - Date.parse(prefs.digestAt) < 3600000) return;
    const chatSettings = await this.db.activitySettings.findUnique({ where: { id: chat }, select: { filter: true, muted: true } }).catch(() => null);
    const typeFilter = (chatSettings?.filter ?? []) as string[];
    const mutedSellers = chatSettings?.muted ?? [];
    const journal = siteUrl('/telegram?next=%2Fadmin%2Flog');
    const send = (text: string) => this.bot.call('sendMessage', {
      chat_id: chat, text,
      ...(journal ? { reply_markup: { inline_keyboard: [[{ text: 'Открыть журнал', web_app: { url: journal } }]] } } : {}),
    });
    if (hourly) {
      const rows = await this.db.sellerActivity.groupBy({
        by:['action'], where:{pending:true,at:{lte:now},userId:{notIn:mutedSellers}},_count:true,
      });
      const counts = new Map<string,number>();
      for (const row of rows) {
        const group = groupOf(row.action);
        if (prefs.off.includes(group) || prefs.muted?.includes(row.action) ||
          (typeFilter.length && !typeFilter.includes(row.action) && !(row.action.startsWith('deal_') && typeFilter.includes('deal')))) continue;
        counts.set(group,(counts.get(group) ?? 0)+row._count);
      }
      if (counts.size) await send(['Журнал ichiba · сводка', ...Array.from(counts, ([group,n]) =>
        LOG_GROUPS[group as keyof typeof LOG_GROUPS].label + ' · ' + n)].join('\n'));
      await this.db.sellerActivity.updateMany({where:{pending:true,at:{lte:now}},data:{pending:false}});
      await patchTgAdmin(this.db,admin.id,'log',{digestAt:now.toISOString()},true);
      return;
    }
    // One run sends up to 3 messages: the rest of a burst goes out in the next messages at once (item 13).
    for (let n = 0; n < 3; n++) {
      const rows = await this.db.sellerActivity.findMany({
        where: { pending: true },
        orderBy: [{ at: 'asc' }, { id: 'asc' }],
        take: 40,
      });
      if (!rows.length) return;
      let text = '';
      const ids: string[] = [];
      let more = false;
      for (const row of rows) {
        const action = row.action;
        const group = groupOf(action);
        // Группа выключена целиком, действие заткнуто точечно, тип отфильтрован, продавец замьючен — мимо.
        const suppressed =
          prefs.off.includes(group) ||
          (prefs.muted ?? []).includes(action) ||
          (typeFilter.length && !typeFilter.includes(action) && !typeFilter.some((t) => action.startsWith('deal_') && t === 'deal')) ||
          mutedSellers.includes(row.userId);
        if (!suppressed) {
          const line = formatEvent(row);
          if (text.length + line.length + 2 > 4000) {
            if (text) { more = true; break; }
            text = line.slice(0, 3900);
          } else text += (text ? '\n\n' : '') + line;
        }
        // Замьюченные строки тоже снимаются с очереди: они уже отфильтрованы навсегда, копить их незачем.
        ids.push(row.id);
      }
      if (!text || !ids.length) {
        // Всё в очереди подавлено — просто отметим прочитанным, чтобы очередь не копилась.
        if (ids.length) await this.db.sellerActivity.updateMany({ where: { id: { in: ids } }, data: { pending: false } });
        continue;
      }
      await send(text);
      await this.db.sellerActivity.updateMany({ where: { id: { in: ids } }, data: { pending: false } });
      if (!more && rows.length < 40) return;
    }
  }
}
