import { allowlisted } from './admin/access.js';
import { activityContext } from '../activity/context.js';
import { recordBrandVisit } from '../activity/brand-presence.js';
import { botInput } from '../activity/bot-input.js';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Body, Controller, Delete, Headers, HttpCode, HttpException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Patch, Post, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public } from '../auth/auth.guard.js';
import { esc as h } from '../mail/templates.js';
import { background } from '../common/background.js';
import { ZodPipe } from '../common/zod.js';
import { EventsService } from '../events/events.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.js';
import { botEnabled, botUsername, type Keyboard, tg, type TgMessage, type TgUpdate } from './bot-api.js';
import { linkButton, linkedAccounts, TelegramNotifier, UNLINK } from './notifier.js';
import { applyAvatar, applyProfile } from './profile.js';
import { TG_CATEGORIES, tgPrefsOf } from './texts.js';

/** A «Подключить» link works this long; the settings page asks for a fresh one after that. */
const LINK_TTL_MS = 15 * 60_000;
/** Updates one Telegram user may send a minute; the rest are dropped (a stuck client, a script, a flood). */
const RATE_PER_MIN = 40;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Where Telegram delivers updates: TELEGRAM_WEBHOOK_URL, or this service's own public Railway domain. Null on a
 * laptop — there the bot polls only with TELEGRAM_POLLING=true, since polling switches the shared bot's webhook off.
 */
const webhookUrl = () =>
  process.env.TELEGRAM_WEBHOOK_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}/telegram/webhook` : null);
/** Telegram sends this back in a header on every update, so nobody else can post fake ones. Derived, no extra secret. */
const webhookSecret = () => createHmac('sha256', process.env.JWT_SECRET ?? '').update('telegram-webhook').digest('hex').slice(0, 48);

const WELCOME = 'Здесь будут уведомления. Отвечать на сообщения и управлять сделками можно в ichiba pocket.';

@Injectable()
export class TelegramBotService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('TelegramBot');
  private polling = false;
  /** Rate limit and replay guard when Redis is not configured (one instance). */
  private readonly seen = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: TelegramNotifier,
    private readonly events: EventsService,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap() {
    if (!botEnabled()) return;
    background(this.connect(), 'telegram setup');
  }

  onModuleDestroy() {
    this.polling = false;
  }

  private async connect() {
    // Descriptions and the «/» menu (profile.ts); never fails the setup.
    await applyProfile();
    await applyAvatar(this.redis);
    const url = webhookUrl();
    if (url) {
      await tg('setWebhook', { url, secret_token: webhookSecret(), allowed_updates: ['message', 'callback_query', 'my_chat_member'] });
      this.logger.log(`webhook: ${url}`);
    } else if (process.env.TELEGRAM_POLLING === 'true') {
      await tg('deleteWebhook');
      this.logger.warn('polling for updates (TELEGRAM_POLLING): the deployed bot gets nothing until it sets its webhook again');
      this.polling = true;
      void this.poll();
    } else {
      this.logger.log('no public URL for the webhook: the bot sends but does not hear replies (set TELEGRAM_WEBHOOK_URL or TELEGRAM_POLLING=true)');
    }
  }

  private async poll() {
    let offset = 0;
    while (this.polling) {
      try {
        const updates = await tg<TgUpdate[]>('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query', 'my_chat_member'] }, 35_000);
        for (const u of updates) {
          offset = u.update_id + 1;
          await this.handle(u);
        }
      } catch (e) {
        this.logger.warn(`poll: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  }

  secretOk(header: string | undefined) {
    const want = Buffer.from(webhookSecret());
    const got = Buffer.from(header ?? '');
    return got.length === want.length && timingSafeEqual(got, want);
  }

  /** A one-time deep link: t.me/<bot>?start=<token>. Only a hash of the token is stored. */
  async link(userId: string) {
    if (!botEnabled()) throw new ServiceUnavailableException({ message: 'Telegram-бот ещё не настроен' });
    // The token carries the account's sessionVersion (inside what is hashed, so it can't be edited): a password reset
    // or «выйти везде» after the link was made voids it, even within its 15 minutes.
    const { sessionVersion } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { sessionVersion: true } });
    const token = `${sessionVersion}_${randomBytes(18).toString('base64url')}`;
    await this.prisma.user.update({ where: { id: userId }, data: { tgLinkTokenHash: hashToken(token), tgLinkTokenExpiresAt: new Date(Date.now() + LINK_TTL_MS) } });
    return { url: `https://t.me/${botUsername()}?start=${token}`, expiresAt: new Date(Date.now() + LINK_TTL_MS) };
  }

  async unlink(userId: string) {
    await this.prisma.user.update({ where: { id: userId }, data: UNLINK });
    await this.events.emit(userId, { type: 'counters', data: {} });
  }

  async test(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true, tgChatId: true, sessionVersion: true, tgSessionVersion: true } });
    if (!u.tgChatId || u.tgSessionVersion !== u.sessionVersion) throw new HttpException({ message: 'Telegram не подключён' }, 409);
    const sent = await this.notifier.send(
      u.tgChatId,
      `🔔 <b>Проверка связи</b>\n\nВсё работает: уведомления аккаунта @${u.username} приходят сюда.`,
      [linkButton('Настройки уведомлений', '/settings#telegram')].filter((r) => r.length),
    );
    if (!sent) throw new HttpException({ message: 'Telegram не принял сообщение — подключите бота заново' }, 409);
    return { ok: true };
  }

  // ---------- updates ----------

  /**
   * True the first time a key is seen within `seconds`. Guards against Telegram re-delivering an update (it retries
   * when an answer is slow) and counts the rate limit. Redis when there is one, else this instance's memory.
   */
  private async fresh(key: string, seconds: number) {
    if (this.redis.client) {
      try {
        return (await this.redis.client.set(`ichiba:tg:${key}`, '1', 'EX', seconds, 'NX')) === 'OK';
      } catch {
        // Redis down: memory.
      }
    }
    const now = Date.now();
    if ((this.seen.get(key) ?? 0) > now) return false;
    if (this.seen.size > 20_000) this.seen.clear();
    this.seen.set(key, now + seconds * 1000);
    return true;
  }

  private async withinRate(fromId: number) {
    const minute = Math.floor(Date.now() / 60_000);
    const key = `ichiba:tg:rate:${fromId}:${minute}`;
    if (this.redis.client) {
      try {
        const n = await this.redis.client.incr(key);
        if (n === 1) await this.redis.client.expire(key, 70);
        return n <= RATE_PER_MIN;
      } catch {
        // Redis down: memory.
      }
    }
    const n = (this.seen.get(key) ?? 0) + 1;
    if (this.seen.size > 20_000) this.seen.clear();
    this.seen.set(key, n);
    return n <= RATE_PER_MIN;
  }

  async handle(u: TgUpdate) {
    return activityContext.run({ source: 'bot', metadata: { requestId: 'tg-' + u.update_id } }, () => this.dispatch(u));
  }

  private async dispatch(u: TgUpdate) {
    try {
      if (!(await this.fresh(`upd:${u.update_id}`, 24 * 3600))) return;
      const from = u.message?.from?.id ?? u.callback_query?.from.id ?? u.widget_query?.from.id;
      if (from && !(await this.withinRate(from))) {
        if (u.callback_query) await tg('answerCallbackQuery', { callback_query_id: u.callback_query.id, text: 'Слишком часто — подождите минуту', show_alert: false }).catch(() => undefined);
        return;
      }
      const chat = u.callback_query?.message?.chat ?? u.widget_query?.chat;
      if (from && chat?.type === 'private' && chat.id === from) this.trackVisit(from);
      if (u.widget_query) {
        await tg('answerWidgetQuery', { widget_query_id: u.widget_query.id });
        return;
      }
      if (u.message?.text) await this.onText(u.message);
      else if (u.message?.chat.type === 'private' && u.message.from?.id === u.message.chat.id) botInput(this.prisma, await linkedAccounts(this.prisma, String(u.message.chat.id)), 'BOT_MESSAGE_RECEIVED');
      else if (u.callback_query) await tg('answerCallbackQuery', { callback_query_id: u.callback_query.id, text: 'Кнопка устарела. Откройте ichiba pocket' });
      else if (u.my_chat_member && u.my_chat_member.new_chat_member.status === 'kicked') await this.notifier.unlinkChat(String(u.my_chat_member.chat.id));
      // Added to a group or a channel: nothing of a shop belongs there, so the bot leaves at once.
      else if (u.my_chat_member && u.my_chat_member.chat.type !== 'private' && ['member', 'administrator'].includes(u.my_chat_member.new_chat_member.status)) {
        await tg('leaveChat', { chat_id: u.my_chat_member.chat.id }).catch(() => undefined);
      }
    } catch (e) {
      this.logger.warn(`update ${u.update_id}: ${(e as Error).message}`);
    }
  }

  private reply(chatId: number, html: string, keyboard: Keyboard = []) {
    return this.notifier.send(String(chatId), html, keyboard);
  }

  private settingsButton(): Keyboard {
    const b = linkButton('⚙️ Настройки уведомлений', '/settings#telegram');
    return b.length ? [b] : [];
  }

  private trackVisit(chatId: number) {
    // Don't delay a command or attribute an ambiguous chat to every linked brand.
    background(linkedAccounts(this.prisma,String(chatId)).then(accounts => {
      if (accounts.length === 1) return recordBrandVisit(this.prisma,accounts[0].id,'bot');
    }), 'Telegram brand visit');
  }

  private async onText(m: TgMessage) {
    await this.onTextInner(m);
    // A tidy chat: the person's commands go once answered (a /start token with them); plain text stays.
    if (m.chat.type === 'private' && m.message_id && (m.text ?? '').trim().startsWith('/')) await tg('deleteMessage', { chat_id: m.chat.id, message_id: m.message_id }).catch(() => undefined);
  }

  private async onTextInner(m: TgMessage) {
    const text = (m.text ?? '').trim();
    const [rawCommand, arg] = text.split(/\s+/, 2);
    // «/menu@Ichiba_auth_bot» from the command list is the same command.
    const command = rawCommand.startsWith('/') ? rawCommand.split('@')[0].toLowerCase() : '';
    if (m.chat.type !== 'private' || m.from?.id !== m.chat.id) {
      if (command === '/start') await this.reply(m.chat.id, 'Бот ichiba работает только в личном чате.');
      return;
    }
    if (!(command === '/start' && arg)) this.trackVisit(m.chat.id);
    if (command === '/admin' && allowlisted(m.from.id)) {
      return this.reply(m.chat.id, 'Управление ichiba', [linkButton('Открыть админку', '/admin')]);
    }
    if (command === '/start' && arg) return this.claim(m, arg);
    if (command === '/start') return this.reply(m.chat.id, WELCOME + '\n\nПодключите уведомления в настройках Ichiba.', [linkButton('Открыть ichiba pocket', '/telegram')]);
  }

  private async claim(m: TgMessage, token: string) {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return this.reply(m.chat.id, '⌛ Ссылка устарела или уже использована. Нажмите «Подключить Telegram» в настройках ещё раз.', this.settingsButton());
    const chatId = String(m.chat.id);
    const user = await this.prisma.user.findFirst({
      where: { tgLinkTokenHash: hashToken(token), tgLinkTokenExpiresAt: { gt: new Date() }, deletedAt: null, blockedAt: null },
      select: { id: true, username: true, sessionVersion: true, tgChatId: true },
    });
    // Made before the account's sessions were reset: void (see link()).
    const sv = /^(\d{1,9})_/.exec(token);
    if (!user || !sv || Number(sv[1]) !== user.sessionVersion) return this.reply(m.chat.id, '⌛ Ссылка устарела или уже использована. Нажмите «Подключить Telegram» в настройках ещё раз.', this.settingsButton());
    // One use: the token is cleared in the same conditional write, so two taps (or two people) can't both claim it.
    const { count } = await this.prisma.user.updateMany({
      where: { id: user.id, tgLinkTokenHash: hashToken(token) },
      data: { tgChatId: chatId, tgUsername: m.from?.username ?? null, tgLinkedAt: new Date(), tgSessionVersion: user.sessionVersion, tgLinkTokenHash: null, tgLinkTokenExpiresAt: null },
    });
    if (!count) return this.reply(m.chat.id, '⌛ Ссылка уже использована. Нажмите «Подключить Telegram» в настройках ещё раз.', this.settingsButton());
    botInput(this.prisma, [user], 'BOT_COMMAND', '/start');
    // The chat it was linked to before hears that it no longer is.
    if (user.tgChatId && user.tgChatId !== chatId) {
      await this.notifier.send(user.tgChatId, `🔌 Аккаунт @${h(user.username)} подключён к другому Telegram — уведомления о нём сюда больше не придут.`);
    }
    // A trace on the site (🔔): if this wasn't the owner, they see it and can unlink.
    await this.notifications.notify(user.id, 'telegram_linked', { tgUsername: m.from?.username ?? null });
    // The settings page is waiting for this: it refreshes the session and shows «Подключено».
    await this.events.emit(user.id, { type: 'counters', data: {} });
    this.logger.log(`account ${user.id} linked to a chat`);
    return this.reply(m.chat.id, 'Уведомления @' + h(user.username) + ' подключены. ' + WELCOME, this.settingsButton());
  }
}

const PrefsDto = z.object(Object.fromEntries(TG_CATEGORIES.map((c) => [c, z.boolean().optional()])) as Record<(typeof TG_CATEGORIES)[number], z.ZodOptional<z.ZodBoolean>>);

@Controller('telegram')
export class TelegramController {
  constructor(
    private readonly bot: TelegramBotService,
    private readonly prisma: PrismaService,
  ) {}

  /** Updates from Telegram. Always 200 (a refusal makes Telegram retry); the work runs after the answer. */
  @Public()
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(200)
  webhook(@Headers('x-telegram-bot-api-secret-token') secret: string | undefined, @Body() update: TgUpdate) {
    if (!this.bot.secretOk(secret)) return { ok: false };
    background(this.bot.handle(update), 'telegram update');
    return { ok: true };
  }

  @Post('link')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  link(@CurrentUser() user: AuthUser) {
    return this.bot.link(user.id);
  }

  @Delete('link')
  async unlink(@CurrentUser() user: AuthUser) {
    await this.bot.unlink(user.id);
    return { ok: true };
  }

  @Patch('prefs')
  async prefs(@CurrentUser() user: AuthUser, @Body(new ZodPipe(PrefsDto)) dto: z.infer<typeof PrefsDto>) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { tgPrefs: true } });
    const prefs = tgPrefsOf({ ...tgPrefsOf(u.tgPrefs), ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) });
    await this.prisma.user.update({ where: { id: user.id }, data: { tgPrefs: prefs } });
    return prefs;
  }

  @Post('test')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  test(@CurrentUser() user: AuthUser) {
    return this.bot.test(user.id);
  }
}
