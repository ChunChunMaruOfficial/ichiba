import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { z } from 'zod';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { accountFor, Cdek } from './cdek.js';
import type { Prisma } from '../generated/prisma/client.js';

const titles = {
  PICKUP: 'Курьер вызван продавцом',
  CANCEL_PICKUP: 'Вызов курьера отменён',
  ARRIVED: 'Посылка ждёт в отделении',
  COURIER: 'Передано курьеру для вручения',
  DELAY: 'Доставка задерживается',
  RETURN: 'Покупатель запросил возврат',
  APPROVE: 'Возврат согласован',
  DECLINE: 'Возврат отклонён',
  WITHDRAW: 'Заявка на возврат отозвана',
  SENT_BACK: 'Покупатель отправил возврат',
  RETURNED: 'Продавец получил возврат',
};
const operation = z.object({
  code: z.enum(['PICKUP', 'CANCEL_PICKUP', 'ARRIVED', 'COURIER', 'DELAY', 'RETURN', 'APPROVE', 'DECLINE', 'WITHDRAW', 'SENT_BACK', 'RETURNED']),
  details: z.string().trim().max(240).default(''),
});
type Entry = { code: string; title: string; details: string; at: string; remote?: string };
function history(value: Prisma.JsonValue) {
  return Array.isArray(value) ? (value as Entry[]) : [];
}
function allowed(status: string, seller: boolean, entries: Entry[], code: string) {
  const latest = (keys: string[]) => entries.filter((e) => keys.includes(e.code)).at(-1)?.code;
  if (seller && status === 'WAITING_HANDOVER') return code === (latest(['PICKUP', 'CANCEL_PICKUP']) === 'PICKUP' ? 'CANCEL_PICKUP' : 'PICKUP');
  if (seller && status === 'IN_TRANSIT')
    return ['ARRIVED', 'COURIER', 'DELAY'].includes(code) && latest(['ARRIVED', 'COURIER', 'DELAY']) !== code;
  if (!['RECEIVED', 'COMPLETED', 'DISPUTED'].includes(status)) return false;
  const prev = latest(['RETURN', 'WITHDRAW', 'APPROVE', 'DECLINE', 'SENT_BACK', 'RETURNED']);
  if (seller) return (prev === 'RETURN' && ['APPROVE', 'DECLINE'].includes(code)) || (prev === 'SENT_BACK' && code === 'RETURNED');
  return (!prev && code === 'RETURN') || (prev === 'RETURN' && code === 'WITHDRAW') || (prev === 'APPROVE' && code === 'SENT_BACK');
}

@Injectable()
export class DeliveryOperations {
  constructor(
    private readonly db: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}
  async add(id: string, userId: string | null, event: Entry) {
    const r = await this.db.buyRequest.findFirst({
      where: { id, deliveryMethod: 'DELIVERY', ...(userId ? { OR: [{ sellerId: userId }, { buyerId: userId }] } : { status: 'IN_TRANSIT' }) },
    });
    if (!r) throw new NotFoundException();
    const entries = history(r.deliveryLog);
    const seller = r.sellerId === userId;
    if (userId) {
      if (!allowed(r.status, seller, entries, event.code)) throw new ConflictException('Действие недоступно. Обновите страницу.');
    } else if (!event.remote || entries.some((e) => e.remote === event.remote)) return;
    const result = await this.db.buyRequest.updateMany({
      where: { id, status: r.status, deliveryLog: { equals: entries } },
      data: { deliveryLog: [...entries, event] },
    });
    if (!result.count) throw new ConflictException('Данные изменились. Обновите страницу.');
    await this.notifications.notifyMany(userId ? [seller ? r.buyerId : r.sellerId] : [r.sellerId, r.buyerId], 'deal_delivery', {
      requestId: id,
      title: 'Заказ № ' + r.number,
      deliveryTitle: event.title,
    });
  }
  private running = false;
  @Cron('*/15 * * * *')
  async sync() {
    if (this.running || !process.env.CDEK_ACCOUNTS_JSON) return;
    this.running = true;
    try {
      const rows = await this.db.buyRequest.findMany({
        where: {
          status: 'IN_TRANSIT',
          deliveryMethod: 'DELIVERY',
          shipment: { path: ['mode'], equals: 'CDEK' },
          OR: [{ shippingSyncAt: null }, { shippingSyncAt: { lt: new Date(Date.now() - 14 * 60000) } }],
        },
        orderBy: { shippingSyncAt: { sort: 'asc', nulls: 'first' } },
        take: 40,
        select: { id: true, sellerId: true, shipment: true },
      });
      for (const r of rows) {
        const ext = (r.shipment as { externalId?: string })?.externalId;
        const cfg = accountFor(r.sellerId);
        if (!ext || !cfg?.live) continue;
        try {
          const { latest } = await new Cdek(cfg).status(ext);
          if (latest)
            await this.add(r.id, null, {
              code: 'CDEK',
              remote: latest.code + '@' + latest.date_time,
              title: 'СДЭК · ' + latest.name,
              details: '',
              at: latest.date_time,
            });
          await this.db.buyRequest.updateMany({ where: { id: r.id }, data: { shippingSyncAt: new Date() } });
        } catch {
          Logger.warn('СДЭК не обновил статус заказа ' + r.id, 'Delivery');
        }
      }
    } finally {
      this.running = false;
    }
  }
}

const returnFilter: Prisma.BuyRequestWhereInput = { status: { in: ['COMPLETED', 'RECEIVED', 'DISPUTED'] }, deliveryLog: { array_contains: [{ code: 'RETURN' }] } };

const deskQuery = z.object({
  after: z.number().int().positive().optional(),
  tab: z.enum(['WAITING_HANDOVER', 'IN_TRANSIT', 'RETURNS']),
  carrier: z.enum(['BELPOST', 'EUROPOST', 'CDEK']).optional(),
  payer: z.enum(['BUYER', 'SELLER']).optional(),
  search: z.string().trim().max(100).default(''),
});

@Controller('shipping')
export class DeliveryController {
  constructor(
    private readonly db: PrismaService,
    private readonly ops: DeliveryOperations,
  ) {}
  @Post(':id/events')
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(operation)) b: z.infer<typeof operation>,
  ) {
    if (['RETURN', 'APPROVE', 'DECLINE', 'PICKUP'].includes(b.code) && b.details.length < 3)
      throw new BadRequestException('Добавьте подробности');
    if (b.code === 'SENT_BACK' && !/^[\p{L}\d -]{4,40}$/u.test(b.details)) throw new BadRequestException('Проверьте трек-номер возврата');
    await this.ops.add(id, user.id, { ...b, title: titles[b.code], at: new Date().toISOString() });
    return { ok: true };
  }
  @Get('desk')
  async desk(@CurrentUser() user: AuthUser, @Query('after') after?: string) {
    return this.page(user.id, { status: { in: ['WAITING_HANDOVER', 'IN_TRANSIT'] } }, Number(after) || undefined);
  }

  // Keep names, addresses and phone numbers out of URL logs.
  @Post('desk/search')
  async search(@CurrentUser() user: AuthUser, @Body(new ZodPipe(deskQuery)) b: z.infer<typeof deskQuery>) {
    const and: Prisma.BuyRequestWhereInput[] = [];
    if (b.carrier) and.push({ recipient: { path: ['carrier'], equals: b.carrier } });
    if (b.payer) and.push({ recipient: { path: ['payer'], equals: b.payer } });
    if (b.tab === 'RETURNS')
      and.push(returnFilter);
    else and.push({ status: b.tab });
    if (b.search) {
      const q = b.search.replace(/^№\s*/, '').replace(/[\\%_]/g, (c) => '\\' + c);
      const text = { contains: q, mode: 'insensitive' as const };
      const any: Prisma.BuyRequestWhereInput[] = [
        { deliveryPoint: text },
        { trackingNumber: text },
        { contactPhone: text },
        { recipient: { path: ['phone'], string_contains: q } },
        { recipient: { path: ['name'], string_contains: q, mode: 'insensitive' } },
        { items: { some: { OR: [{ listingId: text }, { listing: { title: text } }] } } },
      ];
      if (/^\d{1,9}$/.test(q)) any.push({ number: Number(q) });
      and.push({ OR: any });
    }
    const [page, counts] = await Promise.all([
      this.page(user.id, { AND: and }, b.after),
      this.db.buyRequest.groupBy({
        by: ['status'],
        where: {
          sellerId: user.id,
          deliveryMethod: 'DELIVERY',
          OR: [
            { status: { in: ['WAITING_HANDOVER', 'IN_TRANSIT'] } },
            returnFilter,
          ],
        },
        _count: true,
      }),
    ]);
    const totals = { WAITING_HANDOVER: 0, IN_TRANSIT: 0, RETURNS: 0 };
    for (const c of counts) totals[c.status === 'WAITING_HANDOVER' || c.status === 'IN_TRANSIT' ? c.status : 'RETURNS'] += c._count;
    return { ...page, totals };
  }

  private async page(sellerId: string, filter: Prisma.BuyRequestWhereInput, after?: number) {
    const rows = await this.db.buyRequest.findMany({
      where: { sellerId, deliveryMethod: 'DELIVERY', ...filter, ...(after ? { number: { lt: after } } : {}) },
      orderBy: { number: 'desc' },
      take: 41,
      select: {
        id: true,
        number: true,
        status: true,
        recipient: true,
        deliveryPoint: true,
        contactPhone: true,
        trackingNumber: true,
        shipment: true,
        deliveryLog: true,
        items: { select: { listingId: true, listing: { select: { title: true } } } },
      },
    });
    return { rows: rows.slice(0, 40), next: rows.length > 40 ? rows[39].number : null };
  }
}
