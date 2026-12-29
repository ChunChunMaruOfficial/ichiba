import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  Query,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  Header,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public } from '../auth/auth.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RedisService } from '../redis/redis.js';
import { withJobLock } from '../common/job-lock.js';
import { ZodPipe } from '../common/zod.js';
import { Article } from '../common/article.js';
import { PUBLIC_PROFILE } from '../users/visibility.js';

const brand = { ...PUBLIC_PROFILE, brandVerifiedAt: { not: null } };
const visible = { seller: brand, hiddenByAdmin: false, hiddenByBlock: false, saleType: 'FIXED' as const };
const preference = z.object({ size: z.string().max(20), on: z.boolean() });
type Stock = { sizes: string[]; sizeValue: string | null; status: string; stockQuantity: number | null };
const valid = (v: string) => !!v && v !== 'Уточняйте';
function sizes(l: Stock) {
  return (l.sizes.length ? l.sizes : l.sizeValue ? [l.sizeValue] : []).filter(valid);
}
export function available(l: Stock, size: string) {
  return l.status === 'PUBLISHED' && l.stockQuantity !== 0 && (!size || sizes(l).includes(size));
}
export async function importedOut(db: PrismaService, id: string) {
  return !!(await db.shopProduct.findFirst({
    where: { listingId: id, status: 'OUT', reason: 'нет в наличии' },
    select: { id: true },
  }));
}
export function missing(l: Stock, history: string[]) {
  const known = [...new Set([...sizes(l), ...history.filter(valid)])];
  return (known.length ? known : ['']).filter((s) => !available(l, s));
}

type Point = { at: Date; quantity: number | null };
export function turnover(points: Point[], sales: Date[], start: number, now: number) {
  let units = 0,
    ms = 0,
    sold = 0;
  for (let i = 0; i < points.length; i++) {
    const from = Math.max(start, +points[i].at),
      to = points[i + 1] ? +points[i + 1].at : now;
    const q = points[i].quantity;
    if (to <= from || q == null) continue;
    ms += to - from;
    units += (to - from) * q;
    sold += sales.filter((d) => +d > from && +d <= to).length;
  }
  return { turns: units > 0 ? Math.round(((sold * ms) / units) * 100) / 100 : null, days: Math.floor(ms / 86400000) };
}

@Controller()
export class StockController {
  constructor(
    private db: PrismaService,
    private notify: NotificationsService,
    private redis: RedisService,
  ) {}
  private async options(id: string) {
    const l = await this.db.listing.findFirst({
      where: { id, ...visible, status: { in: ['SOLD', 'PUBLISHED', 'HIDDEN'] } },
      select: {
        sellerId: true,
        status: true,
        stockQuantity: true,
        sizeValue: true,
        sizes: true,
        stockHistory: { select: { sizes: true } },
      },
    });
    if (!l || (l.status === 'HIDDEN' && !(await importedOut(this.db, id)))) throw new NotFoundException();
    const shop = await this.db.shopProduct.findFirst({
      where: { listingId: id, status: { in: ['LISTED', 'OUT'] } },
      select: { catalogSizes: true },
    });
    return {
      owner: l.sellerId,
      missing: missing(l, [...(shop?.catalogSizes ?? []), ...l.stockHistory.flatMap((p) => p.sizes)]),
    };
  }
  @Get('restock/:id')
  @Public()
  @Header('Cache-Control', 'private, no-store')
  async get(@Param('id', new ZodPipe(Article)) id: string, @CurrentUser() u?: AuthUser) {
    const info = await this.options(id);
    const mine = u ? await this.db.restockWatch.findMany({ where: { listingId: id, userId: u.id } }) : [];
    return { missing: info.missing, mine: mine.map((w) => w.size) };
  }
  @Post('restock/:id')
  async set(
    @Param('id', new ZodPipe(Article)) listingId: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodPipe(preference)) body: z.infer<typeof preference>,
  ) {
    const key = { listingId, userId: user.id, size: body.size };
    if (body.on) {
      const info = await this.options(listingId);
      if (info.owner === user.id || !info.missing.includes(body.size))
        throw new ConflictException('Наличие изменилось. Обновите страницу');
      await this.db.restockWatch.upsert({ where: { listingId_userId_size: key }, create: key, update: {} });
    } else await this.db.restockWatch.deleteMany({ where: key });
    return { ok: true };
  }
  @Cron('0 * * * * *')
  async check() {
    await withJobLock(this.redis, 'size-restock', 55000, async () => {
      const watches = await this.db.restockWatch.findMany({
        where: { listing: { ...visible, status: 'PUBLISHED' } },
        include: {
          listing: { select: { status: true, title: true, sizes: true, sizeValue: true, stockQuantity: true } },
        },
      });
      for (const w of watches) {
        if (!available(w.listing, w.size)) continue;
        const { listingId, userId, size } = w;
        const claim = await this.db.restockWatch.deleteMany({
          where: {
            listingId,
            userId,
            size,
            createdAt: w.createdAt,
            listing: {
              ...visible,
              status: 'PUBLISHED',
              sizes: { equals: w.listing.sizes },
              sizeValue: w.listing.sizeValue,
              stockQuantity: w.listing.stockQuantity,
            },
          },
        });
        if (claim.count)
          try {
            await this.notify.notify(userId, 'item_available', {
              listingId,
              title: w.listing.title + (size ? ' · ' + size : ''),
            });
          } catch (e) {
            await this.db.restockWatch.createMany({ data: [{ listingId, userId, size }], skipDuplicates: true });
            throw e;
          }
      }
    });
  }
  @Get('stats/stock')
  @Header('Cache-Control', 'private, no-store')
  async report(@CurrentUser() user: AuthUser, @Query('days') days: string) {
    const sellerId = user.id,
      now = Date.now(),
      period = days === '30' ? 30 : 7,
      start = now - period * 86400000;
    if (!(await this.db.user.count({ where: { id: sellerId, ...brand } }))) throw new ForbiddenException();
    const [items, orders] = await Promise.all([
      this.db.listing.findMany({
        where: { sellerId, status: { in: ['PUBLISHED', 'RESERVED', 'HIDDEN', 'SOLD'] }, saleType: 'FIXED' },
        select: {
          id: true,
          title: true,
          status: true,
          stockHistory: { orderBy: [{ at: 'asc' }, { id: 'asc' }] },
          restockWatches: { select: { size: true } },
        },
      }),
      this.db.buyRequest.findMany({
        where: { sellerId, status: 'COMPLETED', completedAt: { gte: new Date(start) } },
        select: { completedAt: true, items: { select: { listingId: true, bodyMeasurements: true } } },
      }),
    ]);
    const sales = new Map<string, Date[]>();
    for (const o of orders)
      for (const i of o.items)
        if (!i.bodyMeasurements && o.completedAt) {
          const list = sales.get(i.listingId) ?? [];
          list.push(o.completedAt);
          sales.set(i.listingId, list);
        }
    return items
      .filter((l) => l.status !== 'HIDDEN' || l.restockWatches.length)
      .map((l) => {
        const dates = sales.get(l.id) ?? [],
          sold = dates.length,
          left = l.stockHistory.at(-1)?.quantity ?? null;
        const waiting = [...new Set(l.restockWatches.map((w) => w.size))].map((size) => ({
          size,
          count: l.restockWatches.filter((w) => w.size === size).length,
        }));
        return {
          id: l.id,
          title: l.title,
          sold,
          left,
          waiting,
          count: l.restockWatches.length,
          coverDays: left != null && sold ? Math.ceil((left * period) / sold) : null,
          ...turnover(l.stockHistory, dates, start, now),
        };
      })
      .sort((a, b) => b.count - a.count || b.sold - a.sold);
  }
}
