import { identitySelect, publicIdentity } from '../users/public-name.js';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  UploadedFiles,
  UseInterceptors,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { FilesInterceptor } from '@nestjs/platform-express';
import { alertFlag, audit, enqueue, lockedReview, verdict } from './workflow.js';
import { ReviewStorage } from './storage.js';
import { AuthUser, CurrentUser, Public } from '../auth/auth.guard.js';
import { withJobLock } from '../common/job-lock.js';
import { ZodPipe } from '../common/zod.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.js';
import { PUBLIC_PROFILE, visibleProfile } from '../users/visibility.js';

const EDIT_WINDOW_MS = 14 * 24 * 3600 * 1000;
const REMIND_AFTER_MS = 3 * 24 * 3600 * 1000;

const REVIEW_TAGS = {
  as_described: { label: 'Как в описании', positive: true },
  fast: { label: 'Быстро передал', positive: true },
  polite: { label: 'Вежливый продавец', positive: true },
  packaging: { label: 'Хорошая упаковка', positive: true },
  bad_description: { label: 'Не как в описании', positive: false },
  late: { label: 'Долго передавал', positive: false },
  rude: { label: 'Невежливый', positive: false },
} as const;
type Tag = keyof typeof REVIEW_TAGS;
const TAG_KEYS = Object.keys(REVIEW_TAGS) as [Tag, ...Tag[]];

const ReviewDto = z.object({
  orderItemId: z.uuid().optional(),
  fit: z.enum(['small', 'true', 'large']).optional(),
  height: z.coerce.number().int().min(40).max(260).optional(),
  weight: z.coerce.number().int().min(10).max(400).optional(),
  rating: z.coerce.number().int().min(1, 'Поставьте оценку').max(5),
  tags: z.array(z.enum(TAG_KEYS)).max(4).default([]),
  text: z.string().trim().max(1000, 'До 1000 символов').nullish(),
});
const CreateReviewDto = ReviewDto.extend({
  text: z.string().trim().min(1, 'Напишите отзыв').max(1000),
  fit: z.enum(['small', 'true', 'large']),
});
const SellerRatingDto = ReviewDto.pick({ rating: true }).extend({ text: z.string().trim().max(300).optional() });
const ReplyDto = z.object({ text: z.string().trim().min(2, 'Напишите ответ').max(1000, 'До 1000 символов') });

export const reviewInclude = {
  thread: { select: { kind: true } },
  author: {
    select: {
      username: true, ...identitySelect,
      // Есть ли у автора живой гардероб (публичные объявления): только тогда его ник в отзыве — ссылка.
      _count: { select: { listings: { where: { status: 'PUBLISHED', hiddenByAdmin: false, seller: PUBLIC_PROFILE } } } },
    },
  },
  listing: { select: { id: true, title: true } },
} satisfies Prisma.ReviewInclude;
type ReviewRow = Prisma.ReviewGetPayload<{ include: typeof reviewInclude }>;

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger('Reviews');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly redis: RedisService,
    private readonly storage: ReviewStorage,
  ) {}

  serialize(r: ReviewRow, viewerId?: string) {
    return {
      id: r.id,
      dispute: r.thread?.kind === 'dispute',
      rating: r.rating,
      tags: r.tags
        .filter((t): t is Tag => t in REVIEW_TAGS)
        .map((t) => ({ key: t, label: REVIEW_TAGS[t].label, positive: REVIEW_TAGS[t].positive })),
      text: r.hidden && viewerId !== r.authorId ? null : r.text,
      size: r.size,
      color: r.color,
      variantId: r.variantId,
      fit: r.fit,
      height: r.height,
      weight: r.weight,
      photos: r.hidden && viewerId !== r.authorId ? [] : r.photos,
      moderation: r.moderation,
      replyModeration: viewerId === r.sellerId ? r.replyModeration : undefined,
      reply: r.replyModeration === 'clean' ? r.reply : null,
      repliedAt: r.repliedAt,
      createdAt: r.createdAt,
      // Changed after it was written. The seller's reply also bumps updatedAt, so an update within seconds of the
      // reply is the reply itself; an edit after the reply still shows (that is the one readers need to know about).
      edited:
        r.updatedAt.getTime() - r.createdAt.getTime() > 60_000 && (!r.repliedAt || r.updatedAt.getTime() - r.repliedAt.getTime() > 5_000),
      author: r.author.username, authorName: publicIdentity(r.author).displayName,
      // Ник в отзыве ведёт на гардероб только когда есть что показывать: живые публичные объявления.
      authorHasWardrobe: r.author._count.listings > 0,
      listing: r.listing ? { id: r.listing.id, title: r.listing.title } : null,
      mine: viewerId === r.authorId,
      canEdit: viewerId === r.authorId && Date.now() - r.createdAt.getTime() < EDIT_WINDOW_MS,
      canReply: viewerId === r.sellerId && !r.hidden,
      isSeller: viewerId === r.sellerId,
    };
  }

  async rateSeller(buyerId: string, requestId: string, dto: z.infer<typeof SellerRatingDto>, files: Express.Multer.File[] = []) {
    const text = dto.text || null;
    const moderation = verdict(text ?? '');
    const photos: string[] = [];
    try {
      if (files.length) {
        const order = await this.prisma.buyRequest.findFirst({ where: { id: requestId, buyerId }, select: { status: true } });
        if (!order) throw new ForbiddenException('Оценку оставляет покупатель');
        if (order.status !== 'COMPLETED') throw new ConflictException('Сначала завершите сделку');
        for (const file of files) photos.push(await this.storage.save(file.buffer, file.mimetype));
      }
      const saved = await this.prisma.$transaction(async (tx) => {
        const [order] = await tx.$queryRaw<{ sellerId: string; status: string }[]>`
          SELECT "sellerId", status FROM "BuyRequest" WHERE id=${requestId} AND "buyerId"=${buyerId} FOR UPDATE`;
        if (!order) throw new ForbiddenException('Оценку оставляет покупатель');
        if (order.status !== 'COMPLETED') throw new ConflictException('Сначала завершите сделку');
        if (await tx.review.findFirst({ where: { requestId, orderItemId: null, listingId: null } })) {
          throw new ConflictException('Вы уже оценили продавца');
        }
        const row = await tx.review.create({
          data: { requestId, sellerId: order.sellerId, authorId: buyerId, rating: dto.rating, text, photos, hasPhotos: !!photos.length, tags: [], moderation, hidden: moderation === 'flagged' },
          include: reviewInclude,
        });
        await audit(tx, buyerId, row.id, 'create');
        if (row.hidden) await alertFlag(tx, row.id);
        else await enqueue(tx, 'review:' + row.id, 'Новая оценка продавца · ' + row.rating + '/5', [row.sellerId]);
        return row;
      });
      return { rating: saved.rating };
    } catch (error) {
      await Promise.allSettled(photos.map(key => this.storage.remove(key)));
      throw error;
    }
  }

  async create(buyerId: string, requestId: string, dto: z.infer<typeof CreateReviewDto>, files: Express.Multer.File[] = []) {
    const request = await this.prisma.buyRequest.findUnique({
      where: { id: requestId },
      include: { items: true, buyer: { select: { username: true, ...identitySelect } } },
    });
    if (!request || request.buyerId !== buyerId) throw new ForbiddenException('Отзыв оставляет покупатель');
    const item = dto.orderItemId
      ? request.items.find((i) => i.id === dto.orderItemId)
      : request.items.length === 1
        ? request.items[0]
        : null;
    if (!item) throw new BadRequestException('Выберите позицию покупки');
    if (!item.invitedAt || request.status !== 'COMPLETED') throw new ConflictException('Сначала подтвердите сделку');
    const moderation = verdict(dto.text ?? '');
    const photos: string[] = [];
    let saved: ReviewRow;
    try {
      for (const file of files) photos.push(await this.storage.save(file.buffer));
      saved = await this.prisma.$transaction(async (tx) => {
        // Serialize duplicate submissions with completion and any concurrent deal transition.
        const eligible = await tx.$queryRaw<{ id: string }[]>`SELECT i.id FROM "BuyRequestItem" i JOIN "BuyRequest" r ON r.id=i."requestId"
          WHERE i.id=${item.id} AND r."buyerId"=${buyerId} AND r.status='COMPLETED' AND i."invitedAt" IS NOT NULL FOR UPDATE OF r,i`;
        if (!eligible.length) throw new ConflictException('Покупка не подтверждена');
        if (await tx.review.findUnique({ where: { orderItemId: item.id }, select: { id: true } }))
          throw new ConflictException('Об этой позиции уже есть отзыв');
        const row = await tx.review.create({
          data: {
            requestId,
            orderItemId: item.id,
            listingId: item.listingId,
            variantId: item.variantId,
            size: item.purchasedSize,
            color: item.purchasedColor,
            authorId: buyerId,
            sellerId: request.sellerId,
            rating: dto.rating,
            tags: dto.tags,
            text: dto.text,
            fit: dto.fit,
            height: dto.height,
            weight: dto.weight,
            photos,
            hasPhotos: !!photos.length,
            moderation,
            hidden: moderation === 'flagged',
          },
          include: reviewInclude,
        });
        await audit(tx, buyerId, row.id, 'create');
        if (moderation === 'flagged') await alertFlag(tx, row.id);
        else
          await enqueue(tx, 'review:' + row.id, 'Новый отзыв о товаре «' + row.listing?.title + '» · ' + row.rating + '/5', [row.sellerId]);
        return row;
      });
    } catch (e) {
      await Promise.allSettled(photos.map((key) => this.storage.remove(key)));
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('Об этой позиции уже есть отзыв');
      throw e;
    }
    if (!saved.hidden)
      await this.notifications
        .notify(saved.sellerId, 'review_new', {
          reviewId: saved.id,
          requestId,
          listingId: item.listingId,
          title: saved.listing?.title,
          rating: saved.rating,
          buyer: request.buyer.username, actorName: publicIdentity(request.buyer).displayName,
        })
        .catch((e) => this.logger.warn(String(e)));
    return this.serialize(saved, buyerId);
  }

  async update(buyerId: string, id: string, dto: z.infer<typeof ReviewDto>) {
    return this.prisma.$transaction(async (tx) => {
      const r = await lockedReview(tx, id);
      if (r.authorId !== buyerId) throw new ForbiddenException();
      if (Date.now() - r.createdAt.getTime() > EDIT_WINDOW_MS) throw new ConflictException('Срок редактирования истёк');
      const moderation = verdict(dto.text ?? '');
      const updated = await tx.review.update({
        where: { id },
        data: {
          rating: dto.rating,
          text: dto.text,
          tags: dto.tags,
          height: dto.height,
          weight: dto.weight,
          fit: dto.fit,
          hidden: r.hidden || moderation === 'flagged',
          moderation: r.hidden ? r.moderation : moderation,
        },
        include: reviewInclude,
      });
      if (moderation === 'flagged') await alertFlag(tx, id);
      await audit(tx, buyerId, id, 'edit');
      return this.serialize(updated, buyerId);
    });
  }

  async reply(sellerId: string, id: string, text: string) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const r = await lockedReview(tx, id);
      if (r.sellerId !== sellerId || r.hidden) throw new ForbiddenException();
      const moderation = verdict(text);
      const updated = await tx.review.update({
        where: { id },
        data: { reply: text, repliedAt: r.repliedAt ?? new Date(), replyModeration: moderation },
        include: reviewInclude,
      });
      if (moderation === 'flagged') await alertFlag(tx, id);
      await audit(tx, sellerId, id, 'reply');
      return { row: updated, notify: moderation==='clean' && (!r.reply || r.replyModeration!=='clean') };
    });
    if (updated.notify)
      await this.notifications.notify(updated.row.authorId, 'review_reply', {
        reviewId: id,
        requestId: updated.row.requestId,
        title: updated.row.listing?.title,
      }).catch(e=>this.logger.warn(String(e)));
    return this.serialize(updated.row, sellerId);
  }

  /** Public reviews of a seller with a rating summary; newest first, cursor by createdAt. */
  async forSeller(username: string, viewerId: string | undefined, opts: { before?: Date; rating?: number }) {
    const seller = await visibleProfile(this.prisma, username, viewerId);
    const where: Prisma.ReviewWhereInput = { sellerId: seller.id, hidden: false };
    const [rows, groups] = await Promise.all([
      this.prisma.review.findMany({
        where: { ...where, rating: opts.rating, createdAt: opts.before ? { lt: opts.before } : undefined },
        include: reviewInclude,
        orderBy: { createdAt: 'desc' },
        take: 21,
      }),
      this.prisma.review.groupBy({ by: ['rating'], where, _count: true }),
    ]);
    const tagRows = await this.prisma.review.findMany({ where, select: { tags: true }, take: 500, orderBy: { createdAt: 'desc' } });
    const count = groups.reduce((s, g) => s + g._count, 0);
    const avg = count ? groups.reduce((s, g) => s + g.rating * g._count, 0) / count : 0;
    const tagCounts = new Map<string, number>();
    for (const t of tagRows.flatMap((r) => r.tags)) tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    return {
      summary: {
        avg: Math.round(avg * 10) / 10,
        count,
        distribution: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: groups.find((g) => g.rating === stars)?._count ?? 0 })),
        topTags: [...tagCounts.entries()]
          .filter(([k]) => k in REVIEW_TAGS && REVIEW_TAGS[k as Tag].positive)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([k, n]) => ({ key: k, label: REVIEW_TAGS[k as Tag].label, count: n })),
      },
      items: rows.slice(0, 20).map((r) => this.serialize(r, viewerId)),
      hasMore: rows.length > 20,
    };
  }

  /** One reminder 3 days after completion if the buyer hasn't reviewed yet. */
  @Cron(CronExpression.EVERY_HOUR)
  remind() {
    return withJobLock(this.redis, 'reviews.remind', 3600_000, async () => {
      const due = await this.prisma.buyRequest.findMany({
        where: {
          status: 'COMPLETED',
          completedAt: { lt: new Date(Date.now() - REMIND_AFTER_MS), gt: new Date(Date.now() - REMIND_AFTER_MS - 24 * 3600 * 1000) },
          items: { some: { invitedAt: { not: null }, review: null } },
        },
        select: {
          id: true,
          buyerId: true,
          seller: { select: { username: true, ...identitySelect } },
          items: { take: 1, select: { listing: { select: { id: true, title: true } } } },
        },
        take: 200,
      });
      let sent = 0;
      for (const r of due) {
        const already = await this.prisma.notification.count({
          where: { userId: r.buyerId, type: 'review_request', payload: { path: ['requestId'], equals: r.id } },
        });
        if (already >= 2) continue;
        await this.notifications.notify(r.buyerId, 'review_request', {
          requestId: r.id,
          listingId: r.items[0]?.listing.id,
          title: r.items[0]?.listing.title,
          seller: r.seller.username, actorName: publicIdentity(r.seller).displayName,
          reminder: true,
        });
        sent++;
      }
      if (sent) this.logger.log(`review reminders: ${sent}`);
    });
  }
}

@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get('reviews/tags')
  @Public()
  tags() {
    return Object.entries(REVIEW_TAGS).map(([key, v]) => ({ key, ...v }));
  }

  @Public()
  @Get('users/:username/reviews')
  list(
    @CurrentUser() user: AuthUser | undefined,
    @Param('username') username: string,
    @Query('before') before?: string,
    @Query('rating') rating?: string,
  ) {
    const r = Number(rating);
    const cursor = before ? new Date(before) : undefined;
    if (cursor && Number.isNaN(cursor.getTime())) throw new BadRequestException({ message: 'Некорректная дата' });
    return this.reviews.forSeller(username, user?.id, { before: cursor, rating: Number.isInteger(r) && r >= 1 && r <= 5 ? r : undefined });
  }

  @Post('requests/:id/seller-rating')
  @UseInterceptors(FilesInterceptor('photos', 5, { limits: { fileSize: 5 * 1024 * 1024, fields: 2, fieldSize: 2048, parts: 8 } }))
  @Throttle({ default: { limit: 30, ttl: 3600_000 } })
  rateSeller(@UploadedFiles() files: Express.Multer.File[] | undefined, @CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(SellerRatingDto)) dto: z.infer<typeof SellerRatingDto>) {
    return this.reviews.rateSeller(user.id, id, dto, files);
  }

  @Post('requests/:id/review')
  @UseInterceptors(FilesInterceptor('photos', 5, { limits: { fileSize: 5 * 1024 * 1024, fields: 12, fieldSize: 8192, parts: 17 } }))
  @Throttle({ default: { limit: 30, ttl: 3600_000 } })
  create(
    @UploadedFiles() files: Express.Multer.File[],
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(CreateReviewDto)) dto: z.infer<typeof CreateReviewDto>,
  ) {
    return this.reviews.create(user.id, id, dto, files);
  }

  @Patch('reviews/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ReviewDto)) dto: z.infer<typeof ReviewDto>,
  ) {
    return this.reviews.update(user.id, id, dto);
  }

  @Post('reviews/:id/reply')
  reply(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(ReplyDto)) dto: z.infer<typeof ReplyDto>) {
    return this.reviews.reply(user.id, id, dto.text);
  }
}
