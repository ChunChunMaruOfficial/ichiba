import { articlePipe } from '../common/article.js';
import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import * as bcrypt from 'bcryptjs';
import type { Request } from 'express';
import { ADMIN_COOKIE, AuthUser, CurrentUser, forgetSessionStatus, fromLoopback } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.js';
import type { Prisma, ReportStatus } from '../generated/prisma/client.js';
import { stateOf } from '../telegram/admin/access.js';
import { cardInclude, serializeCard } from '../listings/listing.serializer.js';
import { photoUrls } from '../media/media.service.js';
import { ListingsService, marketOf } from '../listings/listings.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Reasons offered in the report modal (frame 20). */
const REPORT_REASONS = {
  LISTING: ['Подделка или копия бренда', 'Запрещённый товар', 'Фото не соответствует вещи', 'Мошенничество', 'Оскорбительное содержание', 'Другое'],
  USER: ['Мошенничество', 'Уводит сделку с площадки', 'Оскорбления в чате', 'Не выходит на связь после сделки', 'Спам', 'Другое'],
  REVIEW: ['Оскорбление', 'Не о товаре', 'Спам'],
};

const ReportDto = z.object({
  targetType: z.enum(['LISTING', 'USER', 'REVIEW']),
  targetId: z.string().min(1),
  reason: z.string().min(1, 'Выберите причину').max(100),
  comment: z.string().trim().max(1000).nullish(),
});

@Controller()
export class ReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('reports/reasons')
  reasons() {
    return REPORT_REASONS;
  }

  @Post('reports')
  @Throttle({ default: { limit: 10, ttl: 3600_000 } })
  async report(@CurrentUser() user: AuthUser, @Body(new ZodPipe(ReportDto)) dto: z.infer<typeof ReportDto>) {
    if (dto.targetType === 'USER') {
      const u = await this.prisma.user.findFirst({ where: { OR: [{ id: dto.targetId }, { username: dto.targetId.toLowerCase() }] }, select: { id: true } });
      if (!u) throw new NotFoundException({ message: 'Пользователь не найден' });
      if (u.id === user.id) throw new BadRequestException({ message: 'Нельзя пожаловаться на себя' });
      dto.targetId = u.id;
    } else if (dto.targetType === 'REVIEW') {
      const r = await this.prisma.review.findUnique({ where: { id: dto.targetId }, select: { sellerId: true, authorId: true } });
      if (!r) throw new NotFoundException({ message: 'Отзыв не найден' });
      if (!REPORT_REASONS.REVIEW.includes(dto.reason)) throw new BadRequestException('Выберите причину жалобы');
      if (r.authorId === user.id) throw new BadRequestException({ message: 'Это ваш отзыв' });
    } else if (!(await this.prisma.listing.findUnique({ where: { id: dto.targetId }, select: { id: true } }))) {
      throw new NotFoundException({ message: 'Такой вещи нет' });
    }
    const duplicate = await this.prisma.report.findFirst({ where: { reporterId: user.id, targetType: dto.targetType, targetId: dto.targetId, status: 'OPEN' } });
    if (!duplicate) await this.prisma.$transaction(async tx=>{
      await tx.report.create({data:{reporterId:user.id,targetType:dto.targetType,targetId:dto.targetId,reason:dto.reason,comment:dto.comment ?? null}});
      if(dto.targetType==='REVIEW') await tx.reviewAudit.create({data:{actorId:user.id,reviewId:dto.targetId,action:'report',reason:dto.reason}});
    });
    return { ok: true };
  }

  /** "Обжаловать" for a blocked listing goes to the same moderation queue. */
  @Post('listings/:id/appeal')
  async appeal(@CurrentUser() user: AuthUser, @Param('id', articlePipe) id: string, @Body(new ZodPipe(z.object({ comment: z.string().trim().min(5, 'Опишите, почему блокировка ошибочна').max(1000) }))) dto: { comment: string }) {
    const l = await this.prisma.listing.findUnique({ where: { id } });
    if (!l || l.sellerId !== user.id) throw new NotFoundException({ message: 'Такой вещи нет' });
    if (l.status !== 'BLOCKED') throw new BadRequestException({ message: 'Вещь не заблокирована' });
    const open = await this.prisma.report.findFirst({ where: { targetType: 'APPEAL', targetId: id, status: 'OPEN' } });
    if (open) throw new BadRequestException({ message: 'Обжалование уже на рассмотрении' });
    await this.prisma.report.create({ data: { reporterId: user.id, targetType: 'APPEAL', targetId: id, reason: 'Обжалование блокировки', comment: dto.comment } });
    return { ok: true };
  }
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * ADMIN role plus a valid admin session (password entered at /admin) for the same user. The role is read from the
   * database on every admin request, not from the session token: an admin whose role was taken away (or who was
   * blocked or deleted) loses the admin area at once, while the token they hold still says ADMIN.
   */
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<{ user?: AuthUser; cookies?: Record<string, string> }>();
    if (!req.user) throw new ForbiddenException({ message: 'Только для администраторов' });
    const account = await this.prisma.user.findUnique({ where: { id: req.user.id }, select: { role: true, blockedAt: true, deletedAt: true } });
    if (account?.role !== 'ADMIN' || account.blockedAt || account.deletedAt) throw new ForbiddenException({ message: 'Только для администраторов' });
    const token = req.cookies?.[ADMIN_COOKIE];
    const payload = token ? await this.jwt.verifyAsync<{ sub: string; purpose: string; via?: string }>(token).catch(() => null) : null;
    // An admin token minted by the Telegram bot works only for the bot's own loopback calls.
    if (payload?.via === 'tg' && !fromLoopback(req as unknown as Request)) throw new UnauthorizedException({ message: 'Войдите в админку', code: 'ADMIN_LOGIN' });
    if (payload?.purpose !== 'admin' || payload.sub !== req.user.id) throw new UnauthorizedException({ message: 'Войдите в админку', code: 'ADMIN_LOGIN' });
    return true;
  }
}

const ResolveDto = z.object({
  action: z.enum(['block', 'unblock', 'dismiss', 'block_user']),
  ground: z.enum(['Мат','Оскорбление','Спам']).optional(),
  reason: z.string().trim().max(300).nullish(),
});
const BlockDto = z.object({ reason: z.string().trim().min(3, 'Укажите причину').max(300) });
const MarketDto = z.object({ market: z.enum(['brands', 'resale']), reason: z.string().trim().max(300).nullish() });

/** Internal admin section of the same app (frame 30 item 7). */
/** The Telegram panel's PIN: exactly six digits; the account's password confirms the change. */
const PinDto = z.object({
  pin: z.string().regex(/^\d{6}$/, 'PIN — ровно шесть цифр'),
  password: z.string().min(1, 'Подтвердите паролем аккаунта'),
});
const PinDeleteDto = z.object({ password: z.string().min(1, 'Подтвердите паролем аккаунта') });

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly listings: ListingsService,
  ) {}

  /** The admin layout asks this to decide between the panel and the sign-in form. */
  @Get('session')
  session() {
    return { ok: true };
  }

  /** Is a bot PIN set for this admin's account (the Telegram panel asks before it opens). */
  @Get('pin')
  async pin(@CurrentUser() admin: AuthUser) {
    const u = await this.prisma.user.findUnique({ where: { id: admin.id }, select: { tgAdmin: true } });
    return { set: !!stateOf(u?.tgAdmin).pin?.hash };
  }

  /**
   * Sets the Telegram panel's PIN (6 digits). Only from the site, with the account's password confirmed here — the
   * password is never typed in the chat. Only the bcrypt hash is stored, in User.tgAdmin.pin; setting or changing
   * the PIN closes every open bot session at once.
   */
  @Post('pin')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 3600_000 } })
  async setPin(@CurrentUser() admin: AuthUser, @Body(new ZodPipe(PinDto)) dto: z.infer<typeof PinDto>) {
    const u = await this.prisma.user.findUnique({ where: { id: admin.id }, select: { passwordHash: true, tgAdmin: true } });
    if (!u?.passwordHash || !(await bcrypt.compare(dto.password, u.passwordHash))) throw new UnauthorizedException({ message: 'Неверный пароль аккаунта' });
    const s = stateOf(u.tgAdmin);
    await this.prisma.user.update({
      where: { id: admin.id },
      // The whole object at once: setting a PIN is rare and closes the session anyway, so a concurrent /lock loses
      // nothing (it wanted the session closed too).
      data: { tgAdmin: { ...s, pin: { hash: await bcrypt.hash(dto.pin, 10), at: new Date().toISOString() }, session: null, failed: null } as unknown as Prisma.InputJsonValue },
    });
    return { ok: true };
  }

  /** Removes the PIN: the panel then refuses to open until a new one is set on the site. */
  @Delete('pin')
  @HttpCode(200)
  async removePin(@CurrentUser() admin: AuthUser, @Body(new ZodPipe(PinDeleteDto)) dto: z.infer<typeof PinDeleteDto>) {
    const u = await this.prisma.user.findUnique({ where: { id: admin.id }, select: { passwordHash: true, tgAdmin: true } });
    if (!u?.passwordHash || !(await bcrypt.compare(dto.password, u.passwordHash))) throw new UnauthorizedException({ message: 'Неверный пароль аккаунта' });
    const s = stateOf(u.tgAdmin);
    await this.prisma.user.update({ where: { id: admin.id }, data: { tgAdmin: { ...s, pin: null, session: null, failed: null } as unknown as Prisma.InputJsonValue } });
    return { ok: true };
  }


  @Get('stats')
  async stats() {
    const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    const [users, newUsers, listingsByStatus, dealsByStatus, completedWeek, gmvWeek, openReports, publishedWeek] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
      this.prisma.listing.groupBy({ by: ['status'], _count: true }),
      this.prisma.buyRequest.groupBy({ by: ['status'], _count: true }),
      this.prisma.buyRequest.count({ where: { status: 'COMPLETED', completedAt: { gte: weekAgo } } }),
      this.prisma.buyRequest.aggregate({ where: { status: 'COMPLETED', completedAt: { gte: weekAgo } }, _sum: { priceTotal: true } }),
      this.prisma.report.count({ where: { status: 'OPEN' } }),
      this.prisma.listing.count({ where: { publishedAt: { gte: weekAgo } } }),
    ]);
    return {
      // North-star metric from frame 01: completed transactions per week.
      completedWeek,
      gmvWeek: gmvWeek._sum.priceTotal ?? 0,
      users,
      newUsers,
      publishedWeek,
      openReports,
      listingsByStatus: Object.fromEntries(listingsByStatus.map((r) => [r.status, r._count])),
      dealsByStatus: Object.fromEntries(dealsByStatus.map((r) => [r.status, r._count])),
    };
  }

  @Get('reports/:id/history')
  async reportHistory(@Param('id', ParseUUIDPipe) id: string) {
    const report = await this.prisma.report.findUnique({ where: { id }, select: { targetId: true, targetType: true } });
    if (!report) throw new NotFoundException();
    const targetType: Prisma.ReportWhereInput['targetType'] = report.targetType === 'APPEAL' || report.targetType === 'LISTING'
      ? { in: ['LISTING', 'APPEAL'] } : report.targetType;
    return this.prisma.report.findMany({
      where: { targetId: report.targetId, targetType, id: { not: id } },
      orderBy: { createdAt: 'desc' }, take: 3,
      select: { targetType: true, source: true, reason: true, comment: true, details: true, createdAt: true, status: true, resolution: true },
    });
  }

  @Get('reports')
  async reports(@Query('status') raw = 'OPEN') {
    const status: ReportStatus = (['OPEN', 'RESOLVED', 'REJECTED'] as const).find((s) => s === raw) ?? 'OPEN';
    const rows = await this.prisma.report.findMany({
      where: { status },
      include: { reporter: { select: { username: true } } },
      orderBy: { createdAt: status === 'OPEN' ? 'asc' : 'desc' },
      take: 100,
    });
    const listingIds = rows.filter((r) => r.targetType === 'LISTING' || r.targetType === 'APPEAL').map((r) => r.targetId);
    const userIds = rows.filter((r) => r.targetType === 'USER').map((r) => r.targetId);
    const reviewIds = rows.filter((r) => r.targetType === 'REVIEW').map((r) => r.targetId);
    const reviews = await this.prisma.review.findMany({ where: { id: { in: reviewIds } }, include: { author: { select: { username: true } }, seller: { select: { username: true } } } });
    const R = new Map(reviews.map((r) => [r.id, { id: r.id, rating: r.rating, text: r.text, reply: r.reply, hidden: r.hidden, author: r.author.username, seller: r.seller.username }]));
    const [listings, users, counts] = await Promise.all([
      this.prisma.listing.findMany({ where: { id: { in: listingIds } }, include: { ...cardInclude, photos: { orderBy: { order: 'asc' } } } }),
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, username: true, blockedAt: true, createdAt: true } }),
      this.prisma.report.groupBy({ by: ['targetId'], where: { targetId: { in: [...listingIds, ...userIds, ...reviewIds] } }, _count: true }),
    ]);
    const L = new Map(listings.map((l) => {
      const cover = l.photos.find(p => p.isCover) ?? l.photos[0];
      return [l.id, {
        ...serializeCard({ ...l, photos: cover ? [cover] : [] }),
        blockedReason: l.blockedReason,
        photoUrls: l.photos.map(p => photoUrls(p).l),
      }] as const;
    }));
    const U = new Map(users.map((u) => [u.id, u]));
    const C = new Map(counts.map((c) => [c.targetId, c._count]));
    return {
      items: rows.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        targetId: r.targetId,
        reason: r.reason,
        comment: r.comment,
        status: r.status,
        resolution: r.resolution,
        createdAt: r.createdAt,
        reporter: r.reporter?.username ?? null,
        source: r.source,
        details: r.details,
        reportsOnTarget: C.get(r.targetId) ?? 1,
        listing: L.get(r.targetId) ?? null,
        user: U.get(r.targetId) ?? null,
        review: R.get(r.targetId) ?? null,
      })),
    };
  }

  @Post('reports/:id/resolve')
  @HttpCode(200)
  async resolve(@CurrentUser() admin: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(ResolveDto)) dto: z.infer<typeof ResolveDto>) {
    const r = await this.prisma.report.findUnique({ where: { id } });
    if (!r) throw new NotFoundException({ message: 'Жалоба не найдена' });
    if (r.targetType === 'REVIEW') {
      // Reviews are hidden, never deleted: the rating is recalculated without them.
      if (dto.action === 'block' || dto.action === 'unblock') {
        const hidden=dto.action==='block';
        const ground=dto.ground ?? (['Оскорбление','Оскорбления','Спам','Мат'].includes(r.reason) ? r.reason : null);
        if(hidden && !ground) throw new BadRequestException('Для скрытия укажите мат, оскорбление или спам');
        const reason=[hidden ? ground : null,dto.reason || r.reason].filter(Boolean).join(' · ');
        await this.prisma.$transaction([
          this.prisma.review.update({where:{id:r.targetId},data:{hidden,moderation:hidden?'hidden':'clean'}}),
          this.prisma.reviewAudit.create({data:{actorId:admin.id,reviewId:r.targetId,action:hidden?'hide':'publish',reason}}),
          this.prisma.moderationAction.create({data:{moderatorId:admin.id,targetType:'REVIEW',targetId:r.targetId,action:hidden?'hide':'unhide',reason}}),
        ]);
      }
    } else {
      if (dto.action === 'block' && r.targetType !== 'USER') await this.blockListing(admin.id, r.targetId, dto.reason || r.reason);
      if (dto.action === 'unblock' && r.targetType !== 'USER') await this.unblockListing(admin.id, r.targetId, dto.reason);
    }
    if (dto.action === 'block_user') {
      const userId =
        r.targetType === 'USER'
          ? r.targetId
          : r.targetType === 'REVIEW'
            ? (await this.prisma.review.findUniqueOrThrow({ where: { id: r.targetId } })).authorId
            : (await this.prisma.listing.findUniqueOrThrow({ where: { id: r.targetId } })).sellerId;
      if (userId === admin.id) throw new ForbiddenException({ message: 'Нельзя заблокировать себя' });
      await this.blockUser(admin.id, userId, dto.reason || r.reason);
    }
    // Resolving one report closes all open reports of the same kind on the same target (a seller's appeal about a
    // listing is a separate matter from complaints about it).
    await this.prisma.report.updateMany({
      where: { targetType: r.targetType, targetId: r.targetId, status: 'OPEN' },
      data: { status: dto.action === 'dismiss' ? 'REJECTED' : 'RESOLVED', resolution: dto.reason || dto.action, resolvedAt: new Date() },
    });
    return { ok: true };
  }

  @Get('listings')
  async listingsList(@Query('status') raw = 'BLOCKED', @Query('q') q?: string) {
    // Unknown values would reach Prisma as an invalid enum and turn into a 500.
    const status = (['BLOCKED', 'PUBLISHED', 'HIDDEN', 'RESERVED', 'SOLD', 'DRAFT'] as const).find((s) => s === raw) ?? 'BLOCKED';
    const where: Prisma.ListingWhereInput = {
      status,
      ...(q ? { OR: [{ title: { contains: q, mode: 'insensitive' } }, { seller: { username: { contains: q.toLowerCase() } } }] } : {}),
    };
    const rows = await this.prisma.listing.findMany({ where, include: cardInclude, orderBy: { updatedAt: 'desc' }, take: 100 });
    return { items: rows.map((l) => ({ ...serializeCard(l), blockedReason: l.blockedReason, market: marketOf(l), marketByAdmin: l.marketByAdmin })) };
  }

  /**
   * Moves one item between the main catalogue and «Вторичка», by an admin's decision under the platform rules:
   * a reseller's new original item into the catalogue, a brand's worn item out of it. Logged like any moderation.
   */
  @Post('listings/:id/market')
  @HttpCode(200)
  async setMarket(@CurrentUser() admin: AuthUser, @Param('id', articlePipe) id: string, @Body(new ZodPipe(MarketDto)) dto: z.infer<typeof MarketDto>) {
    const l = await this.prisma.listing.findUnique({ where: { id }, select: { status: true, market: true, marketByAdmin: true } });
    if (!l || l.status === 'DELETED') throw new NotFoundException({ message: 'Такой вещи нет' });
    const market = dto.market === 'brands' ? 'CATALOG' : 'RESALE';
    if (l.market !== market || !l.marketByAdmin) {
      // Marked as the admin's choice: a later change of the seller's status or the item's condition won't move it.
      await this.prisma.listing.update({ where: { id }, data: { market, marketByAdmin: true } });
      await this.prisma.moderationAction.create({ data: { moderatorId: admin.id, targetType: 'LISTING', targetId: id, action: `market_${dto.market}`, reason: dto.reason ?? null } });
    }
    return { ok: true, market: dto.market };
  }

  @Post('listings/:id/block')
  @HttpCode(200)
  async block(@CurrentUser() admin: AuthUser, @Param('id', articlePipe) id: string, @Body(new ZodPipe(BlockDto)) dto: z.infer<typeof BlockDto>) {
    await this.blockListing(admin.id, id, dto.reason);
    return { ok: true };
  }

  @Post('listings/:id/unblock')
  @HttpCode(200)
  async unblock(@CurrentUser() admin: AuthUser, @Param('id', articlePipe) id: string) {
    await this.unblockListing(admin.id, id, null);
    return { ok: true };
  }

  @Get('moderation-log')
  async log() {
    return { items: await this.prisma.moderationAction.findMany({ orderBy: { at: 'desc' }, take: 100 }) };
  }

  private async blockListing(adminId: string, id: string, reason: string) {
    const l = await this.prisma.listing.findUnique({ where: { id } });
    if (!l) throw new NotFoundException({ message: 'Такой вещи нет' });
    if (l.status === 'RESERVED') throw new BadRequestException({ message: 'Идёт сделка — сначала разберите её' });
    await this.prisma.listing.update({ where: { id }, data: { status: 'BLOCKED', blockedReason: reason } });
    await this.listings.withdrawFromSale([id]);
    await this.listings.declinePendingRequests(id, 'Объявление снято модератором');
    await this.prisma.moderationAction.create({ data: { moderatorId: adminId, targetType: 'LISTING', targetId: id, action: 'block', reason } });
    await this.notifications.notify(l.sellerId, 'listing_blocked', { listingId: id, title: l.title, reason });
  }

  private async unblockListing(adminId: string, id: string, reason: string | null | undefined) {
    const l = await this.prisma.listing.findUnique({ where: { id } });
    if (!l || l.status !== 'BLOCKED') throw new BadRequestException({ message: 'Вещь не заблокирована' });
    await this.prisma.listing.update({ where: { id }, data: { status: 'PUBLISHED', blockedReason: null } });
    await this.prisma.moderationAction.create({ data: { moderatorId: adminId, targetType: 'LISTING', targetId: id, action: 'unblock', reason: reason ?? null } });
    await this.notifications.notify(l.sellerId, 'listing_unblocked', { listingId: id, title: l.title });
  }

  /** Blocked users can't sign in; their published items are hidden. */
  private async blockUser(adminId: string, userId: string, reason: string) {
    await this.prisma.user.update({ where: { id: userId }, data: { blockedAt: new Date(), sessionVersion: { increment: 1 } } });
    forgetSessionStatus(userId);
    await this.listings.hideForBlock(userId);
    await this.prisma.moderationAction.create({ data: { moderatorId: adminId, targetType: 'USER', targetId: userId, action: 'block', reason } });
  }
}
