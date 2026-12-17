import type { LogGroup } from './activity-labels.js';

/** User.tgAdmin: the bot's own state for an ADMIN account. */
export interface TgAdminState {
  /**
   * Opened with the 6-digit PIN (set on the site, never typed as the site password) in one chat; dies at `until`,
   * when the account's sessionVersion moves on, or when the account is linked to another Telegram (the unlock never
   * travels with a re-link).
   */
  session?: { until: string; sv: number; chat?: string; idle?: string | null } | null;
  /** Wrong PINs in a row; at MAX_FAILS the bot stops listening until `until`. */
  failed?: { n: number; until?: string | null } | null;
  /** The panel's PIN: only its bcrypt hash, set on the site (POST /admin/pin). Null = the panel stays closed. */
  pin?: { hash: string; at: string } | null;
  log?: LogPrefs;
}
export interface LogPrefs {
  /** instant — a message a minute at most; hourly — one digest an hour; off. */
  mode: 'instant' | 'hourly' | 'off';
  off: LogGroup[];
  /** Мьютнутые отдельные действия поверх групп: ['favorited', 'cart_removed', …] — точечно тише. */
  muted?: string[];
  cursor?: { at: string; id: string; chat: string; mode: string };
  digestAt?: string | null;
}

export const MAX_FAILS = 5;
export const LOCKOUT_MS = 15 * 60_000;
/** The panel closes after this much inactivity, whatever the session's full term (item 3: 30 minutes). */
export const IDLE_MS = 30 * 60_000;
/** How long one PIN unlock lasts (TELEGRAM_ADMIN_SESSION_HOURS, 2 by default, clamped to 1–12). */
export const sessionMs = () => {
  const h = Number(process.env.TELEGRAM_ADMIN_SESSION_HOURS);
  return Math.min(12, Math.max(1, Number.isFinite(h) ? h : 2)) * 3600_000;
};

export const stateOf = (raw: unknown): TgAdminState => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as TgAdminState) : {});
export const logPrefsOf = (s: TgAdminState): LogPrefs => ({
  mode: s.log?.mode === 'hourly' || s.log?.mode === 'off' ? s.log.mode : 'instant',
  // «Интерес покупателей» (audience) шумит сильнее, чем он полезен: у новых админов выключен (item 12), у
  // существующих — как настроили (off задан в состоянии).
  off: Array.isArray(s.log?.off) ? s.log.off : ['audience'],
  muted: Array.isArray(s.log?.muted) ? s.log.muted.filter((x): x is string => typeof x === 'string') : [],
  digestAt: s.log?.digestAt ?? null,
});

export const unlocked = (s: TgAdminState, sessionVersion: number, chatId: string, now = Date.now()) =>
  !!s.session &&
  new Date(s.session.until).getTime() > now &&
  s.session.sv === sessionVersion &&
  s.session.chat === chatId &&
  (!s.session.idle || new Date(s.session.idle).getTime() > now);
export const lockedOutFor = (s: TgAdminState, now = Date.now()) => {
  const until = s.failed?.until ? new Date(s.failed.until).getTime() : 0;
  return until > now ? until - now : 0;
};

/**
 * TELEGRAM_ADMIN_IDS (comma-separated Telegram user ids) — the first gate: only Telegram accounts with these ids may
 * open the panel at all, whatever account they are linked to. An empty or missing list closes the panel for everyone
 * (fail closed): an admin bot without an explicit allowlist must stay shut, not open to whoever links first.
 */
export const allowlisted = (tgUserId: number | string) => {
  const list = (process.env.TELEGRAM_ADMIN_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.includes(String(tgUserId));
};

type Raw = { $executeRaw: (q: TemplateStringsArray, ...v: unknown[]) => Promise<number> };

/**
 * Writes one key of User.tgAdmin in place (jsonb_set in a single UPDATE), never the whole object read earlier: a
 * /lock, a password failure, a change in 🔔 and the hourly digest can land at the same moment without one of them
 * bringing back what another just changed (a closed session above all). `merge` adds fields into an object key.
 */
export function patchTgAdmin(prisma: Raw, userId: string, key: 'session' | 'failed' | 'log', value: unknown, merge = false) {
  const json = JSON.stringify(value ?? null);
  return merge
    ? prisma.$executeRaw`UPDATE "User" SET "tgAdmin" = jsonb_set(COALESCE("tgAdmin", '{}'::jsonb), ARRAY[${key}]::text[], COALESCE("tgAdmin"->${key}, '{}'::jsonb) || ${json}::jsonb) WHERE id = ${userId}`
    : prisma.$executeRaw`UPDATE "User" SET "tgAdmin" = jsonb_set(COALESCE("tgAdmin", '{}'::jsonb), ARRAY[${key}]::text[], ${json}::jsonb) WHERE id = ${userId}`;
}
