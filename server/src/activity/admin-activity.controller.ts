import { Body, Patch, ForbiddenException } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { allowlisted, patchTgAdmin, stateOf, logPrefsOf } from '../telegram/admin/access.js';
import { LOG_GROUPS, GROUP_ACTIONS, type LogGroup } from '../telegram/admin/activity-labels.js';
import { botEnabled } from '../telegram/bot-api.js';
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { AdminGuard } from '../moderation/moderation.js';
import { describeOperation } from './messages.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The admin «Журнал» (activity.ts writes it). A file of its own: services import activity.ts, and the guard's module imports them. */
import { actionLabel } from '../telegram/admin/activity-labels.js';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.js';

const preferences = z.object({
  mode:z.enum(['instant','hourly','off']),
  off:z.array(z.string().refine(g=>Object.hasOwn(LOG_GROUPS,g))).max(50),
  muted:z.array(z.string().refine(code=>Object.values(GROUP_ACTIONS).flat().some(a=>a.code===code))).max(500),
}).strict();

const PAGE = 50;

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminActivityController {
  constructor(private readonly prisma: PrismaService) {}

  private async recipient(id:string) {
    const account = await this.prisma.user.findUniqueOrThrow({where:{id},select:{tgChatId:true,tgSessionVersion:true,sessionVersion:true,tgAdmin:true}});
    const chat = account.tgChatId;
    if (!chat || !/^[1-9]\d*$/.test(chat) || !allowlisted(chat) || chat !== process.env.ADMIN_TELEGRAM_CHAT_ID ||
        account.sessionVersion !== account.tgSessionVersion || !(botEnabled() || process.env.TELEGRAM_ADMIN_BOT_TOKEN)) return null;
    return logPrefsOf(stateOf(account.tgAdmin));
  }

  @Get('pocket-alerts')
  async alerts(@CurrentUser() user:AuthUser) {
    const prefs = await this.recipient(user.id);
    if (!prefs) return {connected:false};
    return {connected:true,mode:prefs.mode,off:prefs.off,muted:prefs.muted,
      groups:Object.entries(LOG_GROUPS).map(([id,g])=>({id,label:g.label,actions:GROUP_ACTIONS[id as LogGroup]}))};
  }

  @Patch('pocket-alerts')
  async saveAlerts(@CurrentUser() user:AuthUser,@Body(new ZodPipe(preferences)) dto:z.infer<typeof preferences>) {
    const prefs = await this.recipient(user.id);
    if (!prefs) throw new ForbiddenException();
    await patchTgAdmin(this.prisma,user.id,'log',{...dto,...(prefs.mode!==dto.mode ? {digestAt:dto.mode==='hourly'?new Date().toISOString():null}: {})},true);
    return this.alerts(user);
  }

  /**
   * The log, newest first: by section (brands / resale), by kind of action, by seller nickname, by period (`from`,
   * `to` as YYYY-MM-DD, inclusive) and by one item. `summary` counts what the same filters select on every page.
   */
  @Get('brand-activity')
  async brands(
    @Query('order', new ZodPipe(z.enum(['recent','quiet']).default('recent'))) order: string,
    @Query('page', new ZodPipe(z.coerce.number().int().min(1).max(100000).default(1))) page: number,
  ) {
    const sort = order === 'quiet' ? Prisma.sql`ASC NULLS FIRST` : Prisma.sql`DESC NULLS LAST`;
    const rows = await this.prisma.$queryRaw<{
      id:string; username:string; name:string; at:Date|null; code:string|null; title:string|null;
      webAt:Date|null; botAt:Date|null; webVisits:number; botVisits:number;
      totalWeb:number; totalBot:number;
    }[]>`
      WITH counts AS (
        SELECT p."userId",p.channel,p."lastAt",
          (SELECT coalesce(sum(value::int),0)::int FROM jsonb_each_text(p.days)
           WHERE key >= to_char((now() AT TIME ZONE 'Europe/Minsk')::date - 29,'YYYY-MM-DD')) AS visits
        FROM "BrandPresence" p
      ), brands AS (
        SELECT u.id,u.username,coalesce(nullif(u."brandName",''),u.username) AS name,
          w."lastAt" AS "webAt", b."lastAt" AS "botAt",
          coalesce(w.visits,0) AS "webVisits",coalesce(b.visits,0) AS "botVisits"
        FROM "User" u
        LEFT JOIN counts w ON w."userId"=u.id AND w.channel='web'
        LEFT JOIN counts b ON b."userId"=u.id AND b.channel='bot'
        WHERE u."brandVerifiedAt" IS NOT NULL AND u."deletedAt" IS NULL
      ), page AS (
        SELECT *, (sum("webVisits") OVER ())::int AS "totalWeb", (sum("botVisits") OVER ())::int AS "totalBot"
        FROM brands ORDER BY greatest("webAt","botAt") ${sort},username,id
        LIMIT 11 OFFSET ${(page-1)*10}
      )
      SELECT page.*,e.created_at AS at,e.legacy_code AS code,e.entity_title AS title
      FROM page LEFT JOIN LATERAL (
        SELECT created_at,legacy_code,entity_title FROM seller_activity_log
        WHERE seller_id=page.id AND source IN ('web','api','bot')
        ORDER BY created_at DESC,id DESC LIMIT 1
      ) e ON true
      ORDER BY greatest("webAt","botAt") ${sort},username,page.id`;
    return {
      totalWeb:rows[0]?.totalWeb ?? 0, totalBot:rows[0]?.totalBot ?? 0,
      hasMore: rows.length > 10, items: rows.slice(0,10).map(({code,totalWeb:_web,totalBot:_bot,...row}) =>
        ({...row, action: code ? actionLabel(code) : null}))
    };
  }

  @Get('activity')
  async list(
    @Query('page') page = '1',
    @Query('market') market = 'all',
    @Query('action') action = '',
    @Query('q') q = '',
    @Query('from') from = '',
    @Query('to') to = '',
    @Query('listing') listingId = '',
  ) {
    const term = q.trim().toLowerCase().replace(/^@/, '');
    const sellers = term ? await this.prisma.user.findMany({ where: { username: { contains: term } }, select: { id: true }, take: 200 }) : null;
    const day = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00+03:00`) : null);
    const since = day(from);
    const until = day(to);
    if (until) until.setDate(until.getDate() + 1);
    const where: Prisma.SellerActivityWhereInput = {
      ...(market === 'brands' ? { market: 'CATALOG' } : market === 'resale' ? { market: 'RESALE' } : {}),
      ...(action ? { action: action === 'deal' ? { startsWith: 'deal_' } : action } : {}),
      ...(sellers ? { OR: [{ userId: { in: sellers.map((s) => s.id) } }, { sellerDisplayName: { contains: term, mode: 'insensitive' } }] } : {}),
      ...(since || until ? { at: { ...(since ? { gte: since } : {}), ...(until ? { lt: until } : {}) } } : {}),
      ...(/^[1-9]\d{8,9}$/.test(listingId) ? { listingId } : {}),
    };
    const skip = (Math.max(1, Number(page) || 1) - 1) * PAGE;
    const [total, rows, byAction, actors] = await Promise.all([
      this.prisma.sellerActivity.count({ where }),
      this.prisma.sellerActivity.findMany({ where, orderBy: [{ at: 'desc' }, { id: 'desc' }], skip, take: PAGE }),
      this.prisma.sellerActivity.groupBy({ by: ['action'], where, _count: true }),
      this.prisma.sellerActivity.findMany({ where, distinct: ['userId'], select: { userId: true } }),
    ]);
    const n = (a: string) => byAction.find((x) => x.action === a)?._count ?? 0;
    const summary = {
      sellers: actors.length,
      created: n('listing_created'),
      published: n('listing_published'),
      sold: n('listing_sold'),
      deals: byAction.filter((x) => x.action.startsWith('deal_')).reduce((s, x) => s + x._count, 0),
    };
    const [users, listings] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, username: true, brandVerifiedAt: true, brandName: true } }),
      this.prisma.listing.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => (r.listingId ? [r.listingId] : [])))] } }, select: { id: true, title: true, status: true } }),
    ]);
    const user = new Map(users.map((u) => [u.id, u]));
    const listing = new Map(listings.map((l) => [l.id, l]));
    return {
      total,
      pageSize: PAGE,
      summary,
      items: rows.map((r) => {
        const u = user.get(r.userId);
        const diff = r.changes as Record<string,{old:unknown;new:unknown}>;
        const price = diff.price;
        const meta = r.metadata as Record<string, unknown> | null;
        // Старые строки без своего вида действия: показываем расшифрованную операцию вместо сырого кода.
        const detail =
          r.detail ??
          (price
            ? `${price.old ?? '—'} → ${price.new ?? '—'} BYN`
            : r.kind === 'SELLER_ACTION' && typeof meta?.operation === 'string'
              ? describeOperation(meta.operation)
              : Object.keys(diff).join(', ') || null);
        const l = r.listingId ? listing.get(r.listingId) : undefined;
        return {
          id: r.id,
          at: r.at,
          action: r.action,
          detail,
          changes: r.changes, source: r.source, entityType: r.entityType, entityId: r.entityId,
          market: r.market === 'CATALOG' ? 'brands' : r.market === 'RESALE' ? 'resale' : null,
          seller: r.sellerDisplayName || u ? { username: u?.username ?? r.userId, displayName: r.sellerDisplayName ?? undefined, brand: u?.brandVerifiedAt ? (u.brandName ?? true) : null } : null,
          listing: r.listingId ? { id: r.listingId, title: r.entityTitle ?? l?.title ?? '', status: l?.status ?? 'DELETED' } : null,
        };
      }),
    };
  }
}
