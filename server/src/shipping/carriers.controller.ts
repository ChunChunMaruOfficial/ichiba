import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  ServiceUnavailableException,
  StreamableFile,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { dispatch, parcel, recipient } from './providers.js';
import { accountFor, Cdek, orderPayload } from './cdek.js';

const search = z.object({ sellerId: z.uuid(), city: z.string().trim().min(2).max(60) });
const estimate = z.object({ sellerId: z.uuid(), recipient });
const approve = z.object({ paid: z.literal(true), preparedAt: z.string() });
const draft = z.object({
  mode: z.enum(['MANUAL', 'SUBMITTING', 'CDEK']),
  preparedAt: z.string(),
  origin: dispatch.shape.origin,
  parcel,
  externalId: z.uuid().optional(),
  invoiceId: z.uuid().optional(),
});

@Controller('shipping/cdek')
@Throttle({ default: { limit: 24, ttl: 60000 } })
export class CarriersController {
  constructor(private readonly db: PrismaService) {}
  private async service(sellerId: string) {
    const cfg = accountFor(sellerId);
    if (!cfg) throw new ServiceUnavailableException('СДЭК оформляется вручную');
    const row = await this.db.shippingProfile.findFirst({ where: { userId: sellerId } });
    const settings = dispatch.safeParse(row?.dispatch).data;
    if (!settings?.carriers.includes('CDEK')) throw new NotFoundException('СДЭК отключён');
    return { api: new Cdek(cfg), settings };
  }
  @Post('points')
  async points(@Body(new ZodPipe(search)) b: z.infer<typeof search>) {
    return (await this.service(b.sellerId)).api.points(b.city);
  }
  @Post('estimate')
  async estimate(@Body(new ZodPipe(estimate)) b: z.infer<typeof estimate>) {
    const { api, settings } = await this.service(b.sellerId);
    if (!settings.templates.length || b.recipient.carrier !== 'CDEK') throw new BadRequestException('Нет шаблона упаковки');
    return api.quote(b.recipient, settings.templates[0]);
  }
  private async load(sellerId: string, id: string) {
    const row = await this.db.buyRequest.findFirst({
      where: { id, sellerId, deliveryMethod: 'DELIVERY' },
      include: { items: { select: { price: true, listingId: true, listing: { select: { title: true } } } } },
    });
    if (!row) throw new NotFoundException();
    const a = recipient.safeParse(row.recipient).data,
      d = draft.safeParse(row.shipment).data;
    if (!d || a?.carrier !== 'CDEK') throw new BadRequestException('Сначала сохраните черновик СДЭК');
    const { api } = await this.service(sellerId);
    return { row, api, a, d };
  }
  @Post(':id/quote')
  async quote(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { api, a, d } = await this.load(u.id, id);
    return api.quote(a, d.parcel);
  }
  @Post(':id/register')
  async register(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(approve)) b: z.infer<typeof approve>) {
    const { row, api, a, d } = await this.load(u.id, id);
    if (row.eripStatus && row.eripStatus !== 'paid') throw new BadRequestException('Сначала подтвердите оплату по ЕРИП');
    if (a.payer === 'BUYER') throw new BadRequestException('При доставке за счёт покупателя оформите отправку вручную и согласуйте расчёт с перевозчиком');
    if (!api.cfg.live || !api.cfg.allowOrders || d.mode !== 'MANUAL' || d.preparedAt !== b.preparedAt || row.status !== 'WAITING_HANDOVER')
      throw new ConflictException('Регистрация недоступна. Обновите сделку');
    const route = await api.route(a);
    const order = { ...row, recipient: a, origin: d.origin, parcel: d.parcel };
    const payload = orderPayload(order, route, api.cfg.shipmentPoint);
    const lock = { ...d, mode: 'SUBMITTING' };
    const result = await this.db.buyRequest.updateMany({
      where: { id, sellerId: u.id, status: 'WAITING_HANDOVER', shipment: { equals: d } },
      data: { shipment: lock },
    });
    if (!result.count) throw new ConflictException('Черновик уже изменился');
    // Network timeouts are ambiguous. Never resubmit automatically.
    const externalId = await api.register(payload);
    const saved = await this.db.buyRequest.updateMany({
      where: { id, sellerId: u.id, shipment: { equals: lock } },
      data: { shipment: { ...d, mode: 'CDEK', externalId } },
    });
    if (!saved.count) throw new ConflictException('Проверьте заказ в кабинете СДЭК');
    return { externalId };
  }
  @Get(':id/status')
  async status(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { api, d } = await this.load(u.id, id);
    if (!d.externalId) throw new NotFoundException();
    return api.status(d.externalId);
  }
  @Post(':id/invoice')
  async invoice(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { api, d } = await this.load(u.id, id);
    if (!d.externalId) throw new NotFoundException();
    if (!d.invoiceId) {
      const invoiceId = await api.invoice(d.externalId);
      await this.db.buyRequest.updateMany({ where: { id, sellerId: u.id, shipment: { equals: d } }, data: { shipment: { ...d, invoiceId } } });
    }
    return { ok: true };
  }
  @Get(':id/invoice.pdf')
  async pdf(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const { api, d } = await this.load(u.id, id);
    if (!d.invoiceId) throw new NotFoundException();
    return new StreamableFile(await api.pdf(d.invoiceId), { type: 'application/pdf', disposition: 'attachment; filename="cdek.pdf"' });
  }
}
