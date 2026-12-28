import { articlePipe } from '../common/article.js';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AuthUser, CurrentUser, Public } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.js';
import type { Prisma } from '../generated/prisma/client.js';
import { AdminGuard } from '../moderation/moderation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { responsible } from './metrics.js';
import { photoUrls } from '../media/media.service.js';
import { ReviewsService, reviewInclude as include } from './reviews.js';
import { ReviewStorage } from './storage.js';
import { audit, closeDispute, enqueue, lockedReview, messageBody, openDispute, resolution, writeMessage } from './workflow.js';

const page = z.coerce.number().int().min(1).max(100000).default(1);
const range = z.coerce.number().int().nonnegative().max(400).optional();
const filters = z
  .object({
    page,
    sort: z.enum(['new', 'photo', 'no_photo', 'rating']).default('new'),
    size: z.string().max(80).optional(),
    variant: z.string().max(80).optional(),
    photos: z.enum(['true', 'false']).optional(),
    heightMin: range,
    heightMax: range,
    weightMin: range,
    weightMax: range,
  })
  .refine((q) => (q.heightMin ?? 0) <= (q.heightMax ?? 400) && (q.weightMin ?? 0) <= (q.weightMax ?? 400), 'Проверьте границы диапазона');
const sellerFilters = z.object({ page, filter: z.enum(['all', 'unanswered', 'low', 'dispute']).default('all') });
const visible: Prisma.ReviewWhereInput = {
  hidden: false,
  moderation: 'clean',
  listing: {
    status: { in: ['PUBLISHED', 'SOLD', 'RESERVED'] },
    hiddenByAdmin: false,
    seller: { deletedAt: null, blockedAt: null, listingsHiddenAt: null },
  },
};

@Controller()
export class ProductReviewsController {
  constructor(
    private db: PrismaService,
    private reviews: ReviewsService,
    private storage: ReviewStorage,
  ) {}
  @Public()
  @Get('listings/:id/reviews')
  async product(
    @Param('id', articlePipe) id: string,
    @Query(new ZodPipe(filters)) q: z.infer<typeof filters>,
    @CurrentUser() user?: AuthUser,
  ) {
    const base = { ...visible, listingId: id };
    const where = {
      ...base,
      size: q.size,
      variantId: q.variant,
      hasPhotos: q.photos === 'true' ? true : undefined,
      height: q.heightMin !== undefined || q.heightMax !== undefined ? { gte: q.heightMin, lte: q.heightMax } : undefined,
      weight: q.weightMin !== undefined || q.weightMax !== undefined ? { gte: q.weightMin, lte: q.weightMax } : undefined,
    };
    const orderBy: Prisma.ReviewOrderByWithRelationInput[] = [];
    if (q.sort === 'photo' || q.sort === 'no_photo') orderBy.push({ hasPhotos: q.sort === 'photo' ? 'desc' : 'asc' });
    if (q.sort === 'rating') orderBy.push({ rating: 'desc' });
    orderBy.push({ createdAt: 'desc' }, { id: 'desc' });
    const [rows, total, stats, variants] = await Promise.all([
      this.db.review.findMany({ where, include, orderBy, skip: (q.page - 1) * 20, take: 20 }),
      this.db.review.count({ where }),
      this.db.review.aggregate({ where: base, _avg: { rating: true }, _count: true }),
      this.db.review.findMany({
        where: base,
        distinct: ['variantId'],
        select: { variantId: true, size: true, color: true },
      }),
    ]);
    const listing = await this.db.listing.findFirst({
      where: {
        id,
        status: { in: ['PUBLISHED', 'SOLD', 'RESERVED'] },
        hiddenByAdmin: false,
        seller: { deletedAt: null, blockedAt: null, listingsHiddenAt: null },
      },
      select: { sellerId: true },
    });
    const metric = listing ? await this.db.sellerMetrics.findUnique({ where: { sellerId: listing.sellerId } }) : null;
    return {
      items: rows.map((r) => this.reviews.serialize(r, user?.id)),
      total,
      avg: stats._avg.rating,
      count: stats._count,
      variants,
      responsible: responsible(metric),
    };
  }

  @Public()
  @Get('review-photos/:key')
  async photo(@Param('key', new ZodPipe(z.union([z.uuid(), z.string().regex(/^seller-[a-f0-9-]{36}(?:\.mp4)?$/)]))) key: string, @Res({ passthrough: true }) res: Response) {
    const access: Prisma.ReviewWhereInput = key.startsWith('seller-') ? {
      listingId: null, orderItemId: null, hidden: false, moderation: 'clean',
      seller: { deletedAt: null, blockedAt: null, listingsHiddenAt: null },
    } : visible;
    if (!(await this.db.review.findFirst({ where: { ...access, photos: { has: key } }, select: { id: true } })))
      throw new NotFoundException();
    res.setHeader('Cache-Control', 'private, no-store');
    const bytes = await this.storage.read(key);
    if (!key.endsWith('.mp4')) return new StreamableFile(bytes, { type: 'image/webp' });
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const ranges = res.req.range(bytes.length);
    if (ranges === -1) {
      res.status(416).setHeader('Content-Range', 'bytes */' + bytes.length);
      return new StreamableFile(Buffer.alloc(0));
    }
    if (Array.isArray(ranges) && ranges.type === 'bytes' && ranges.length === 1) {
      const { start, end } = ranges[0];
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
      return new StreamableFile(bytes.subarray(start, end + 1), { type: 'video/mp4' });
    }
    return new StreamableFile(bytes, { type: 'video/mp4' });
  }

  @Get('seller/reviews')
  async seller(@CurrentUser() user: AuthUser, @Query(new ZodPipe(sellerFilters)) q: z.infer<typeof sellerFilters>) {
    const where: Prisma.ReviewWhereInput = { sellerId: user.id, hidden: false };
    if (q.filter === 'unanswered') where.OR = [{ reply: null }, { replyModeration: { not: 'clean' } }];
    if (q.filter === 'low') where.rating = { lte: 2 };
    if (q.filter === 'dispute') {
      delete where.hidden;
      where.thread = { kind: 'dispute' };
    }
    const [rows, total, metric, avg] = await Promise.all([
      this.db.review.findMany({
        where,
        include: {
          ...include,
          listing: { select: {
            ...include.listing.select,
            photos: { orderBy: [{ isCover: 'desc' }, { order: 'asc' }], take: 1, select: { key: true, provider: true } },
          } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * 20,
        take: 20,
      }),
      this.db.review.count({ where }),
      this.db.sellerMetrics.findUnique({ where: { sellerId: user.id } }),
      this.db.review.aggregate({ where: { sellerId: user.id, hidden: false }, _avg: { rating: true } }),
    ]);
    return {
      items: rows.map((r) => {
        const review = this.reviews.serialize(r, user.id);
        const cover = r.listing?.photos[0];
        return review.listing && cover
          ? { ...review, listing: { ...review.listing, thumbnail: photoUrls(cover).s } }
          : review;
      }),
      total,
      metric,
      avg: avg._avg.rating,
      responsible: responsible(metric),
    };
  }
  @Get('reviews/:id/thread')
  async thread(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const r = await this.db.review.findUnique({ where: { id }, select: { authorId: true, sellerId: true } });
    if (!r || ![r.authorId, r.sellerId].includes(user.id)) throw new ForbiddenException();
    return {
      buyerId: r.authorId,
      sellerId: r.sellerId,
      thread: await this.db.reviewThread.findUnique({ where: { reviewId: id } }),
      messages: await this.db.reviewMessage.findMany({
        where: { reviewId: id, OR: [{ moderation: 'clean' }, { authorId: user.id }] },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    };
  }
  @Post('reviews/:id/messages')
  message(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(messageBody)) b: z.infer<typeof messageBody>,
  ) {
    return this.db.$transaction((tx) => writeMessage(tx, id, u.id, b.text));
  }
  @Post('reviews/:id/dispute')
  dispute(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.$transaction((tx) => openDispute(tx, id, u.id));
  }
}

const moderation = z
  .object({
    target: z.enum(['review', 'reply', 'message']),
    messageId: z.uuid().optional(),
    ground: z.enum(['Мат','Оскорбление','Спам']).optional(),
    action: z.enum(['publish', 'hide']),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((b) => b.target !== 'message' || !!b.messageId)
  .refine((b) => b.action !== 'hide' || !!b.ground,'Укажите основание для скрытия');
@Controller('admin/product-reviews')
@UseGuards(AdminGuard)
export class ReviewAdminController {
  constructor(private db: PrismaService) {}
  @Get('disputes')
  disputes(@Query(new ZodPipe(z.object({ page }))) q: { page: number }) {
    return this.db.reviewThread.findMany({
      where: { kind: 'dispute', status: { not: 'closed' } },
      orderBy: { reviewId: 'asc' },
      skip: (q.page - 1) * 50,
      take: 50,
    });
  }
  @Get('flagged')
  async flagged() {
    return {
      reviews: await this.db.review.findMany({ where: { OR: [{ moderation: 'flagged' }, { replyModeration: 'flagged' }] }, take: 100 }),
      messages: await this.db.reviewMessage.findMany({ where: { moderation: 'flagged' }, take: 100 }),
    };
  }
  @Get(':id/thread')
  async thread(@Param('id', ParseUUIDPipe) id: string) {
    return {
      review: await this.db.review.findUnique({ where: { id } }),
      thread: await this.db.reviewThread.findUnique({ where: { reviewId: id } }),
      messages: await this.db.reviewMessage.findMany({ where: { reviewId: id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    };
  }
  @Post(':id/messages')
  message(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(messageBody)) b: z.infer<typeof messageBody>,
  ) {
    return this.db.$transaction((tx) => writeMessage(tx, id, u.id, b.text, true));
  }
  @Post(':id/close')
  close(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(resolution)) b: z.infer<typeof resolution>) {
    return this.db.$transaction((tx) => closeDispute(tx, id, u.id, b));
  }
  @Post(':id/moderate')
  moderate(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(moderation)) b: z.infer<typeof moderation>,
  ) {
    return this.db.$transaction(async (tx) => {
      const r = await lockedReview(tx, id);
      const state = b.action === 'publish' ? 'clean' : 'hidden';
      if (b.target === 'reply' && !r.reply) throw new NotFoundException('Ответ отсутствует');
      if (b.target === 'message') {
        const result = await tx.reviewMessage.updateMany({ where: { id: b.messageId, reviewId: id }, data: { moderation: state } });
        if (!result.count) throw new NotFoundException();
        if (state === 'clean') await enqueue(tx, 'message:' + b.messageId, 'Новое сообщение по отзыву ' + id, [r.sellerId]);
      } else {
        await tx.review.update({
          where: { id },
          data: b.target === 'reply' ? { replyModeration: state } : { moderation: state, hidden: state !== 'clean' },
        });
        if (b.target === 'review' && state === 'clean') await enqueue(tx, 'review:' + id, 'Опубликован отзыв о товаре', [r.sellerId]);
      }
      await audit(tx, u.id, id, b.action + '_' + b.target + (b.messageId ? ':' + b.messageId : ''), (b.ground ? b.ground + ' · ' : '') + b.reason);
      return { ok: true };
    });
  }
}
