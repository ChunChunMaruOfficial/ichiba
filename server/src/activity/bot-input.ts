import { background } from '../common/background.js';
import { recordBrandVisit } from './brand-presence.js';
import { activityContext } from './context.js';
import { ActivityLogService } from './activity-log.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

export function botInput(
  db: PrismaService,
  accounts: { id: string }[],
  kind: 'BOT_COMMAND' | 'BOT_CALLBACK' | 'BOT_MESSAGE_RECEIVED',
  operation?: string,
  target?: string,
) {
  const ctx = activityContext.getStore();
  if (!ctx || ctx.source !== 'bot') return;
  ctx.accounts = accounts.map((a) => a.id);
  if (target && ctx.accounts.includes(target)) ctx.actor = target;
  // A shared Telegram chat alone does not identify the acting shop.
  const actor = ctx.actor ?? (accounts.length === 1 ? accounts[0].id : undefined);
  if (actor && ctx.accounts.includes(actor)) background(recordBrandVisit(db,actor,'bot'), 'Telegram brand visit');
  const safe = operation && /^[a-zA-Z/+_]{1,28}$/.test(operation) ? operation : undefined;
  if (safe) ctx.metadata.command = safe;
  for (const a of accounts)
    if (!ctx.actor || a.id === ctx.actor) ActivityLogService.log(db, { seller: a.id, kind, command: safe });
}
