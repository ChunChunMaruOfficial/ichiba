import { BadRequestException, Body, ConflictException, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { carrier, dispatch, parcel, recipient, providers } from './providers.js';

const draftInput = parcel.extend({ onlyNew: z.boolean().optional() });
const profile = z.object({
  revision: z.number().int().nonnegative(),
  addresses: z.array(recipient).max(15),
  dispatch: dispatch.nullable(),
  payer: z.enum(['BUYER', 'SELLER', 'CHOICE']).optional(),
  disabledCarriers: z.array(carrier).max(3).optional(),
});
const sellers = z.object({ ids: z.array(z.string().min(1).max(80)).max(100) });

import { accountFor } from './cdek.js';
import { checkoutOptions, shippingOptions } from './options.js';

@Controller('shipping')
export class ShippingController {
  constructor(private readonly db: PrismaService) {}

  @Get('profile')
  async get(@CurrentUser() user: AuthUser) {
    const row = await this.db.shippingProfile.findUnique({ where: { userId: user.id } });
    return { payer: row?.payer ?? 'CHOICE', disabledCarriers: row?.disabledCarriers ?? [], revision: row?.revision ?? 0, addresses: row?.addresses ?? [], dispatch: row?.dispatch ?? null, providers };
  }

  @Post('weight')
  async weight(@Body(new ZodPipe(sellers)) body: z.infer<typeof sellers>) {
    const id = body.ids[0];
    if (!id) return {};
    const row = await this.db.shippingProfile.findFirst({ where: { userId: id, user: { brandVerifiedAt: { not: null } } } });
    const settings = dispatch.safeParse(row?.dispatch).data;
    return settings?.carriers.includes('EUROPOST') ? { business: true, weight: settings.templates[0]?.weight } : {};
  }

  @Post('connections')
  async connections(@Body(new ZodPipe(sellers)) body: z.infer<typeof sellers>) {
    const enabled = await shippingOptions(this.db, body.ids);
    return Object.fromEntries(
      body.ids.map((id) => {
        const cfg = accountFor(id);
        return [id, cfg && enabled[id]?.includes('CDEK') ? { live: cfg.live, orders: cfg.live && cfg.allowOrders } : null];
      }),
    );
  }

  @Put('profile')
  async save(@CurrentUser() user: AuthUser, @Body(new ZodPipe(profile)) body: z.infer<typeof profile>) {
    const payer = body.payer ?? body.dispatch?.payer;
    const data = { payer, disabledCarriers: body.disabledCarriers, addresses: body.addresses, dispatch: body.dispatch ? { ...body.dispatch, payer } : Prisma.DbNull };
    try {
      if (body.revision === 0) await this.db.shippingProfile.create({ data: { userId: user.id, ...data } });
      else {
        const changed = await this.db.shippingProfile.updateMany({
          where: { userId: user.id, revision: body.revision },
          data: { ...data, revision: { increment: 1 } },
        });
        if (!changed.count) throw new ConflictException({ message: 'Данные изменились. Обновите страницу' });
      }
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ConflictException({ message: 'Обновите страницу и повторите' });
      throw e;
    }
    return this.get(user);
  }

  // Only enabled carriers and the payment rule are shared at checkout.
  @Post('checkout')
  checkout(@Body(new ZodPipe(sellers)) body: z.infer<typeof sellers>) {
    return checkoutOptions(this.db, body.ids);
  }

  @Post('options')
  options(@Body(new ZodPipe(sellers)) body: z.infer<typeof sellers>) {
    return shippingOptions(this.db, body.ids);
  }

  @Put(':id/draft')
  async draft(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(draftInput)) input: z.infer<typeof draftInput>,
  ) {
    const { onlyNew, ...box } = input;
    const row = await this.db.shippingProfile.findUnique({
      where: { userId: user.id },
      select: { dispatch: true },
    });
    if (!row?.dispatch) throw new BadRequestException({ message: 'Заполните данные отправителя в настройках' });
    const settings = dispatch.parse(row.dispatch);
    const order = await this.db.buyRequest.findFirst({ where: { id, sellerId: user.id }, select: { recipient: true } });
    const address = recipient.safeParse(order?.recipient);
    const origin = (address.success && settings.origins?.[address.data.carrier]) || settings.origin;
    const shipment = { mode: 'MANUAL', origin, parcel: box, preparedAt: new Date().toISOString() };
    const saved = await this.db.buyRequest.updateMany({
      where: {
        id,
        sellerId: user.id,
        status: 'WAITING_HANDOVER',
        deliveryMethod: 'DELIVERY',
        OR: onlyNew
          ? [{ shipment: { equals: Prisma.DbNull } }]
          : [{ shipment: { equals: Prisma.DbNull } }, { shipment: { path: ['mode'], equals: 'MANUAL' } }],
      },
      data: { shipment },
    });
    if (!saved.count) throw new ConflictException({ message: 'Отправление недоступно. Обновите заказ' });
    return shipment;
  }
}
