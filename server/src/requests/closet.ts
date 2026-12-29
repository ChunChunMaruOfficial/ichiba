import { BadRequestException, Body, Controller, Delete, Get, Param, Post, Header } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import sharp from 'sharp';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client.js';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.js';
import { withJobLock } from '../common/job-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ListingsService } from '../listings/listings.service.js';
import { SearchQuery } from '../listings/listings.dto.js';
import { createStorage } from '../media/storage.js';
import { fetchCloudinaryImage } from '../media/cloudinary.js';

const label = z.string().trim().min(1).max(160);
const look = z.object({ label, ids: z.array(z.string().uuid()).min(2).max(6) });
const search = z.object({ label, query: z.string().min(2).max(1400) });
const owned = (buyerId: string) => ({ item: { request: { buyerId, status: 'COMPLETED' as const } } });

@Controller('closet')
export class ClosetController {
  constructor(
    private db: PrismaService,
    private listings: ListingsService,
    private redis: RedisService,
    private notifications: NotificationsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async index(@CurrentUser() user: AuthUser) {
    const cards = await this.db.closetCard.findMany({
      where: owned(user.id),
      orderBy: { item: { request: { completedAt: 'desc' } } },
      select: {
        id: true,
        fields: true,
        cover: true,
        item: { select: { price: true, request: { select: { completedAt: true } } } },
      },
    });
    return cards.map(({ item, ...card }) => ({ ...card, price: item.price, date: item.request.completedAt }));
  }

  @Get('overview')
  @Header('Cache-Control', 'private, no-store')
  async overview(@CurrentUser() user: AuthUser) {
    const where = owned(user.id);
    const [count, pieces, searches, looks, latest] = await Promise.all([
      this.db.closetCard.count({ where }),
      this.db.closetCard.findMany({
        where,
        orderBy: { item: { request: { completedAt: 'desc' } } },
        take: 3,
        select: { cover: true },
      }),
      this.db.wardrobeNote.findMany({
        where: { userId: user.id, kind: 'search' },
        orderBy: { created: 'desc' },
        select: { label: true },
      }),
      this.db.wardrobeNote.count({ where: { userId: user.id, kind: 'look' } }),
      this.db.wardrobeNote.findFirst({
        where: { userId: user.id, kind: 'look' },
        orderBy: { created: 'desc' },
        select: { label: true, ids: true },
      }),
    ]);
    const outfit = latest
      ? await this.db.closetCard.findMany({
          where: { ...where, id: { in: latest.ids.slice(0, 3) } },
          select: { cover: true },
        })
      : [];
    return { count, pieces, searches, looks, latest: latest?.label, outfit };
  }

  @Get('card/:id')
  @Header('Cache-Control', 'private, no-store')
  card(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.db.closetCard.findFirstOrThrow({ where: { id, ...owned(user.id) }, select: { fields: true } });
  }

  @Get('notes')
  @Header('Cache-Control', 'private, no-store')
  notes(@CurrentUser() user: AuthUser) {
    return this.db.wardrobeNote.findMany({ where: { userId: user.id }, orderBy: { created: 'desc' } });
  }

  @Delete('notes/:id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.db.wardrobeNote.deleteMany({ where: { userId: user.id, id } });
  }

  @Post('look')
  async outfit(@CurrentUser() user: AuthUser, @Body(new ZodPipe(look)) body: z.infer<typeof look>) {
    const userId = user.id,
      kind = 'look',
      query = [...body.ids].sort().join(',');
    const count = await this.db.closetCard.count({ where: { id: { in: body.ids }, ...owned(userId) } });
    if (count !== body.ids.length) throw new BadRequestException('Выберите свои вещи');
    return this.db.wardrobeNote.upsert({
      where: { userId_kind_query: { userId, kind, query } },
      create: { userId, kind, query, ...body },
      update: body,
    });
  }

  private async matches(query: string, userId: string) {
    const parsed = SearchQuery.safeParse(Object.fromEntries(new URLSearchParams(query)));
    if (!parsed.success || parsed.data.ids) throw new BadRequestException('Проверьте фильтры');
    const result = await this.listings.search({ ...parsed.data, sort: 'new', offset: 0, limit: 24 }, userId);
    return result.items;
  }

  @Post('search')
  async save(@CurrentUser() user: AuthUser, @Body(new ZodPipe(search)) body: z.infer<typeof search>) {
    const userId = user.id,
      kind = 'search';
    const params = new URLSearchParams(body.query);
    params.delete('from');
    for (const key of params.keys())
      if (!Object.hasOwn(SearchQuery.shape, key) || ['ids', 'limit', 'offset'].includes(key))
        throw new BadRequestException();
    params.sort();
    const query = params.toString();
    if ((await this.db.wardrobeNote.count({ where: { userId, kind } })) >= 20)
      throw new BadRequestException('Можно сохранить до 20 поисков');
    const ids = (await this.matches(query, userId)).map((i) => i.id);
    return this.db.wardrobeNote.upsert({
      where: { userId_kind_query: { userId, kind, query } },
      create: { userId, kind, query, label: body.label, ids },
      update: { label: body.label },
    });
  }

  @Cron('0 */10 * * * *')
  async checkSearches() {
    await withJobLock(this.redis, 'closet-search', 540000, async () => {
      const rows = await this.db.wardrobeNote.findMany({
        where: { kind: 'search', checked: { lt: new Date(Date.now() - 86400000) } },
        orderBy: { checked: 'asc' },
        take: 100,
      });
      for (const row of rows) {
        const matches = await this.matches(row.query, row.userId);
        const ids = matches.map((i) => i.id);
        const fresh = matches.find((i) => i.publishedAt && i.publishedAt > row.checked && !row.ids.includes(i.id))?.id;
        const updated = await this.db.wardrobeNote.updateMany({
          where: { id: row.id, checked: row.checked },
          data: { checked: new Date(), ids },
        });
        if (updated.count && fresh)
          await this.notifications.notify(row.userId, 'saved_search', { title: row.label, listingId: fresh });
      }
    });
  }

  // Copy once while the order is still open. Never expose a seller's storage key to the buyer.
  @Cron('*/30 * * * * *')
  async covers() {
    await withJobLock(this.redis, 'closet-covers', 120000, async () => {
      const storage = createStorage();
      await this.db.closetCard.deleteMany({
        where: { item: { request: { status: { in: ['CANCELLED', 'DECLINED'] } } } },
      });
      const rows = await this.db.closetCard.findMany({
        where: { source: { not: Prisma.DbNull }, attempts: { lt: 6 } },
        orderBy: { attempts: 'asc' },
        take: 20,
        select: { id: true, source: true },
      });
      for (const row of rows) {
        const { provider, key } = row.source as { provider: string; key: string };
        try {
          const input = await (provider === 'CLOUDINARY'
            ? fetchCloudinaryImage(key, 640)
            : storage.get(key + '_640.webp'));
          const thumb = await sharp(input)
            .resize(520, 650, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 82 })
            .toBuffer();
          await this.db.closetCard.updateMany({
            where: { id: row.id },
            data: { source: Prisma.DbNull, cover: 'data:image/webp;base64,' + thumb.toString('base64') },
          });
        } catch {
          await this.db.closetCard.updateMany({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
        }
      }
    });
  }
}
