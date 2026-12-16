import { activityContext } from '../activity/context.js';
import { botInput } from '../activity/bot-input.js';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Body, Controller, Delete, Headers, HttpCode, HttpException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional, Patch, Post, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public } from '../auth/auth.guard.js';
import { esc as h } from '../mail/templates.js';
import { background } from '../common/background.js';
import { ZodPipe } from '../common/zod.js';
import { EventsService } from '../events/events.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OffersService } from '../offers/offers.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.js';
import { RequestsService } from '../requests/requests.service.js';
import { botEnabled, botUsername, type Keyboard, tg, type TgMessage, type TgUpdate } from './bot-api.js';
import { signed, verified } from './callbacks.js';
import { AdminBotService } from './admin/admin-bot.js';
import { linkButton, linkedAccounts, notificationKeyboard, TelegramNotifier, UNLINK } from './notifier.js';
import { type CardState, siteUrl } from './cards.js';
import { applyAvatar, applyProfile } from './profile.js';
import { type Ctx, TelegramShopService } from './shop.js';
import { TelegramSwipeService } from './swipe.js';
import { TelegramWidgetService } from './widget.js';
import { notificationMessage, TG_CATEGORIES, tgPrefsOf } from './texts.js';
import { buyerPayloadFor } from './buyer-info.js';

/** A «Подключить» link works this long; the settings page asks for a fresh one after that. */
const LINK_TTL_MS = 15 * 60_000;
/** Updates one Telegram user may send a minute; the rest are dropped (a stuck client, a script, a flood). */
const RATE_PER_MIN = 40;
/** Buttons sent before they were signed: only these two shapes are still taken unsigned (and authorised as before). */
const LEGACY = /^(rq|of):([adDb]):([0-9a-f-]{36})$/;
/** Parses signed deal callbacks: the old steps plus `A` (confirm a high-value accept). */
const DEAL = /^(rq|of):([adDbAhHct]):([0-9a-f-]{36})$/;
/** Accepting needs one more tap from this amount up, or when the sum is below the listing price. */
const CONFIRM_ACCEPT_FROM = 50;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Where Telegram delivers updates: TELEGRAM_WEBHOOK_URL, or this service's own public Railway domain. Null on a
 * laptop — there the bot polls only with TELEGRAM_POLLING=true, since polling switches the shared bot's webhook off.
 */
const webhookUrl = () =>
  process.env.TELEGRAM_WEBHOOK_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}/telegram/webhook` : null);
/** Telegram sends this back in a header on every update, so nobody else can post fake ones. Derived, no extra secret. */
const webhookSecret = () => createHmac('sha256', process.env.JWT_SECRET ?? '').update('telegram-webhook').digest('hex').slice(0, 48);

/** Short: a card's state holds 1 KB, and Cyrillic takes two bytes a letter. */
const WELCOME = [
  'Сюда придут запросы на покупку, предложения цены, ставки, сообщения, отзывы и вечерняя сводка — отвечайте прямо здесь.',
  '',
  'Магазин и покупки — /menu. Что присылать — /settings. Отключить — /stop.',
].join('\n');

const HELP = [
  '🏮 <b>Что умеет Ichiba</b>',
  '',
  '/menu — магазин и покупки',
  '/items — вещи · /deals — ждут ответа',
  '/purchases — мои покупки',
  '/stats — статистика · /settings — уведомления',
  '/status — аккаунты · /stop — отключить',
  '',
  'Фото, описание и удаление вещи — на сайте. Бот не просит данные карты и не шлёт чужих ссылок.',
].join('\n');

/** The notification bot: links a chat to an account, answers buttons under notifications, and keeps the webhook set. */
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
    private readonly requests: RequestsService,
    private readonly offers: OffersService,
    private readonly shop: TelegramShopService,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly admin?: AdminBotService,
    @Optional() private readonly widgets?: TelegramWidgetService,
    @Optional() private readonly swipe?: TelegramSwipeService,
  ) {
    // One typed input per chat: whichever side asked last gets the next message (a password never reaches the shop).
    if (admin) {
      shop.onSlot = (chatId) => admin.forget(chatId);
      admin.onAsk = async (chatId) => shop.clearSlot(Number(chatId));
    }
  }

  onApplicationBootstrap() {
    if (!botEnabled()) return;
    background(this.connect(), 'telegram setup');
  }

  onModuleDestroy() {
    this.polling = false;
  }

  private async connect() {
    // Name «Ichiba», descriptions and the «/» menu (profile.ts); never fails the setup.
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
      // The admin panel (/admin, its buttons, answers it is waiting for) when it has no bot of its own. Its own widgets
      // too: wants() takes a widget_query only for a message the panel itself sent (never judged by the query's data).
      if (this.admin && (await this.admin.wants(u))) return await this.admin.handle(u);
      // Every other widget tap is the shop widget's.
      // «Админка» on the shop menu's home (shown to the owner's admin account): the panel opens as if /admin was sent —
      // the panel itself checks the account, the owner's Telegram and asks for the password.
      if (u.widget_query?.data === 'A' && this.admin && u.widget_query.chat?.id === u.widget_query.from.id) {
        await tg('answerWidgetQuery', { widget_query_id: u.widget_query.id }).catch(() => undefined);
        return void (await this.admin.handle({ update_id: u.update_id, message: { message_id: 0, chat: u.widget_query.chat, from: u.widget_query.from, text: '/admin' } }));
      }
      if (u.widget_query) return void (await this.widgets?.query(u.widget_query));
      // Other buttons and commands drop the panel's pending question, except the password prompt: a password typed
      // after a tap on a shop button still goes to the panel (and out of the chat), never to the shop. /cancel drops all.
      if (from && this.admin?.enabled && !this.admin.dedicated && (u.callback_query || u.message?.text?.startsWith('/'))) {
        await this.admin.forget(from, { keepUnlock: !/^\/cancel(@\w+)?$/.test(u.message?.text?.trim() ?? '') });
      }
      if (u.message?.text) await this.onText(u.message);
      else if (u.message?.chat.type === 'private' && u.message.from?.id === u.message.chat.id) botInput(this.prisma, await linkedAccounts(this.prisma, String(u.message.chat.id)), 'BOT_MESSAGE_RECEIVED');
      else if (u.callback_query) await this.onButton(u.callback_query);
      else if (u.my_chat_member && u.my_chat_member.new_chat_member.status === 'kicked') await this.notifier.unlinkChat(String(u.my_chat_member.chat.id));
      // Added to a group or a channel: nothing of a shop belongs there, so the bot leaves at once.
      else if (u.my_chat_member && u.my_chat_member.chat.type !== 'private' && ['member', 'administrator'].includes(u.my_chat_member.new_chat_member.status)) {
        await tg('leaveChat', { chat_id: u.my_chat_member.chat.id }).catch(() => undefined);
      }
    } catch (e) {
      this.logger.warn(`update ${u.update_id}: ${(e as Error).message}`);
    }
  }

  /** Every reply is a card (cards.ts via notifier.send); plain text only where Telegram takes no widget. */
  private reply(chatId: number, html: string, keyboard: Keyboard = []) {
    return this.notifier.send(String(chatId), html, keyboard);
  }

  /** A short-lived answer (help, status, «отключено»): it replaces the chat's previous one instead of piling up. */
  private async notice(chatId: number, html: string, keyboard: Keyboard = []) {
    const key = `ichiba:tg:sys:${chatId}`;
    const prev = await this.redis.client?.get(key).catch(() => null);
    const msg = (await this.reply(chatId, html, keyboard)) as { message_id?: number } | null;
    if (prev) await tg('deleteMessage', { chat_id: chatId, message_id: Number(prev) }).catch(() => undefined);
    if (msg?.message_id) await this.redis.client?.set(key, String(msg.message_id), 'EX', 7 * 24 * 3600).catch(() => undefined);
  }

  /**
   * /start (or anything) from a Telegram not linked yet: who Ichiba is and how to get in — sign up right here, link
   * the account this Telegram already signs in with, or open the site.
   */
  private async welcomeGuest(m: TgMessage) {
    const tgId = String(m.from?.id ?? m.chat.id);
    const known = await this.prisma.user.findFirst({ where: { telegramId: tgId, deletedAt: null, blockedAt: null }, select: { username: true } });
    const links: Array<[string, string]> = (
      [
        ['🔑 Войти или зарегистрироваться на сайте', siteUrl('/?auth=1')],
        ['🔗 Подключить аккаунт с почтой', siteUrl('/settings#telegram')],
        ['📄 Политика обработки данных', siteUrl('/privacy')],
      ] as Array<[string, string | undefined]>
    ).filter((l): l is [string, string] => !!l[1]);
    const state: CardState = known
      ? {
          h: '🏮 Ichiba',
          x: [`Этот Telegram уже входит на ichiba как @${known.username}.`, 'Подключите его — запросы, предложения и магазин будут прямо здесь.'],
          c: [[`🔗 Подключить @${known.username}`, 'RL']],
          l: links,
        }
      : {
          h: '🏮 Ichiba',
          x: [
            'Маркетплейс одежды, обуви и аксессуаров в Беларуси: покупайте у брендов и продавайте своё.',
            'Аккаунт создаётся прямо здесь, через Telegram — без почты и пароля. На сайт входите кнопкой «Войти через Telegram».',
            'Создавая аккаунт, вы принимаете Политику обработки данных.',
          ],
          c: [['✨ Принимаю и создаю аккаунт', 'RC']],
          l: links,
        };
    const url = siteUrl('/telegram');
    return this.notice(m.chat.id, ['<b>Ichiba</b>', ...(state.x ?? []).map(h)].join('\n\n'), [
      ...(url ? [[{ text: 'Открыть Ichiba', web_app: { url } }]] : []),
      ...(state.c ?? []).map(([text, cmd]) => [{ text, callback_data: signed(m.chat.id, cmd) }]),
      ...links.map(([text, url]) => [{ text, url }]),
    ]);
  }

  private settingsButton(): Keyboard {
    const b = linkButton('⚙️ Настройки уведомлений', '/settings#telegram');
    return b.length ? [b] : [];
  }

  private async onText(m: TgMessage) {
    await this.onTextInner(m);
    // A tidy chat: the person's commands go once answered (a /start token with them); plain text stays.
    if (m.chat.type === 'private' && m.message_id && (m.text ?? '').trim().startsWith('/')) await tg('deleteMessage', { chat_id: m.chat.id, message_id: m.message_id }).catch(() => undefined);
  }

  private async onTextInner(m: TgMessage) {
    const chatId = String(m.chat.id);
    const text = (m.text ?? '').trim();
    const [rawCommand, arg] = text.split(/\s+/, 2);
    // «/menu@Ichiba_auth_bot» from the command list is the same command.
    const command = rawCommand.startsWith('/') ? rawCommand.split('@')[0].toLowerCase() : '';
    if (m.chat.type !== 'private' || m.from?.id !== m.chat.id) {
      if (command === '/start') await this.reply(m.chat.id, 'Бот ichiba работает только в личном чате.');
      return;
    }
    if (command === '/start' && arg) return this.claim(m, arg);
    if (command === '/stop') {
      const linked = await linkedAccounts(this.prisma, chatId);
      botInput(this.prisma, linked, 'BOT_COMMAND', '/stop');
      await this.shop.clearSlot(m.chat.id);
      if (!linked.length) return this.notice(m.chat.id, 'Этот чат не подключён ни к одному аккаунту ichiba.', this.settingsButton());
      return this.stopConfirm(m.chat.id, linked);
    }
    const accounts = await linkedAccounts(this.prisma, chatId);
    const known = ['/help','/cancel','/status','/menu','/start','/app','/items','/deals','/purchases','/stats','/settings','/list'];
    botInput(this.prisma, accounts, command ? 'BOT_COMMAND' : 'BOT_MESSAGE_RECEIVED', known.includes(command) ? command : undefined);
    if (command === '/help') {
      return this.notice(m.chat.id, HELP, accounts.length ? accounts.map(a => linkButton(accounts.length === 1 ? '✨ Мой магазин' : '@' + a.username, '/u/' + encodeURIComponent(a.username))) : this.settingsButton());
    }
    const url = siteUrl('/telegram');
    if (command === '/app' && url) return this.notice(m.chat.id, 'Откройте Ichiba в Telegram.', [[{text: 'Открыть Ichiba', web_app: {url}}]]);
    if (!accounts.length) return this.welcomeGuest(m);
    const ctx: Ctx = { chatId: m.chat.id, accounts };
    if (command === '/cancel') {
      await this.shop.clearSlot(m.chat.id);
      return this.notice(m.chat.id, 'Отменено.', accounts.map(a => linkButton(accounts.length === 1 ? '✨ Мой магазин' : '@' + a.username, '/u/' + encodeURIComponent(a.username))));
    }
    if (command) await this.shop.clearSlot(m.chat.id);
    if (command === '/status') {
      return this.notice(m.chat.id, `🏮 <b>Подключено:</b> ${accounts.map((a) => `@${a.username}`).join(', ')}\n\n${WELCOME}`, this.settingsButton());
    }
    const screen = ({ '/items': 'l', '/deals': 'd', '/purchases': 'b', '/stats': 't', '/settings': 'n' } as Record<string, 'l' | 'd' | 'b' | 't' | 'n' | undefined>)[command];
    if (command) {
      // Telegram takes no widget (it was switched off): the same screens as the classic buttons, not one menu for
      // every command. Several shops in one Telegram: the picker first, as «Мой магазин» does.
      const acc = accounts.length === 1 ? accounts[0].id : null;
      const classic = acc && screen ? ({ l: `l:${acc}:a:0`, d: `q:${acc}`, b: `B:${acc}`, t: `t:${acc}`, n: `n:${acc}` } as Record<string, string>)[screen] : null;
      if (classic && (await this.shop.button(ctx, classic))) return;
      return this.shop.accounts(ctx);
    }
    if (await this.shop.typed(ctx, text)) return;
    return this.shop.accounts(ctx);
  }

  /** /start <token> from the settings button: this chat now gets that account's notifications and may manage it. */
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
    return this.reply(m.chat.id, `🏮 <b>Готово! Аккаунт @${h(user.username)} подключён</b>\n\n${WELCOME}`, this.settingsButton()).then(async () => {
      // …and the shop itself, as the interactive card.
      await this.reply(m.chat.id, 'Ваш магазин:', [linkButton('Открыть магазин', '/u/' + encodeURIComponent(user.username))]);
    });
  }

  /** «/stop» asks first: all shops or just one — nothing is unlinked until «Да, отключить». */
  private stopConfirm(chatId: number, accounts: Ctx['accounts']) {
    const kb: Keyboard = [
      [{ text: 'Да, отключить', style: 'danger', callback_data: signed(chatId, 'stop:y') }],
      ...(accounts.length > 1 ? [[{ text: 'Только один магазин…', callback_data: signed(chatId, 'stop:l') }]] : []),
      [{ text: '← Нет', callback_data: signed(chatId, 'stop:n') }],
    ];
    return this.notice(chatId, 'Отключить все магазины от этого Telegram?', kb);
  }

  private stopPick(chatId: number, accounts: Ctx['accounts']) {
    const kb: Keyboard = [
      ...accounts.map((a) => [{ text: `@${a.username}`, callback_data: signed(chatId, `stop:o:${a.id}`) }]),
      [{ text: '← Назад', callback_data: signed(chatId, 'stop:') }],
    ];
    return this.notice(chatId, '🏮 Отключить один магазин от этого Telegram?\n\nВыберите магазин:', kb);
  }

  private async onStop(ctx: Ctx, data: string, answer: (text?: string, alert?: boolean) => Promise<unknown>) {
    const chatId = ctx.chatId;
    if (data === 'stop:n') {
      await answer();
      return this.shop.accounts(ctx);
    }
    if (data === 'stop:y') {
      await answer();
      await this.shop.clearSlot(chatId);
      botInput(this.prisma, ctx.accounts, 'BOT_COMMAND', '/stop');
      const { count } = await this.notifier.unlinkChat(String(chatId));
      return this.notice(
        chatId,
        count ? '🔕 Бот отключён от всех аккаунтов: уведомлений не будет, управлять вещами отсюда нельзя. Подключить снова можно в настройках на сайте.' : 'Этот чат не подключён ни к одному аккаунту ichiba.',
        this.settingsButton(),
      );
    }
    if (data === 'stop:') {
      await answer();
      return this.stopConfirm(chatId, ctx.accounts);
    }
    if (data === 'stop:l') {
      await answer();
      return ctx.accounts.length > 1 ? this.stopPick(chatId, ctx.accounts) : this.stopConfirm(chatId, ctx.accounts);
    }
    const one = /^stop:o:([0-9a-f-]{36})$/.exec(data);
    if (one) {
      const acc = ctx.accounts.find((a) => a.id === one[1]);
      if (!acc) return answer('Кнопка устарела — откройте /menu', true);
      await answer();
      return this.shop.unlink(ctx, acc.id);
    }
    return answer();
  }

  private async onButton(q: NonNullable<TgUpdate['callback_query']>) {
    const answer = (text = '', alert = false) => tg('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: alert }).catch(() => undefined);
    if (!q.message || q.message.chat.type !== 'private' || q.message.chat.id !== q.from.id) return answer();
    const chatId = q.message.chat.id;
    const data = verified(chatId, q.data) ?? (LEGACY.test(q.data ?? '') ? q.data! : null);
    if (!data) return answer('Кнопка устарела — откройте /menu', true);
    if (data === 'done') return answer();

    const accounts = await linkedAccounts(this.prisma, String(chatId));
    if ((data === 'RC' || data === 'RL') && this.widgets) {
      await answer();
      const result = accounts.length ? 'Telegram уже подключён.' : await this.widgets.signUp(chatId, q.from, data === 'RC');
      await this.reply(chatId, h(result));
      return this.shop.accounts({chatId, accounts: await linkedAccounts(this.prisma, String(chatId))});
    }
    if (!accounts.length) return answer('Этот Telegram не подключён к магазину. Подключите его в настройках на сайте.', true);
    botInput(this.prisma, accounts, 'BOT_CALLBACK', data.split(':')[0], accounts.find(a => data.split(':').includes(a.id))?.id);
    const ctx: Ctx = { chatId, messageId: q.message.message_id, hasPhoto: !!q.message.photo?.length, accounts };
    try {
      if (data.startsWith('stop:')) return void (await this.onStop(ctx, data, answer));
      const chatReply = /^cr:([0-9a-f-]{36})$/.exec(data);
      if (chatReply) {
        await answer();
        return this.shop.askChatReply(ctx, chatReply[1]);
      }
      const deal = DEAL.exec(data);
      const card = /^W(?::([0-9a-f-]{36}))?$/.exec(data);
      // «Подбор»: the buttons under the swipe photo.
      if (data.startsWith('swipe:') && this.swipe && accounts.some(a => a.id === data.slice(6))) {
        await answer();
        return this.swipe.open(chatId, data.slice(6));
      }
      if (data.startsWith('sw:') && this.swipe) return void (await this.swipe.button(chatId, accounts.map((a) => a.id), data, (t) => answer(t)));
      if (deal) await this.onDeal(q, ctx, deal[1] as 'rq' | 'of', deal[2], deal[3], answer);
      // «✨ Мой магазин» anywhere: the interactive card (at an item for «Открыть вещь»), else the classic menu.
      else if (card) {
        await answer();
        if (card[1]) await this.shop.button(ctx, `+v:${card[1]}`);
        else await this.reply(chatId, 'Ваш магазин:', accounts.map(a => linkButton('@' + a.username, '/u/' + encodeURIComponent(a.username))));
      }
      // A button of the retired classic menu (an old message): the card menu instead.
      else {
        await answer();
        await this.shop.button(ctx, data);
      }
    } catch (e) {
      this.logger.warn(`button ${data.split(':')[0]}: ${(e as Error).message}`);
      await answer(e instanceof HttpException ? 'Не получилось — попробуйте на сайте' : 'Что-то пошло не так — попробуйте ещё раз', true);
    }
  }

  /**
   * «Принять / Отклонить» under a buy request or an offer. Declining asks once more; the account is the one this chat
   * is linked to that owns the deal, and the services check the rest exactly as for the buttons on the site.
   */
  private async onDeal(
    q: NonNullable<TgUpdate['callback_query']>,
    ctx: Ctx,
    kind: 'rq' | 'of',
    step: string,
    id: string,
    answer: (text?: string, alert?: boolean) => Promise<unknown>,
  ) {
    const setKeyboard = (keyboard: Keyboard) =>
      tg('editMessageReplyMarkup', { chat_id: ctx.chatId, message_id: ctx.messageId, reply_markup: { inline_keyboard: keyboard } }).catch(() => undefined);
    const offerRow =
      kind === 'of'
        ? await this.prisma.offer.findUnique({
            where: { id },
            select: { sellerId: true, buyerId: true, listingId: true, from: true, amount: true, listing: { select: { title: true, price: true } }, buyer: { select: { username: true } }, seller: { select: { username: true } } },
          })
        : null;
    const target =
      kind === 'rq'
        ? await this.prisma.buyRequest.findUnique({ where: { id }, select: { sellerId: true } }).then((r) => (r ? { ids: [r.sellerId], listingId: null as string | null } : null))
        : offerRow && { ids: [offerRow.sellerId, offerRow.buyerId], listingId: offerRow.listingId };
    const actor = ctx.accounts.find((u) => target?.ids.includes(u.id));
    if (!actor) return answer('Этот Telegram не подключён к аккаунту, которому адресовано уведомление', true);

    const sign = (data: string) => signed(ctx.chatId, data);
    // «Назад» under a counter-offer shows the buyer's card, not the seller's «Предложение цены».
    const original =
      kind === 'rq'
        ? notificationKeyboard('request_new', { requestId: id }, ctx.chatId)
        : notificationKeyboard(offerRow?.from === 'SELLER' ? 'offer_countered' : 'offer_new', { offerId: id, listingId: target!.listingId }, ctx.chatId);
    const what = kind === 'rq' ? 'запрос' : 'предложение';
    // Seller actions on an accepted request: handover (with a confirm) and a tracking number typed as text.
    if (kind === 'rq' && (step === 'h' || step === 'H' || step === 't' || step === 'c')) {
      if (step === 'h') return (await answer(), this.shop.sellerConfirmHandover(ctx, id));
      if (step === 't') return (await answer(), this.shop.askTracking(ctx, id));
      if (step === 'c') return (await answer(), this.shop.sellerRequestCard(ctx, id));
      try {
        await this.requests.handedOver(actor.id, id);
        this.logger.log(`chat ${ctx.chatId} account ${actor.id}: handed over ${id}`);
        await answer('Передано!');
        return this.shop.sellerRequestCard(ctx, id);
      } catch (e) {
        if (!(e instanceof HttpException)) throw e;
        const body = e.getResponse() as { message?: string } | string;
        return answer(`⚠️ ${typeof body === 'string' ? body : (body.message ?? 'Не получилось')}`, true);
      }
    }
    if (step === 'd') {
      await setKeyboard([[{ text: `Да, отклонить ${what}`, style: 'danger', callback_data: sign(`${kind}:D:${id}`) }], [{ text: '← Назад', callback_data: sign(`${kind}:b:${id}`) }]]);
      return answer();
    }
    const editCard = async (text: string, keyboard: Keyboard) => {
      const markup = { inline_keyboard: keyboard };
      try {
        await tg('editMessageText', { chat_id: ctx.chatId, message_id: ctx.messageId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: markup });
      } catch {
        await tg('editMessageCaption', { chat_id: ctx.chatId, message_id: ctx.messageId, caption: text, parse_mode: 'HTML', reply_markup: markup }).catch(() => undefined);
      }
    };
    if (step === 'b') {
      let text: string | null = null;
      if (kind === 'rq') {
        const r = await this.prisma.buyRequest.findUnique({
          where: { id },
          select: { sellerId: true, priceTotal: true, buyer: { select: { id: true, username: true } }, items: { select: { listingId: true, listing: { select: { title: true } } } } },
        });
        if (r && target?.ids.includes(r.sellerId)) {
          const more = r.items.length > 1 ? ` и ещё ${r.items.length - 1}` : '';
          text = notificationMessage('request_new', {
            requestId: id,
            title: `${r.items[0]?.listing.title ?? ''}${more}`,
            price: r.priceTotal,
            buyer: r.buyer.username,
            ...(await buyerPayloadFor(this.prisma, r.buyer.id)),
          });
        }
      } else if (offerRow) {
        const p =
          offerRow.from === 'SELLER'
            ? { offerId: id, listingId: target!.listingId, title: offerRow.listing.title, amount: offerRow.amount, by: offerRow.seller.username }
            : { offerId: id, listingId: target!.listingId, title: offerRow.listing.title, amount: offerRow.amount, price: offerRow.listing.price, buyer: offerRow.buyer.username };
        text = notificationMessage(offerRow.from === 'SELLER' ? 'offer_countered' : 'offer_new', p);
      }
      if (text) await editCard(text, original);
      else await setKeyboard(original);
      return answer();
    }

    const dealLink = (requestId?: string) => linkButton('Открыть сделку', requestId ? `/deals/${requestId}` : kind === 'rq' ? `/deals/${id}` : '/sales');
    const done = { text: '', callback_data: sign('done') };
    try {
      // A high-value accept asks once more, right on the card; old one-tap buttons keep working for small sums.
      if (step === 'a') {
        let question: string | null = null;
        if (kind === 'rq') {
          const r = await this.prisma.buyRequest.findUnique({
            where: { id },
            select: { priceTotal: true, buyer: { select: { username: true } }, items: { select: { listing: { select: { title: true, price: true } } } } },
          });
          if (r && (r.priceTotal >= CONFIRM_ACCEPT_FROM || r.priceTotal < r.items.reduce((s, i) => s + (i.listing.price ?? 0), 0))) {
            const more = r.items.length > 1 ? ` и ещё ${r.items.length - 1}` : '';
            question = `Принять запрос @${h(r.buyer.username)} на «${h(r.items[0]?.listing.title ?? '')}${more}» за ${r.priceTotal.toLocaleString('ru-RU')} BYN?`;
          }
        } else if (offerRow && (offerRow.amount >= CONFIRM_ACCEPT_FROM || offerRow.amount < (offerRow.listing.price ?? 0))) {
          const nick = offerRow.from === 'SELLER' ? offerRow.seller.username : offerRow.buyer.username;
          question = `Принять предложение @${h(nick)} на «${h(offerRow.listing.title)}» за ${offerRow.amount.toLocaleString('ru-RU')} BYN?`;
        }
        if (question) {
          const keyboard: Keyboard = [
            [{ text: '✅ Да, принять', style: 'success', callback_data: sign(`${kind}:A:${id}`) }],
            [{ text: '← Назад', callback_data: sign(`${kind}:b:${id}`) }],
          ];
          await editCard(question, keyboard);
          return answer();
        }
      }
      if (step === 'a' || step === 'A') {
        const requestId = kind === 'rq' ? (await this.requests.accept(actor.id, id), id) : (await this.offers.accept(actor.id, id)).requestId;
        this.logger.log(`chat ${ctx.chatId} account ${actor.id}: accepted ${what} ${id}`);
        if (kind === 'rq') await this.shop.sellerRequestCard(ctx, id);
        else await setKeyboard([[{ ...done, text: '✅ Предложение принято' }], dealLink(requestId)].filter((r) => r.length));
        return answer(kind === 'rq' ? 'Принято! Договоритесь с покупателем о передаче' : 'Принято! Сделка открыта');
      }
      if (kind === 'rq') await this.requests.decline(actor.id, id, null);
      else await this.offers.decline(actor.id, id);
      this.logger.log(`chat ${ctx.chatId} account ${actor.id}: declined ${what} ${id}`);
      await setKeyboard([[{ ...done, text: kind === 'rq' ? '✖️ Запрос отклонён' : '✖️ Предложение отклонено' }]]);
      return answer('Отклонено');
    } catch (e) {
      if (!(e instanceof HttpException)) throw e;
      const body = e.getResponse() as { message?: string } | string;
      // Already answered on the site, expired, or no longer allowed: the buttons go, a link to the deal stays.
      const open = linkButton('Открыть на ichiba', kind === 'rq' ? `/deals/${id}` : '/sales');
      await setKeyboard(open.length ? [open] : []);
      return answer(typeof body === 'string' ? body : (body.message ?? 'Не получилось'), true);
    }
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
