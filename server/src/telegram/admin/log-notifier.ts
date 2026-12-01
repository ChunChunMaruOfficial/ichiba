import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { withJobLock } from '../../common/job-lock.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.js';
import { allowlisted, patchTgAdmin, logPrefsOf, ownerUsername, stateOf } from './access.js';
import { actionEmoji, actionLabel, groupOf, logLine, type LogRow } from './activity-labels.js';
import { AdminBotService } from './admin-bot.js';
import { tg, botEnabled } from '../bot-api.js';
import { siteUrl } from '../cards.js';
import { h, num } from './ui.js';

/** Rows younger than this wait for the next minute: a write still in flight must not slip behind the cursor. */
const SETTLE_MS = 5000;
const MAX_LINES = 15;
const HOUR = 3600_000;

type Raw = { id: string; userId: string; action: string; listingId: string | null; market: string | null; detail: string | null; at: Date };

/**
 * Sends changes in the admin «Журнал» (SellerActivity) to admins in the admin bot: every minute what is new since
 * the last run — one message, not one per row — or one digest an hour, by each admin's 🔔 settings.
 */
@Injectable()
export class AdminLogNotifier {
  private readonly logger = new Logger('AdminLog');

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly bot: AdminBotService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick() {
    if (!this.bot.enabled) return;
    await withJobLock(this.redis, 'tgadmin.log', 5 * 60_000, async () => {
      await this.bot.sweepExpired();
      await this.run();
    });
  }

  async run(now = new Date()) {
    const until = new Date(now.getTime() - SETTLE_MS);
    const admins = await this.prisma.user.findMany({
      where: { role: 'ADMIN', tgChatId: { not: null }, blockedAt: null, deletedAt: null },
      select: { id: true, tgChatId: true, tgAdmin: true, tgUsername: true, sessionVersion: true, tgSessionVersion: true },
    });
    // Same gates as the panel: a link older than the last password reset / block is void, and only the owner's Telegram.
    const targets = admins
      .filter((a) => a.tgSessionVersion === a.sessionVersion && allowlisted(a.tgChatId!) && ownerUsername(a.tgUsername ?? undefined)).map((a) => ({ ...a, prefs: logPrefsOf(stateOf(a.tgAdmin)) }));

    for (const admin of targets) {
      const chat = admin.tgChatId!;
      const { mode, off } = admin.prefs;
      const cursor = stateOf(admin.tgAdmin).log?.cursor;
      const save = (at: Date, id = '') => patchTgAdmin(this.prisma, admin.id, 'log', { cursor: { at: at.toISOString(), id, chat, mode } }, true);
      try {
        if (!cursor || cursor.chat !== chat || cursor.mode !== mode) {
          await save(until);
          continue;
        }
        let since = new Date(cursor.at);
        let id = cursor.id;
        if (mode === 'off' || (mode === 'hourly' && until.getTime() - since.getTime() < HOUR)) continue;
        for (let page = 0; page < 8; page++) {
          const rows = await this.rows(since, id, until);
          const mine = rows.filter(r => !off.includes(groupOf(r.action)));
          if (mine.length) await this.send(chat, mode === 'hourly' ? this.digest(mine, since) : this.instant(mine));
          if (rows.length < 8) { await save(until); break; }
          const last = rows[rows.length - 1];
          since = new Date(last.at);
          id = last.id;
          await save(since, id);
        }
      } catch (e) {
        this.logger.warn(String(e));
      }
    }
  }

  private async rows(since: Date, id: string, until: Date): Promise<(LogRow & { id: string })[]> {
    const raw: Raw[] = await this.prisma.sellerActivity.findMany({
      where: { at: { lte: until }, OR: [{ at: { gt: since } }, ...(id ? [{ at: since, id: { gt: id } }] : [])] },
      orderBy: [{ at: 'asc' }, { id: 'asc' }], take: 8,
    });
    const [users, listings] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: [...new Set(raw.map((r) => r.userId))] } }, select: { id: true, username: true, brandVerifiedAt: true, brandName: true } }),
      this.prisma.listing.findMany({ where: { id: { in: [...new Set(raw.flatMap((r) => (r.listingId ? [r.listingId] : [])))] } }, select: { id: true, title: true } }),
    ]);
    const U = new Map(users.map((u) => [u.id, u]));
    const L = new Map(listings.map((l) => [l.id, l]));
    return raw.map((r) => {
      const u = U.get(r.userId);
      return {
        id: r.id,
        at: r.at,
        action: r.action,
        detail: r.detail,
        market: r.market === 'CATALOG' ? 'brands' : r.market === 'RESALE' ? 'resale' : null,
        seller: u ? { username: u.username, brand: u.brandVerifiedAt ? (u.brandName ?? true) : null } : null,
        listing: r.listingId && L.get(r.listingId) ? { id: r.listingId, title: L.get(r.listingId)!.title } : null,
      };
    });
  }

  /** Newest last, as they happened; the rest counted. */
  instant(rows: LogRow[]) {
    const shown = rows.slice(-MAX_LINES);
    const more = rows.length - shown.length;
    return `📜 <b>Журнал</b> · ${rows.length === 1 ? 'новая запись' : `${num(rows.length)} новых`}\n\n${shown.map((r) => logLine(r)).join('\n')}${more ? `\n\n<i>…и ещё ${num(more)} раньше</i>` : ''}`;
  }

  digest(rows: LogRow[], from: Date) {
    const by = new Map<string, number>();
    for (const r of rows) by.set(r.action, (by.get(r.action) ?? 0) + 1);
    const sellers = new Set(rows.map((r) => r.seller?.username).filter(Boolean)).size;
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).map(([a, n]) => `${actionEmoji(a)} ${h(actionLabel(a))}: <b>${num(n)}</b>`);
    const since = from.toLocaleTimeString('ru-RU', { timeZone: 'Europe/Minsk', hour: '2-digit', minute: '2-digit' });
    return `📜 <b>Журнал за час</b> · с ${since}\n\n${num(rows.length)} записей, продавцов: ${sellers}\n${top.join('\n')}\n\n<b>Последние</b>\n${rows.slice(-8).map((r) => logLine(r)).join('\n')}`;
  }

  private async send(chatId: string, html: string) {
    const url = siteUrl('/admin/log');
    if (botEnabled()) await tg('sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...(url ? { reply_markup: { inline_keyboard: [[{ text: 'Открыть журнал', url }]] } } : {}) });
    else await this.bot.panel.notice(chatId, html, []);
  }
}
