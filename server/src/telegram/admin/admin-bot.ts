import { auditCommand, command, retiredAuditCommand } from '../../activity/commands.js';
import { adminChat } from '../../activity/messages.js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Body, Controller, Headers, HttpCode, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, Post } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../auth/auth.guard.js';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { background } from '../../common/background.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.js';
import { botToken, TelegramError, tgAs, type TgMessage, type TgUpdate, type TgUser } from '../bot-api.js';
import { verified } from '../callbacks.js';
import { ADMIN_COMMANDS, adminChatCommands } from '../profile.js';
import { allowlisted, IDLE_MS, LOCKOUT_MS, lockedOutFor, MAX_FAILS, sessionMs, stateOf, unlocked, patchTgAdmin } from './access.js';
import { AdminApi, AdminApiError, type Admin } from './api.js';
import type { Ctx, Routes } from './ctx.js';
import { Panel } from './panel.js';
import { ROUTES } from './routes.js';
import { notifyRoutes } from './notify.js';
import { AdminStore, type ChatState } from './store.js';
import { ask, btn, go, h, int, menu, screen, str, type Go, type Result, type Screen } from './ui.js';
import { ADMIN_WIDGET_HTML } from './widget-html.js';
import { split, toModel } from './widget-model.js';

/** A tap in the panel widget (Bot API 10.4 `widget_query`); kept here so bot-api.ts stays the shop bot's. */
export interface WidgetQuery {
  id: string;
  from: TgUser;
  chat?: { id: number; type: string };
  message_id?: number;
  data?: string;
}
type Update = TgUpdate & { widget_query?: WidgetQuery };
type Mode = 'widget' | 'panel';

interface Account extends Admin {
  chat: string;
  /** The panel's PIN: only its bcrypt hash, set on the site (POST /admin/pin); the account password never enters the chat. */
  pinHash: string | null;
  tgAdmin: unknown;
}

const dedicated = () => !!process.env.TELEGRAM_ADMIN_BOT_TOKEN;
/** The panel inside the shared notification bot: development only, off unless explicitly asked for (item 6). */
const shared = () => process.env.TELEGRAM_ADMIN_SHARED === 'true';
const token = () => process.env.TELEGRAM_ADMIN_BOT_TOKEN || botToken();
const webhookSecret = () => createHmac('sha256', process.env.JWT_SECRET ?? '').update('telegram-admin-webhook').digest('hex').slice(0, 48);
const webhookUrl = () =>
  process.env.TELEGRAM_ADMIN_WEBHOOK_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}/telegram/admin-webhook` : null);

/**
 * Dangerous actions (item 4 of the hardening): each asks for the PIN again right before it runs, even inside an open
 * session. The keys are the routes an admin reaches by button (the entry of the action); the confirmation goes
 * through the pin.check hop, and `pinOk: true` travels with the action's own parameters afterwards, so its typed
 * answer (a reason, a field value) never mixes with the PIN. The map also knows where each action's screen lives, so
 * «Отмена» returns the admin to where they were. Viewing screens and paging never ask for the PIN.
 */
const DANGEROUS: Record<string, (p: Record<string, unknown>) => Go> = {
  'user.block': (p) => go('user', { id: p.id, tab: p.tab, q: p.q, page: p.page }),
  'user.hide': (p) => go('user', { id: p.id, tab: p.tab, q: p.q, page: p.page }),
  'user.field': (p) => go('user', { id: p.id, tab: p.tab, q: p.q, page: p.page }),
  'user.revoke': (p) => go('user', { id: p.id, tab: p.tab, q: p.q, page: p.page }),
  'listing.block': (p) => go('listing', { id: p.id, tab: p.tab, q: p.q, page: p.page }),
  'listing.unblock': (p) => go('listing', { id: p.id, tab: p.tab, q: p.q, page: p.page }),
  'disputes.act': (p) => go('disputes', { tab: p.tab, i: p.i }),
  'brands.revoke': (p) => go('brands', { tab: p.tab, i: p.i }),
  'imports.tg': () => go('imports'),
  'imports.shop': () => go('imports'),
  'articles.publish': (p) => go('articles', { tab: p.tab, i: p.i }),
  'articles.reject': (p) => go('articles', { tab: p.tab, i: p.i }),
  'reports.act': (p) => go('reports', { tab: p.tab, i: p.i }),
  'reviewdisputes.close': (p) => go('reviewdisputes', { tab: p.tab, i: p.i }),
};
/** Wrong PIN confirmations per action before it is called off (the shared lockout counter runs alongside). */
const PIN_CONFIRM_TRIES = 3;
/** The confirmation prompt shared by every dangerous action. */
const PIN_ASK = '🔐 <b>Подтвердите PIN</b>\n\nОпасное действие: подтвердите PIN админ-бота. Сообщение с ним сразу удалится из чата.';

/**
 * The admin panel in Telegram, in its own bot (TELEGRAM_ADMIN_BOT_TOKEN — required). Who gets in, checked on every
 * single update:
 *  1. a private chat, written by the Telegram account itself;
 *  2. that Telegram's numeric id is in TELEGRAM_ADMIN_IDS (required, an empty list closes the panel for everyone);
 *  3. the Telegram is linked (settings → Telegram) to an account with role ADMIN, not blocked or deleted — read
 *     from the database each time, so a role taken away closes the bot at once;
 *  4. the account's 6-digit PIN typed in the bot (deleted from the chat at once), set on the site with the account's
 *     password (Админка → Безопасность → PIN для бота; the site password itself is never typed in the chat); good for
 *     TELEGRAM_ADMIN_SESSION_HOURS (2 by default, 1–12) and only while the account's sessionVersion is the same (a
 *     password reset or a block ends it); five wrong PINs lock the bot for 15 minutes; every unlock and failure goes
 *     to the moderation log. Dangerous actions ask for the PIN again.
 * Then every action is a request to the server's own /admin API (api.ts) with the same guards as the site.
 */
@Injectable()
export class AdminBotService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('AdminBot');
  readonly store: AdminStore;
  readonly panel: Panel;
  private readonly api: AdminApi;
  private readonly routes: Routes;
  private polling = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    jwt: JwtService,
  ) {
    this.store = new AdminStore(redis);
    this.api = new AdminApi(jwt);
    this.panel = new Panel((m, p) => this.call(m, p), this.store);
    this.routes = { ...ROUTES, ...notifyRoutes(prisma) };
  }

  get enabled() {
    // Production runs the panel in its own bot; the shared-bot mode is an explicit development fallback.
    return dedicated() || (shared() && !!botToken());
  }
  get dedicated() {
    return dedicated();
  }

  call(method: string, params: Record<string, unknown>) {
    return tgAs(token(), method, params);
  }

  onApplicationBootstrap() {
    if (!this.enabled) {
      this.logger.warn('TELEGRAM_ADMIN_BOT_TOKEN не задан — админ-панель в Telegram не запущена.');
      return;
    }
    if (!this.redis.client) {
      this.logger.warn('Redis недоступен (REDIS_URL не задан): состояния экранов, маршруты кнопок и счётчики попыток не переживут перезапуск — админ-панель не запущена.');
      return;
    }
    // Fail closed and say so: without an id allowlist the panel opens for nobody (access.ts allowlisted).
    const ids = (process.env.TELEGRAM_ADMIN_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!ids.length) this.logger.warn('TELEGRAM_ADMIN_IDS не задан или пуст — админка в Telegram закрыта для всех. Укажите числовые Telegram id администраторов через запятую.');
    if (!dedicated()) this.logger.warn('Админ-панель работает внутри общего бота (TELEGRAM_ADMIN_SHARED=true) — этот режим только для разработки.');
    background(this.connect(), 'admin bot setup');
  }
  onModuleDestroy() {
    this.polling = false;
  }

  private async connect() {
    const commands = ADMIN_COMMANDS;
    if (dedicated()) {
      await this.call('setMyCommands', { commands });
      const url = webhookUrl();
      if (url) {
        await this.call('setWebhook', { url, secret_token: webhookSecret(), allowed_updates: ['message', 'callback_query'] });
        this.logger.log(`admin bot webhook: ${url}`);
      } else if (process.env.TELEGRAM_ADMIN_POLLING === 'true') {
        await this.call('deleteWebhook', {});
        this.polling = true;
        void this.poll();
      }
      return;
    }
    // Inside the notification bot (development only, see connect() above): /admin shows up only in admins' chats.
    const admins = await this.prisma.user.findMany({ where: { role: 'ADMIN', tgChatId: { not: null }, blockedAt: null, deletedAt: null }, select: { tgChatId: true, tgUsername: true } });
    // /admin is listed only where it opens: a Telegram id from TELEGRAM_ADMIN_IDS (access.ts allowlisted).
    for (const a of admins.filter((x) => allowlisted(x.tgChatId ?? ''))) {
      await this.call('setMyCommands', {
        scope: { type: 'chat', chat_id: a.tgChatId },
        // This list replaces the default one in an admin's chat, so the shop commands stay in it (profile.ts).
        commands: adminChatCommands(),
      }).catch(() => undefined);
    }
  }

  private async poll() {
    let offset = 0;
    while (this.polling) {
      try {
        const updates = (await tgAs(token(), 'getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] }, 35_000)) as TgUpdate[];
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

  /** For the notification bot: is this update the admin panel's? (Never when the panel has a bot of its own.) */
  async wants(u: TgUpdate) {
    if (dedicated()) return false;
    const w = (u as Update).widget_query;
    if (w) return this.ownsWidget(w);
    const q = u.callback_query;
    if (q?.message && verified(q.message.chat.id, q.data)?.startsWith('ad:')) return true;
    const m = u.message;
    if (!m?.text || m.chat.type !== 'private') return false;
    const text = m.text.trim();
    // Of commands, only its own: /start <token> (linking), /menu and the rest stay with the shop bot.
    if (/^\/(review_disputes|review_close)\b/.test(text)) return !!(await this.account(m.from));
    if (auditCommand.test(text) || retiredAuditCommand.test(text)) return true;
    if (text.startsWith('/')) return /^\/(admin|lock)(@\w+)?$/.test(text) && !!(await this.account(m.from));
    return !!(await this.store.state(String(m.chat.id))).ask;
  }

  /** The chat went on with the shop bot: a question the admin panel was waiting on no longer catches its text. */
  async forget(chatId: number | string, opts: { keepUnlock?: boolean } = {}) {
    const s = await this.store.state(String(chatId));
    if (!s.ask || (opts.keepUnlock && s.ask.then.r === 'unlock')) return;
    await this.store.saveState(String(chatId), { ...s, ask: undefined });
  }

  /** Set by the shared bot: when the panel asks for text, the shop's own pending input is dropped. */
  onAsk?: (chatId: string) => Promise<unknown>;

  private async account(from: { id: number; username?: string } | undefined): Promise<Account | null> {
    const tgUserId = from?.id;
    // The id allowlist decides first (an empty list closes the panel for everyone); the username is never a gate.
    if (!tgUserId || !allowlisted(tgUserId)) return null;
    const u = await this.prisma.user.findFirst({
      where: { tgChatId: String(tgUserId), role: 'ADMIN', blockedAt: null, deletedAt: null },
      select: { id: true, username: true, sessionVersion: true, tgSessionVersion: true, tgAdmin: true },
    });
    // A link made before the account's last password reset / block / «выйти везде» is void (notifier.ts linkedAccounts).
    if (!u || u.tgSessionVersion !== u.sessionVersion) return null;
    const { tgSessionVersion: _, ...rest } = u;
    return { ...rest, role: 'ADMIN', chat: String(tgUserId), pinHash: stateOf(u.tgAdmin).pin?.hash ?? null };
  }

  private saveTg(userId: string, key: 'session' | 'failed', value: unknown) {
    return patchTgAdmin(this.prisma, userId, key, value);
  }

  /** Every action pushes the idle deadline out; after IDLE_MS of silence the panel is locked again (item 3). */
  private touch(account: Account) {
    return patchTgAdmin(this.prisma, account.id, 'session', { idle: new Date(Date.now() + IDLE_MS).toISOString() }, true);
  }
  private audit(userId: string, action: string, reason: string | null = null) {
    return this.prisma.moderationAction.create({ data: { moderatorId: userId, targetType: 'USER', targetId: userId, action, reason } }).catch(() => undefined);
  }

  // ---------- updates ----------

  /** The dedicated bot's own replay guard and rate limit (in the shared bot, TelegramBotService does both). */
  async handleOnce(u: TgUpdate) {
    const from = u.message?.from?.id ?? u.callback_query?.from.id ?? (u as Update).widget_query?.from.id ?? 0;
    const minute = Math.floor(Date.now() / 60_000);
    const fresh = await this.store.once(`upd:${u.update_id}`, 24 * 3600);
    const n = await this.store.count(`rate:${from}:${minute}`, 70);
    if (!fresh || n > 40) return;
    return this.handle(u);
  }

  async handle(u: TgUpdate) {
    const w = (u as Update).widget_query;
    if (w) return this.handleWidget(w).catch((e: Error) => this.logger.warn(`widget ${w.id}: ${e.message}`));
    try {
      const cq = u.callback_query;
      const m = u.message;
      const from = cq?.from ?? m?.from;
      const chat = cq?.message?.chat ?? m?.chat;
      if (!from || !chat) return;
      // Only a private chat, written by the account itself — never a group, a channel or a forwarded button.
      if (chat.type !== 'private' || chat.id !== from.id) {
        if (cq) await this.call('answerCallbackQuery', { callback_query_id: cq.id });
        return;
      }
      const chatId = String(chat.id);
      if (m?.text && auditCommand.test(m.text) && !adminChat(chatId, String(from.id), chat.type)) return;
      const account = await this.account(from);
      if (!account) {
        await this.store.saveState(chatId, {});
        if (cq) await this.call('answerCallbackQuery', { callback_query_id: cq.id, text: 'Нет доступа', show_alert: true });
        else if (dedicated()) await this.call('sendMessage', { chat_id: chatId, text: 'Этот бот только для администраторов ichiba.' });
        return;
      }
      const state = await this.store.state(chatId);
      if (unlocked(stateOf(account.tgAdmin), account.sessionVersion, chatId)) background(this.touch(account), 'tg admin idle');
      if (cq) await this.onButton(account, chatId, cq, state);
      else if (m) await this.onMessage(account, chatId, m, state);
    } catch (e) {
      this.logger.warn(`update ${u.update_id}: ${(e as Error).message}`);
    }
  }

  private lockAsk() {
    return ask(
      '🔐 <b>Админка ichiba</b>\n\nВведите PIN админ-бота — шесть цифр, задаются на сайте: Админка → Безопасность → PIN для бота. Сообщение с PIN сразу удалится из чата.',
      go('unlock'),
      go('unlock'),
      { secret: true },
    );
  }

  /** The closed-panel screen: the PIN prompt when one is set, otherwise the way to set it — nothing else opens. */
  private lockScreen(account: Account) {
    return account.pinHash ? this.lockAsk() : screen('🔐 PIN не задан. Задайте его на сайте: Админка → Безопасность → PIN для бота.', [[menu()]]);
  }

  private async onMessage(account: Account, chatId: string, m: TgMessage, state: ChatState) {
    const text = (m.text ?? '').trim();
    const pending = state.ask;
    // Nothing the admin types stays in the chat (item 5): the panel is the one message that remains. A closed or
    // expired session deletes even a lost question's context — the PIN screen comes back below regardless.
    await this.call('deleteMessage', { chat_id: chatId, message_id: m.message_id }).catch(() => undefined);
    const s = stateOf(account.tgAdmin);
    const mode: Mode = 'panel';

    if (/^\/lock(@\w+)?$/.test(text)) return this.lock(account, chatId, state, mode, true);
    if (pending?.then.r === 'unlock' && !text.startsWith('/')) return this.unlock(account, chatId, text, state, mode);
    if (!unlocked(s, account.sessionVersion, chatId)) return this.present(account, chatId, this.lockScreen(account), { ...state, ask: undefined }, { fresh: !pending, mode });
    // Споры об отзывах переехали в экран (item 14): старые команды отвечают мягко.
    if (/^\/(review_disputes|review_close)\b/.test(text)) {
      await this.call('sendMessage', { chat_id: chatId, text: 'Команда убрана. Откройте /admin → Споры об отзывах.' });
      return;
    }
    // Убранные команды журнала (item 11): старое сообщение в чате отвечает мягко и ничего не переключает.
    if (retiredAuditCommand.test(text)) {
      await this.call('sendMessage', { chat_id: chatId, text: 'Команда убрана. Настройки: Админка → Уведомления.' });
      return;
    }
    if (auditCommand.test(text) && !adminChat(chatId, String(m.from?.id), m.chat.type)) {
      // Журнальные команды работают только в чате админа (item 19): в остальных — отказ и главный экран.
      await this.call('sendMessage', { chat_id: chatId, text: 'Нет доступа к журналу' });
      return this.present(account, chatId, await this.run(account, go('home')), { ...state, ask: undefined }, { fresh: true, mode });
    }
    if (auditCommand.test(text) && adminChat(chatId, String(m.from?.id), m.chat.type)) {
      const response = await command(this.prisma, chatId, text);
      let page = '';
      for (const line of response.split('\n')) {
        if ((page + line).length > 3900) { await this.call('sendMessage', {chat_id:chatId,text:page}); page=''; }
        page += line+'\n';
      }
      if (page) await this.call('sendMessage',{chat_id:chatId,text:page});
      return;
    }
    if (pending && !text.startsWith('/')) {
      if (!text) return this.present(account, chatId, { kind: 'ask', ...pending }, state, { note: '⚠️ Нужен текст.\n\n', mode });
      const then: Go = { r: pending.then.r, p: { ...pending.then.p, input: text.slice(0, 6000) } };
      return this.present(account, chatId, await this.run(account, then, { ...pending, kind: 'ask' }), { ...state, ask: undefined }, { mode, route: then });
    }
    // /admin, /start or anything else: the main screen. A command draws a fresh panel at the bottom of the chat;
    // a stray note just replaces the panel in place (it was deleted, nothing else in the chat moved).
    return this.present(account, chatId, await this.run(account, go('home')), { ...state, ask: undefined }, { fresh: /^\/(admin|start)\b/.test(text), mode, route: go('home') });
  }

  private async onButton(account: Account, chatId: string, cq: NonNullable<TgUpdate['callback_query']>, state: ChatState) {
    const answer = (text = '', alert = false) => this.call('answerCallbackQuery', { callback_query_id: cq.id, text: text.slice(0, 190), show_alert: alert }).catch(() => undefined);
    // «Текстовая версия» sits under the widget: the text panel then opens below it, as a message of its own.
    const underWidget = !!state.widget && cq.message?.message_id === state.widget.mid;
    // «Отмена» / «Пропустить» under a widget-mode question: the answer goes back into the widget.
    const fromPrompt = !!state.prompt && cq.message?.message_id === state.prompt;
    const panelState: ChatState = { ...state, panel: underWidget ? state.panel : (cq.message?.message_id ?? state.panel), ask: undefined };
    const s = stateOf(account.tgAdmin);
    if (!unlocked(s, account.sessionVersion, chatId)) {
      await answer('Админка закрыта — введите PIN');
      return this.present(account, chatId, this.lockScreen(account), panelState, { mode: 'panel' });
    }
    const route = await this.store.route(chatId, verified(chatId, cq.data) ?? '');
    if (!route) {
      await answer('Кнопка устарела — открываю меню');
      return this.present(account, chatId, await this.run(account, go('home')), panelState, { mode: 'panel' });
    }
    if (route.r === 'lock') {
      await answer('🔒 Админка закрыта');
      return this.lock(account, chatId, panelState, 'panel', false);
    }
    const target = route.r === 'widget' || route.r === 'classic' ? go('home') : route;
    const result = await this.run(account, target);
    if (result.kind === 'toast' && result.error) return answer(result.text, true);
    if (result.kind === 'toast') await answer(result.text, result.alert);
    else await answer();
    if (fromPrompt) return this.present(account, chatId, result, { ...state, ask: undefined }, { skipToast: true, mode: 'panel', route: target });
    return this.present(account, chatId, result, panelState, { skipToast: true, mode: 'panel', fresh: underWidget });
  }

  // ---------- the widget ----------

  /** Whether a widget query comes from the panel widget this bot drew in that chat (never decided by its data). */
  async ownsWidget(q: WidgetQuery) {
    if (!q.chat || q.chat.type !== 'private' || q.chat.id !== q.from.id || !q.message_id) return false;
    return (await this.store.state(String(q.chat.id))).widget?.mid === q.message_id;
  }

  /**
   * A tap in the widget: `b<rev>.<n>` a button of the screen drawn at revision rev, `r<rev>` refresh, `f<rev>` the
   * screen's full text as a message. Same gates as a button: owner, linked ADMIN account, unlocked in this chat.
   * Answered within the 15 seconds Telegram allows; the new screen arrives as the widget's data.
   */
  async handleWidget(q: WidgetQuery) {
    const answer = (o: Record<string, unknown>) => this.call('answerWidgetQuery', { widget_query_id: q.id, data: JSON.stringify(o) }).catch(() => undefined);
    if (!(await this.ownsWidget(q))) return answer({ e: 'Эта панель устарела — откройте /admin' });
    const chatId = String(q.chat!.id);
    const account = await this.account(q.from);
    if (!account) return answer({ e: 'Нет доступа' });
    const state = await this.store.state(chatId);
    const w = state.widget!;
    if (!unlocked(stateOf(account.tgAdmin), account.sessionVersion, chatId)) {
      await answer({ t: '🔐 Введите PIN в чат' });
      return this.present(account, chatId, this.lockScreen(account), { ...state, ask: undefined }, { mode: 'widget' });
    }
    const m = /^([bfr])(\d{1,9})(?:\.(\d{1,3}))?$/.exec(q.data ?? '');
    if (!m) return answer({ e: 'Не понял кнопку' });
    if (Number(m[2]) !== w.rev) return answer({ e: 'Экран обновился — нажмите ещё раз' });
    if (m[1] === 'f') {
      const r = await this.run(account, w.last ?? go('home'));
      if (r.kind !== 'ask' && r.kind !== 'toast') await this.panel.notice(chatId, r.text, []);
      return answer({ t: '📄 Полный текст — сообщением ниже' });
    }
    const route = m[1] === 'r' ? (w.last ?? go('home')) : await this.store.route(chatId, `ad:${w.scr}:${Number(m[3] ?? -1)}`);
    if (!route) {
      await answer({ t: 'Кнопка устарела — открываю меню' });
      return this.present(account, chatId, await this.run(account, go('home')), state, { mode: 'widget', route: go('home') });
    }
    if (route.r === 'lock') {
      await answer({ t: '🔒 Админка закрыта' });
      return this.lock(account, chatId, state, 'widget', false);
    }
    if (route.r === 'classic') {
      await answer({ t: '📝 Текстовая версия — ниже' });
      return this.present(account, chatId, await this.run(account, go('home')), state, { mode: 'panel', fresh: true });
    }
    const result = await this.run(account, route);
    if (result.kind === 'toast' && result.error) return answer({ e: result.text });
    await answer(result.kind === 'ask' ? { t: '✍️ Ответьте сообщением в чат' } : { o: 1 });
    return this.present(account, chatId, result, state, { mode: 'widget', route });
  }

  /** Draws a screen into the widget (editing its data), or sends a new widget when there is none or `fresh`. */
  private async drawWidget(chatId: string, screen: Screen, note: string, state: ChatState, route: Go | undefined, fresh: boolean) {
    const rev = (state.widget?.rev ?? 0) + 1;
    const { model, routes } = toModel(screen, rev, note);
    const scr = routes.length ? await this.store.saveScreen(chatId, routes) : '';
    const [chatData, publicData] = split(model);
    const last = route ?? state.widget?.last;
    if (state.widget && !fresh) {
      try {
        await this.call('editMessageWidgetData', { chat_id: chatId, message_id: state.widget.mid, chat_data: chatData, public_data: publicData });
        return { mid: state.widget.mid, rev, scr, last };
      } catch (e) {
        if (e instanceof TelegramError && /not modified/i.test(e.description)) return { mid: state.widget.mid, rev, scr, last };
        // Deleted or too old: a new widget below.
      }
    }
    const sent = (await this.call('sendWidget', {
      chat_id: chatId,
      html: ADMIN_WIDGET_HTML,
      chat_data: chatData,
      public_data: publicData,
      allow_queries: true,
      protect_content: true,
      reply_markup: { inline_keyboard: await this.panel.keyboard(chatId, [[btn('📝 Текстовая версия', 'classic')]]) },
    })) as { message_id: number };
    if (state.widget && state.widget.mid !== sent.message_id) await this.call('deleteMessage', { chat_id: chatId, message_id: state.widget.mid }).catch(() => undefined);
    return { mid: sent.message_id, rev, scr, last };
  }

  // ---------- PIN ----------

  private async unlock(account: Account, chatId: string, pin: string, state: ChatState, mode: Mode) {
    const s = stateOf(account.tgAdmin);
    const again = (note: string) => this.present(account, chatId, this.lockScreen(account), state, { note, mode });
    const wait = lockedOutFor(s);
    if (wait) return again(`⛔️ Слишком много неверных PIN. Попробуйте через ${Math.ceil(wait / 60_000)} мин.\n\n`);
    // Without a PIN nothing opens: it is set on the site only, with the account's password (never typed here).
    if (!account.pinHash) return again('🔐 PIN не задан. Задайте его на сайте: Админка → Безопасность → PIN для бота.\n\n');
    // Counted before the check and atomically (Redis INCR): guesses sent in parallel each get their own number, so
    // the sixth one is refused unseen however many arrive at once. Reset only by a right PIN. The counter lives in
    // Redis (store), so it survives a restart.
    const attempt = await this.store.count(`pinfail:${account.id}`, LOCKOUT_MS / 1000);
    if (attempt > MAX_FAILS) return again('⛔️ Слишком много неверных PIN. Попробуйте через 15 мин.\n\n');
    const ok = /^\d{6}$/.test(pin) && (await bcrypt.compare(pin, account.pinHash));
    if (!ok) {
      const n = attempt;
      const locked = n >= MAX_FAILS;
      await this.saveTg(account.id, 'failed', locked ? { n: 0, until: new Date(Date.now() + LOCKOUT_MS).toISOString() } : { n, until: null });
      await this.audit(account.id, 'tg_admin_unlock_failed', locked ? 'пять попыток подряд — пауза 15 минут' : `попытка ${n}`);
      this.logger.warn(`wrong admin PIN in the Telegram bot for @${account.username} (${locked ? 'locked for 15 min' : `attempt ${n}`})`);
      return again(locked ? '⛔️ Пять неверных PIN подряд — админка в боте закрыта на 15 минут.\n\n' : `⚠️ Неверный PIN. Осталось попыток: ${MAX_FAILS - n}.\n\n`);
    }
    const until = new Date(Date.now() + sessionMs());
    await this.store.reset(`pinfail:${account.id}`);
    await this.saveTg(account.id, 'failed', null);
    await this.saveTg(account.id, 'session', { until: until.toISOString(), sv: account.sessionVersion, chat: chatId, idle: new Date(Date.now() + IDLE_MS).toISOString() });
    await this.audit(account.id, 'tg_admin_unlock');
    const note = `🔓 Админка открыта до ${until.toLocaleTimeString('ru-RU', { timeZone: 'Europe/Minsk', hour: '2-digit', minute: '2-digit' })} (по Минску).\n\n`;
    return this.present(account, chatId, await this.run(account, go('home')), { ...state, ask: undefined }, { note, mode, route: go('home') });
  }

  private async lock(account: Account, chatId: string, state: ChatState, mode: Mode, fresh: boolean) {
    await this.saveTg(account.id, 'session', null);
    return this.present(account, chatId, this.lockScreen(account), state, { note: '🔒 Админка закрыта.\n\n', fresh, mode });
  }

  // ---------- routes ----------

  private async run(account: Account, route: Go, retry?: Extract<Result, { kind: 'ask' }>): Promise<Result> {
    // Журнал живёт в одном чате админа (item 19): чат = ADMIN_TELEGRAM_CHAT_ID, Telegram id в списке (account()
    // уже проверил) и сессия открыта (проверено до run). Иначе — мягкий отказ на главный экран.
    if (process.env.ADMIN_TELEGRAM_CHAT_ID && /^(log|notify)(\.|$)/.test(route.r) && !adminChat(account.chat, account.chat, 'private'))
      return { kind: 'toast', text: 'Нет доступа к журналу', error: true, then: go('home') };
    // A dangerous action asks for the PIN again even inside an open session (item 4). The confirmation goes through
    // the dedicated pin.check hop, so the action's own typed answer (a reason, a field value) never mixes with the
    // PIN. Three wrong confirmations call the action off; every wrong PIN counts in the shared lockout counter, so
    // five in a row lock the whole panel for 15 minutes.
    if (route.r === 'pin.check') {
      const pin = str(route.p?.input).trim();
      const tries = int(route.p?.tries);
      const target = str(route.p?.__r);
      const targetP = (route.p?.__p && typeof route.p.__p === 'object' ? route.p.__p : {}) as Record<string, unknown>;
      const back = DANGEROUS[target]?.(targetP) ?? go('home');
      const askPin = (note = '', nextTries = tries): Result => ({
        kind: 'ask',
        text: `${note}${PIN_ASK}`,
        then: go('pin.check', { __r: target, __p: targetP, tries: nextTries }),
        back,
        secret: true,
      });
      if (!account.pinHash) return { kind: 'toast', text: 'PIN не задан. Задайте его на сайте: Админка → Безопасность → PIN для бота.', error: true, then: back };
      const wait = lockedOutFor(stateOf(account.tgAdmin));
      if (wait) return { kind: 'toast', text: `⛔️ Слишком много неверных PIN. Попробуйте через ${Math.ceil(wait / 60_000)} мин.`, error: true, then: back };
      const attempt = await this.store.count(`pinfail:${account.id}`, LOCKOUT_MS / 1000);
      const ok = /^\d{6}$/.test(pin) && (await bcrypt.compare(pin, account.pinHash));
      if (!ok) {
        if (attempt >= MAX_FAILS) {
          await this.saveTg(account.id, 'failed', { n: 0, until: new Date(Date.now() + LOCKOUT_MS).toISOString() });
          await this.audit(account.id, 'tg_admin_unlock_failed', 'пять попыток подряд — пауза 15 минут');
          return { kind: 'toast', text: '⛔️ Пять неверных PIN подряд — админка закрыта на 15 минут.', error: true, then: back };
        }
        if (tries + 1 >= PIN_CONFIRM_TRIES) {
          await this.audit(account.id, 'tg_admin_unlock_failed', 'подтверждение действия отменено');
          return { kind: 'toast', text: '⚠️ Три неверных PIN — действие отменено.', error: true, then: back };
        }
        return askPin(`⚠️ Неверный PIN. Осталось попыток: ${PIN_CONFIRM_TRIES - tries - 1}.\n\n`, tries + 1);
      }
      await this.store.reset(`pinfail:${account.id}`);
      return this.run(account, { r: target, p: { ...targetP, pinOk: true } }, retry);
    }
    if (DANGEROUS[route.r] && route.p?.pinOk !== true) {
      return {
        kind: 'ask',
        text: PIN_ASK,
        then: go('pin.check', { __r: route.r, __p: route.p ?? {}, tries: int(route.p?.tries) }),
        back: DANGEROUS[route.r](route.p ?? {}),
        secret: true,
      };
    }
    const handler = this.routes[route.r];
    if (!handler) return { kind: 'toast', text: 'Неизвестная команда', error: true, then: go('home') };
    const admin: Admin = { id: account.id, username: account.username, role: 'ADMIN', sessionVersion: account.sessionVersion };
    const ctx: Ctx = { admin, api: (method, path, body) => this.api.call(admin, method, path, body), p: route.p ?? {} };
    try {
      return await handler(ctx);
    } catch (e) {
      if (!(e instanceof AdminApiError)) this.logger.warn(`route ${route.r}: ${(e as Error).message}`);
      const msg = e instanceof AdminApiError ? e.message : 'Что-то пошло не так — попробуйте ещё раз';
      // A typed answer the API refused: the same question again, with the reason.
      if (retry) return { ...retry, text: `⚠️ ${h(msg)}\n\n${retry.text}` };
      return { kind: 'toast', text: `⚠️ ${msg}`, error: true };
    }
  }

  /**
   * Draws a result: toasts become a line on top of the next screen (when there is no button to answer).
   * mode 'panel': everything in the one text panel message. mode 'widget': screens go into the widget; a question is
   * a message of its own under it (removed once answered); one-time screens (a new password) stay plain messages, so
   * the sweep can hide them.
   */
  private async present(account: Account, chatId: string, result: Result, state: ChatState, opts: { note?: string; fresh?: boolean; skipToast?: boolean; mode?: Mode; route?: Go } = {}) {
    const mode = opts.mode ?? 'panel';
    let note = opts.note ?? '';
    let r = result;
    let route = opts.route;
    let skip = !!opts.skipToast;
    for (let hops = 0; r.kind === 'toast' && hops < 4; hops++) {
      if (!skip && r.text) note += `${h(r.text)}\n\n`;
      skip = false;
      route = r.then ?? route;
      r = r.then ? await this.run(account, r.then) : { kind: 'screen', text: '', rows: [[{ text: '🏠 Меню', go: go('home') }]] };
    }
    if (r.kind === 'toast') r = { kind: 'screen', text: h(r.text), rows: [[{ text: '🏠 Меню', go: go('home') }]] };
    const next: ChatState = { ...state, ask: undefined };

    if (mode === 'widget') {
      // An earlier question under the widget goes; this answer replaced it.
      if (state.prompt) await this.call('deleteMessage', { chat_id: chatId, message_id: state.prompt }).catch(() => undefined);
      next.prompt = undefined;
      if (r.kind === 'ask') {
        next.ask = { then: r.then, back: r.back, secret: r.secret, text: r.text, skip: r.skip, mode: 'widget' };
        await this.onAsk?.(chatId);
        // Locked: the widget says so, the password prompt is a message under it.
        if (r.then.r === 'unlock' && state.widget) next.widget = await this.drawWidget(chatId, { text: '🔐 Админка закрыта\nВведите PIN в чат — сообщение с ним сразу удалится.', rows: [] }, note, state, undefined, false);
        next.prompt = await this.panel.show(chatId, this.panel.askScreen(r, note), {}, {});
      } else if (r.expireMs) {
        // A new password: a plain message the minute sweep hides; the widget stays as it was.
        const mid = await this.panel.show(chatId, r, {}, { note });
        await this.store.addExpiry(chatId, mid, Date.now() + r.expireMs);
      } else {
        next.widget = await this.drawWidget(chatId, r, note, state, route, !!opts.fresh);
      }
      next.reportPhoto = await this.panel.preview(chatId, state.reportPhoto, r.kind === 'ask' ? undefined : r.photo);
      await this.store.saveState(chatId, next);
      return;
    }

    let screenToShow;
    if (r.kind === 'ask') {
      next.ask = { then: r.then, back: r.back, secret: r.secret, text: r.text, skip: r.skip };
      await this.onAsk?.(chatId);
      screenToShow = this.panel.askScreen(r, note);
      note = '';
    } else screenToShow = r;
    // A one-time screen (a new password) on display goes off the schedule: it is being replaced right now. If the
    // new screen landed in another message (the old one couldn't be edited), the old one is hidden at once.
    const pending = await this.store.takeExpiry(chatId);
    next.panel = await this.panel.show(chatId, screenToShow, state, { note, fresh: opts.fresh });
    next.reportPhoto = await this.panel.preview(chatId, state.reportPhoto, screenToShow.photo);
    await this.store.saveState(chatId, next);
    if (pending && pending !== next.panel) await this.hide(chatId, pending);
    if (r.kind !== 'ask' && r.expireMs) await this.store.addExpiry(chatId, next.panel, Date.now() + r.expireMs);
  }

  private hide(chatId: string, messageId: number) {
    return this.call('editMessageText', { chat_id: chatId, message_id: messageId, text: '🔒 Скрыто — данные показываются один раз.', reply_markup: { inline_keyboard: [] } }).catch(() => undefined);
  }

  /** Hides one-time screens whose time is up (called every minute by AdminLogNotifier, survives restarts). */
  async sweepExpired(now = Date.now()) {
    for (const e of await this.store.dueExpiries(now)) await this.hide(e.chatId, e.messageId);
  }
}

/** Updates of the dedicated admin bot (TELEGRAM_ADMIN_BOT_TOKEN). Always 200; a wrong secret is ignored. */
@Controller('telegram')
export class AdminBotController {
  constructor(private readonly bot: AdminBotService) {}

  @Public()
  @SkipThrottle()
  @Post('admin-webhook')
  @HttpCode(200)
  webhook(@Headers('x-telegram-bot-api-secret-token') secret: string | undefined, @Body() update: TgUpdate) {
    if (!this.bot.dedicated || !this.bot.secretOk(secret)) return { ok: false };
    background(this.bot.handleOnce(update), 'admin bot update');
    return { ok: true };
  }
}
