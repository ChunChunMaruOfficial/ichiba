import { identitySelect, publicIdentity } from '../users/public-name.js';
import { checkCapacity, lockStock } from '../requests/stock.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { background } from '../common/background.js';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  CATEGORIES,
  categoriesInGroup,
  categoriesInSection,
  categoryBySlug,
  sizeRequired,
  WardrobeSection,
} from '../catalog/catalog.js';
import type { Listing, ListingStatus, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { kindOf, RANK_SELECT, RecommendationsService, spread } from '../recommendations/recommendations.service.js';
import { AUCTION_DURATIONS, auctionInclude, defaultStep, serializeAuction } from '../auctions/rules.js';
import { ListingModerator, ModerationVerdict } from '../ai/moderation.js';
import { cosine } from '../ai/embeddings.js';
import { nextBumpAt, StatsService } from '../stats/stats.js';
import { canonicalBrand } from '../catalog/brands.js';
import { withJobLock } from '../common/job-lock.js';
import { RedisService } from '../redis/redis.js';
import { checkoutOptions } from '../shipping/options.js';
import { tiersOf } from './bundle.js';
import { BodyMeasurements, fitHint, PreferredSizes } from './fit.js';
import { hashDistance, LISTING_MIN_SIDE, photoSizeError, MediaService, photoUrls, serializeVideo, usableHash, videoFrameKeys } from '../media/media.service.js';
import { MAX_VIDEO_MS } from '../media/video.js';
import { cardInclude, CardListing, serializeCard, serializePhoto } from './listing.serializer.js';
import { LISTING_LABELS, type OwnerFiltersT, type FeedSort, type ListingInputT, type SearchQueryT } from './listings.dto.js';
import { type Market, marketFor, marketOf, marketWhere } from './market.js';
import { itemPath, SOLD_INDEXED_DAYS, seoOf } from '../seo/seo.service.js';
import { importedOut } from '../stats/stock.js';
import { PUBLIC_PROFILE, visibleProfile } from '../users/visibility.js';

export { type Market, marketOf, marketWhere };

const VISIBLE_IN_FEED: ListingStatus[] = ['PUBLISHED', 'RESERVED'];
const ACTIVE_REQUEST_STATUSES = ['PENDING_SELLER', 'ACCEPTED', 'WAITING_PAYMENT', 'WAITING_HANDOVER', 'HANDED_OVER', 'IN_TRANSIT', 'RECEIVED'] as const;
/** Fields frozen while a deal is in progress (frame 10 EDIT ITEM). */
const LOCKED_WHEN_RESERVED = ['price', 'priceNegotiable', 'sizeValue', 'sizeSystem', 'condition', 'hasTags', 'defectsPresent', 'defectsDescription'] as const;
const CANDIDATE_POOL = 1000;
/** Width to height of a category tile on the home page. */
const TILE_RATIO = 4 / 5;
/** Edits of these on a live listing are moderated again. */
const MODERATED_FIELDS = ['title', 'description', 'brand', 'defectsDescription', 'category', 'subcategory'] as const;
/** What only a confirmed brand may set on its items. */
const BRAND_FIELDS = ['labels', 'madeToMeasure', 'madeToMeasureDays'] as const;
/** Drops the brand-only fields from a non-brand's listing data. */
const brandOnly = (data: Partial<Record<(typeof BRAND_FIELDS)[number], unknown>>) => {
  for (const f of BRAND_FIELDS) delete data[f];
};
/** Statuses whose content the public sees (HIDDEN comes back as it is), so edits to them are moderated. */
const SHOWN_STATUSES: ListingStatus[] = ['PUBLISHED', 'RESERVED', 'HIDDEN', 'SOLD'];
/** Statuses anyone may see the page (and the «Похожие» built from it) of; the rest only their owner. */
const PUBLIC_STATUSES: ListingStatus[] = ['PUBLISHED', 'RESERVED', 'SOLD'];
const DAY_MS = 24 * 3600_000;
/** Back on sale after this long off it: lifted in the feed and announced to the ♡ (a quick undo is neither). */
const RETURN_LIFT_AFTER_MS = DAY_MS;
/** A price counts as the «was» price of a discount only after it was asked this long (no fake «−50 %» overnight). */
const DISCOUNT_AFTER_MS = 7 * DAY_MS;
/** Wardrobe page size (per section). */
const WARDROBE_PAGE = 200;
/** A shop or channel mirror read this recently is shown as a live catalogue (the syncs run every 3 hours). */
const SYNC_FRESH_MS = 24 * 3600_000;
/** «Гардеробы» page cap: every wardrobe is a collage and a summary. */
const WARDROBES_MAX = 12;
/** Views of one item by one person (or IP) are counted once a day; the dedupe map holds at most this many keys. */
const VIEW_KEYS_MAX = 50_000;

/** A tiny in-process cache for public pages everyone shares; the promise is stored, so concurrent misses load once. */
class MemoCache {
  private readonly map = new Map<string, { exp: number; v: Promise<unknown> }>();

  get<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const hit = this.map.get(key);
    if (hit && hit.exp > Date.now()) return hit.v as Promise<T>;
    if (this.map.size >= 200) this.map.clear();
    const v = load();
    this.map.set(key, { exp: Date.now() + ttlMs, v });
    v.catch(() => this.map.delete(key));
    return v;
  }
}

const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === 'P2002';

/** An item's numbers for its owner (wardrobe cards and list view). */
interface OwnerStats {
  views: number;
  favorites: number;
  contacts: number;
  photos: number;
  /** Days on sale since publication; null for a draft. */
  days: number | null;
}

@Injectable()
export class ListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recs: RecommendationsService,
    private readonly notifications: NotificationsService,
    private readonly moderator: ListingModerator,
    private readonly stats: StatsService,
    private readonly media: MediaService,
    private readonly redis: RedisService,
  ) {}

  private readonly cache = new MemoCache();
  /** listingId:viewer → day number of the last counted view. */
  private readonly views = new Map<string, number>();
  private viewsSweptAt = Date.now();
  /** Scheduled drafts that failed only because no model answered: not retried for 5 minutes. */
  private readonly retriedAt = new Map<string, number>();
  /** Per-listing marks the schema has no column for (last price change, last price-drop mailing): this process's copy. */
  private readonly marks = new Map<string, number>();

  /** When a mark was set (Redis when there is one, so instances agree; else this process), or null. */
  private async markAt(key: string): Promise<number | null> {
    // `redis` is absent only where a test builds the service by hand.
    const client = this.redis?.client;
    const shared = client ? await client.get(`ichiba:mark:${key}`).catch(() => null) : null;
    return shared ? Number(shared) : (this.marks.get(key) ?? null);
  }

  private async setMark(key: string, ttlMs: number) {
    const now = Date.now();
    if (this.marks.size >= 10_000) {
      for (const [k, at] of this.marks) if (now - at > 30 * DAY_MS) this.marks.delete(k);
      if (this.marks.size >= 10_000) this.marks.clear();
    }
    this.marks.set(key, now);
    await this.redis?.client?.set(`ichiba:mark:${key}`, String(now), 'PX', ttlMs).catch(() => undefined);
  }

  // ---------- helpers ----------

  async favoriteIds(userId: string | undefined, listingIds: string[]) {
    if (!userId || !listingIds.length) return new Set<string>();
    const favs = await this.prisma.favorite.findMany({ where: { userId, listingId: { in: listingIds } }, select: { listingId: true } });
    return new Set(favs.map((f) => f.listingId));
  }

  async cards(listings: CardListing[], viewerId?: string) {
    const favs = await this.favoriteIds(viewerId, listings.map((l) => l.id));
    return listings.map((l) => ({ ...serializeCard(l, favs), ...(viewerId === l.sellerId ? { multipleItems: l.multipleItems, stockQuantity: l.stockQuantity } : {}) }));
  }

  /** Loads listings by id and returns cards in the same order. */
  private async cardsByIds(ids: string[], viewerId?: string, visible?: Prisma.ListingWhereInput) {
    if (!ids.length) return [];
    const rows = await this.prisma.listing.findMany({ where: { ...visible, id: { in: ids } }, include: cardInclude });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return this.cards(ids.map((id) => byId.get(id)).filter((r): r is CardListing => !!r), viewerId);
  }

  private async ownListing(userId: string, id: string) {
    const listing = await this.prisma.listing.findUnique({ where: { id } });
    if (!listing || listing.status === 'DELETED') throw new NotFoundException({ message: 'Такой вещи нет' });
    if (listing.sellerId !== userId) throw new ForbiddenException({ message: 'Нет доступа' });
    return listing;
  }

  // ---------- create / edit ----------

  async create(userId: string, input: ListingInputT) {
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { city: true, brandVerifiedAt: true, catalogApprovedAt: true } });
    const data = this.toData(input);
    if (!me?.brandVerifiedAt) brandOnly(data);
    await this.assertListingMedia(userId, null, input.photos, input.videoId);
    const listing = await this.prisma.listing.create({
      data: { sellerId: userId, city: me?.city ?? null, deliveryOptions: ['IN_PERSON'], ...data, market: marketFor(me) },
    });
    if (input.photos) await this.attachPhotos(userId, listing.id, input.photos);
    if (input.videoId !== undefined) await this.attachVideo(userId, listing.id, input.videoId);
    return this.getForOwner(userId, listing.id);
  }

  /**
   * `deferPriceDrop`: the caller announces a lower price itself, later (the assistant chat waits a minute, so an
   * «Отменить» pressed at once leaves nobody notified) — see announcePriceDrop.
   */
  async update(userId: string, id: string, input: ListingInputT, opts: { deferPriceDrop?: boolean } = {}) {
    const listing = await this.ownListing(userId, id);
    if (listing.status === 'BLOCKED') throw new ForbiddenException({ message: 'Вещь заблокирована модератором' });
    const data = this.toData(input);
    // Seals and «Пошив по меркам» are a brand's tools; anyone else's choice is ignored.
    if (BRAND_FIELDS.some((f) => data[f] !== undefined) && !(await this.prisma.user.findUnique({ where: { id: userId }, select: { brandVerifiedAt: true } }))?.brandVerifiedAt) brandOnly(data);

    const live = listing.status === 'PUBLISHED' || listing.status === 'RESERVED';
    if (live && data.saleType !== undefined && data.saleType !== listing.saleType) throw new ConflictException({ message: 'Способ продажи нельзя менять у вещи в продаже — снимите её и выставьте заново' });

    const runningAuction = await this.prisma.auction.findFirst({ where: { listingId: id, status: 'ACTIVE' } });
    if (runningAuction) {
      const frozen = (['price', 'saleType', 'auctionStep', 'auctionReserve', 'auctionHours', 'auctionBuyNow'] as const).filter((f) => f in data && data[f] !== listing[f]);
      if (frozen.length) throw new ConflictException({ message: 'Идёт аукцион — цену и условия торгов менять нельзя' });
    }
    if (listing.status === 'RESERVED') {
      const changed = LOCKED_WHEN_RESERVED.filter((f) => f in data && data[f] !== listing[f]);
      if (changed.length) throw new ConflictException({ message: 'Идёт сделка — цену, размер, состояние и дефекты менять нельзя' });
    }

    await this.assertListingMedia(userId, id, input.photos, input.videoId);
    const prospective = { ...listing, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) } as typeof listing;
    // A live listing stays publishable: no edit may take away its price, photos or a way to hand it over. Only problems
    // the edit introduces count, so an older listing that predates a rule can still be edited in other fields.
    if (live) {
      const photoCount = await this.prisma.photo.count({ where: { listingId: id } });
      const newCount = input.photos ? (await this.photoKeys(userId, id, input.photos)).length : photoCount;
      const before = this.publishErrors(listing, photoCount);
      const fields = Object.fromEntries(Object.entries(this.publishErrors(prospective, newCount)).filter(([k, v]) => before[k] !== v));
      if (data.stockQuantity === 0 && listing.status === 'PUBLISHED') delete fields.stockQuantity;
      if (Object.keys(fields).length) throw new BadRequestException({ message: 'Заполните обязательные поля', fields });
    }

    const priceChanged = data.price !== undefined && data.price !== listing.price;
    const priceDropped = listing.status === 'PUBLISHED' && data.price != null && listing.price != null && data.price < listing.price;
    if (priceChanged) {
      // The crossed-out price is the one asked for at least a week (since publication or the last change this server
      // saw: there is no priceChangedAt column), so a raise-then-drop can't fake a discount. A later raise to or above
      // the crossed-out price ends the discount.
      const changedAt = await this.markAt(`price:${id}`);
      const heldSince = Math.max(listing.publishedAt?.getTime() ?? Date.now(), changedAt ?? 0);
      if (priceDropped && Date.now() - heldSince >= DISCOUNT_AFTER_MS) data.previousPrice = listing.price;
      else if (listing.previousPrice != null && (data.price == null || data.price >= listing.previousPrice)) data.previousPrice = null;
    }

    // Content the public sees (or will see again: a hidden item comes back as it is) is moderated again when its
    // text, category or photos change; a rejected edit isn't saved.
    let verdict: ModerationVerdict | null = null;
    if (SHOWN_STATUSES.includes(listing.status) && (MODERATED_FIELDS.some((f) => f in data && data[f] !== listing[f]) || input.photos || input.videoId)) {
      verdict = await this.moderator.check(prospective, await this.moderationKeys(userId, id, input.photos, input.videoId));
      if (verdict.decision === 'reject') throw new BadRequestException({ message: 'Изменения не прошли проверку', code: 'MODERATION', fields: verdict.fields, retry: !!verdict.retry });
    }

    if (data.multipleItems !== undefined || data.stockQuantity !== undefined || data.sizes !== undefined) {
      await this.prisma.$transaction(async tx => {
        await lockStock(tx, [id]);
        const now = await tx.listing.findUniqueOrThrow({ where: { id } });
        if (input.expectedStock !== undefined && input.expectedStock !== now.stockQuantity)
          throw new ConflictException({ message: 'Остаток изменился. Обновите страницу' });
        const next = { multipleItems: data.multipleItems ?? now.multipleItems, stockQuantity: data.stockQuantity === undefined ? now.stockQuantity : data.stockQuantity, sizes: data.sizes ?? now.sizes };
        if (next.multipleItems && (data.saleType ?? now.saleType) === 'AUCTION') throw new ConflictException({ message: 'На аукционе продаётся один экземпляр' });
        if (next.multipleItems !== now.multipleItems || next.stockQuantity !== now.stockQuantity || next.sizes.length !== now.sizes.length) {
          if (now.status === 'RESERVED') throw new ConflictException({message:'Сначала завершите сделку'});
          await checkCapacity(tx, id, next, 0);
        }
        const empty = next.stockQuantity === 0 && now.status === 'PUBLISHED';
        await tx.listing.update({ where:{id}, data:{ ...data, ...(empty ? {status:'SOLD' as const, soldAt:new Date()} : {}) } });
      });
    } else await this.prisma.listing.update({ where: { id }, data });
    if (input.photos) await this.attachPhotos(userId, id, input.photos);
    if (input.videoId !== undefined) await this.attachVideo(userId, id, input.videoId);
    if (verdict) await this.moderator.record(prospective, verdict);
    if (priceChanged) await this.setMark(`price:${id}`, 30 * DAY_MS);

    if (priceDropped && !opts.deferPriceDrop) await this.announcePriceDrop(id, listing.price!);
    return this.getForOwner(userId, id);
  }

  /**
   * Tells everyone who saved the item that it costs less than `oldPrice` now. Reads the item again, so a price put
   * back meanwhile (or an item no longer on sale) announces nothing.
   */
  async announcePriceDrop(id: string, oldPrice: number) {
    const listing = await this.prisma.listing.findUnique({ where: { id }, select: { title: true, price: true, status: true } });
    if (!listing || listing.status !== 'PUBLISHED' || listing.price == null || listing.price >= oldPrice) return false;
    // At most one price-drop notice per item a day: lowering the price by 1 BYN at a time isn't a mailing list.
    const notifiedAt = await this.markAt(`price_drop:${id}`);
    if (notifiedAt != null && Date.now() - notifiedAt < DAY_MS) return false;
    await this.setMark(`price_drop:${id}`, DAY_MS);
    // ♡ = save + watch: everyone who saved the item hears about the price drop (D3).
    const favs = await this.prisma.favorite.findMany({ where: { listingId: id }, select: { userId: true } });
    await this.notifications.notifyMany(
      favs.map((f) => f.userId),
      'price_drop',
      { listingId: id, title: listing.title, oldPrice, newPrice: listing.price },
    );
    return true;
  }

  /** Plain column values (no Prisma update operators), so they work for create, update and comparisons. */
  private toData(input: ListingInputT) {
    const { expectedStock: _expectedStock, photos: _photos, videoId: _videoId, measurements, aiAttributes, ...rest } = input;
    const data: Omit<ListingInputT, 'photos' | 'videoId' | 'measurements' | 'aiAttributes'> & {
      measurements?: Prisma.InputJsonValue;
      aiAttributes?: Prisma.InputJsonValue;
      previousPrice?: number | null;
    } = { ...rest };
    if (measurements !== undefined) data.measurements = (measurements ?? undefined) as Prisma.InputJsonValue | undefined;
    if (aiAttributes !== undefined) data.aiAttributes = (aiAttributes ?? undefined) as Prisma.InputJsonValue | undefined;
    if (data.multipleItems === false || data.saleType === 'AUCTION') {
      data.multipleItems = false;
      data.stockQuantity = null;
    } else if (data.stockQuantity != null) data.multipleItems = true;
    if (input.defectsPresent === false) data.defectsDescription = null;
    // Tags only mean something on a new item.
    if (input.condition !== undefined && input.condition !== 'NEW_WITH_TAGS') data.hasTags = null;
    if (input.brand !== undefined) data.brand = canonicalBrand(input.brand);
    // «Несколько размеров»: one listing holds every size; the first is its sizeValue. Older clients still send
    // extraSizes (they used to become copies) — those are folded in the same way.
    const sizes = input.sizes ?? (input.extraSizes?.length && input.sizeValue ? [input.sizeValue, ...input.extraSizes] : undefined);
    if (sizes !== undefined) {
      const list = [...new Set(sizes.map((x) => x.trim()).filter(Boolean))].slice(0, 15);
      data.sizes = list.length > 1 ? list : [];
      if (list.length) data.sizeValue = list[0];
    }
    if (input.extraSizes !== undefined) data.extraSizes = [];
    // Seals keep one order on every card, whatever order they were ticked in.
    if (input.labels) data.labels = LISTING_LABELS.filter((l) => input.labels!.includes(l));
    // A sewing time means nothing without the option itself.
    if (input.madeToMeasure === false) data.madeToMeasureDays = null;
    // A negotiable price has no number, and nothing that compares against one.
    if (input.priceNegotiable) Object.assign(data, { price: null, autoAcceptPrice: null, minOfferPrice: null, saleType: 'FIXED' });
    return data;
  }

  /** Storage keys of the photos the listing will have: the submitted list, or the current one. */
  private async photoKeys(userId: string, listingId: string, photos?: { id: string }[]) {
    if (!photos) {
      const rows = await this.prisma.photo.findMany({ where: { listingId }, orderBy: { order: 'asc' }, select: { key: true } });
      return rows.map((r) => r.key);
    }
    const rows = await this.prisma.photo.findMany({ where: { id: { in: photos.map((p) => p.id) }, ownerId: userId }, select: { id: true, key: true } });
    return photos.map((p) => rows.find((r) => r.id === p.id)?.key).filter((k): k is string => !!k);
  }

  /** Links the given photos (in order, first = cover) and detaches any others. */
  /**
   * An upload marked `?for=chat` skips the listing rules (photo size, 30 s video) and nothing stored says what it was
   * for, so media new to the listing is checked against them again before anything is saved. `listingId` is null
   * for a listing being created.
   */
  private async assertListingMedia(userId: string, listingId: string | null, photos?: { id: string }[], videoId?: string | null) {
    if (photos?.length) {
      const fresh = await this.prisma.photo.findMany({
        where: { id: { in: photos.map((p) => p.id) }, ownerId: userId, ...(listingId ? { OR: [{ listingId: null }, { listingId: { not: listingId } }] } : {}) },
        select: { width: true, height: true },
      });
      const small = fresh.find((p) => Math.min(p.width, p.height) < LISTING_MIN_SIDE);
      if (small) {
        const message = photoSizeError('listing', small);
        throw new BadRequestException({ message, code: 'TOO_SMALL', fields: { photos: message } });
      }
    }
    if (videoId) {
      const v = await this.prisma.video.findFirst({ where: { id: videoId, ownerId: userId }, select: { listingId: true, provider: true, ext: true, durationMs: true } });
      if (v && (!listingId || v.listingId !== listingId)) {
        if (v.durationMs > MAX_VIDEO_MS + 500) throw new BadRequestException({ message: 'Видео должно быть не длиннее 30 секунд', code: 'TOO_LONG', fields: { video: 'Не длиннее 30 секунд' } });
        // A local WebM's length was only reported by the browser.
        if (v.provider === 'LOCAL' && v.ext === 'webm') throw new BadRequestException({ message: 'Для объявления загрузите видео в формате MP4', code: 'NO_DURATION', fields: { video: 'Нужен MP4' } });
      }
    }
  }

  private async attachPhotos(userId: string, listingId: string, photos: { id: string; isDefect: boolean }[]) {
    const owned = await this.prisma.photo.findMany({ where: { id: { in: photos.map((p) => p.id) }, ownerId: userId }, select: { id: true } });
    const ownedIds = new Set(owned.map((p) => p.id));
    await this.prisma.$transaction([
      this.prisma.photo.updateMany({ where: { listingId, id: { notIn: [...ownedIds] } }, data: { listingId: null } }),
      ...photos
        .filter((p) => ownedIds.has(p.id))
        .map((p, i) => this.prisma.photo.update({ where: { id: p.id }, data: { listingId, order: i, isCover: i === 0, isDefect: p.isDefect } })),
    ]);
  }

  /** One video per listing: links the given one (if it's the user's) and unlinks any other. */
  private async attachVideo(userId: string, listingId: string, videoId: string | null) {
    await this.prisma.video.updateMany({ where: { listingId, ...(videoId ? { id: { not: videoId } } : {}) }, data: { listingId: null } });
    if (videoId) await this.prisma.video.updateMany({ where: { id: videoId, ownerId: userId }, data: { listingId } });
  }

  /** Images moderation looks at: the photos plus the video's frames (three across a Cloudinary clip, else the poster). */
  private async moderationKeys(userId: string, listingId: string, photos?: { id: string }[], videoId?: string | null) {
    const keys = await this.photoKeys(userId, listingId, photos);
    const video =
      videoId === undefined
        ? await this.prisma.video.findUnique({ where: { listingId }, select: { key: true, provider: true } })
        : videoId
          ? await this.prisma.video.findFirst({ where: { id: videoId, ownerId: userId }, select: { key: true, provider: true } })
          : null;
    return video ? [...keys, ...videoFrameKeys(video)] : keys;
  }

  /** Missing or inconsistent fields that block publication, as field errors. */
  private publishErrors(listing: Listing, photoCount: number) {
    const fields: Record<string, string> = {};
    if (!photoCount) fields.photos = 'Добавьте хотя бы одно фото';
    if (!listing.title.trim()) fields.title = 'Укажите название';
    if (!listing.category) fields.category = 'Выберите категорию';
    if (sizeRequired(listing.category) && !listing.sizeValue) fields.size = 'Укажите размер';
    if (!listing.condition) fields.condition = 'Выберите состояние';
    else if (listing.condition === 'NEW_WITH_TAGS' && listing.hasTags == null) fields.hasTags = 'Укажите, есть ли бирка';
    if (listing.defectsPresent == null) fields.defects = 'Укажите, есть ли дефекты';
    if (listing.defectsPresent && !listing.defectsDescription?.trim()) fields.defectsDescription = 'Опишите дефекты';
    if (!listing.price && !listing.priceNegotiable) fields.price = 'Укажите цену';
    if (listing.stockQuantity === 0) fields.stockQuantity = 'Укажите остаток больше нуля или очистите поле';
    if (listing.priceNegotiable && listing.saleType === 'AUCTION') fields.price = 'На аукционе нужна стартовая цена';
    if (!listing.deliveryOptions.length) fields.deliveryOptions = 'Выберите способ передачи';
    if (listing.originalPrice != null && listing.price != null && listing.originalPrice <= listing.price) fields.originalPrice = 'Цена в магазине должна быть выше вашей';
    if (listing.minOfferPrice != null && listing.price != null && listing.minOfferPrice >= listing.price) fields.minOfferPrice = 'Порог автоотказа должен быть ниже цены';
    if (listing.saleType === 'AUCTION') {
      if (!AUCTION_DURATIONS.includes(listing.auctionHours ?? 0)) fields.auctionHours = 'Выберите длительность аукциона';
      if (listing.auctionReserve != null && listing.price != null && listing.auctionReserve < listing.price) fields.auctionReserve = 'Резерв не может быть ниже стартовой цены';
      if (listing.auctionBuyNow != null && listing.price != null && listing.auctionBuyNow <= listing.price) fields.auctionBuyNow = 'Цена «Купить сейчас» должна быть выше стартовой';
      else if (listing.auctionBuyNow != null && listing.auctionReserve != null && listing.auctionBuyNow < listing.auctionReserve) fields.auctionBuyNow = 'Цена «Купить сейчас» не может быть ниже резерва';
      if (listing.sizes.length > 1) fields.size = 'Несколько размеров можно выставить только с фиксированной ценой';
    } else if (listing.acceptsOffers && listing.autoAcceptPrice != null && listing.price != null) {
      if (listing.autoAcceptPrice >= listing.price) fields.autoAcceptPrice = 'Должно быть ниже цены — по цене покупают без торга';
      else if (listing.minOfferPrice != null && listing.autoAcceptPrice <= listing.minOfferPrice) fields.autoAcceptPrice = 'Должно быть выше порога автоотказа';
    }
    return fields;
  }

  // ---------- lifecycle ----------

  /**
   * `trustedPhotos`: the photos were checked by hand as different items (a shop import), so the photo half of the
   * duplicate check is skipped; the text check and moderation still apply.
   * `allowUnchecked`: an import may go live while no model can look at the photos (cron checks them later).
   * `trustedContent`: the item was checked by hand by the site's owner (a hand batch) or comes from a brand shop the
   * owner connected (shops/sources.ts): what automatic moderation
   * rejects goes live anyway and waits for an admin in the review queue with the AI's reasons, instead of being lost.
   */
  async publish(userId: string, id: string, opts: { trustedPhotos?: boolean; allowUnchecked?: boolean; trustedContent?: boolean } = {}) {
    const listing = await this.ownListing(userId, id);
    if (listing.status === 'PUBLISHED') return this.getForOwner(userId, id);
    if (!['DRAFT', 'HIDDEN', 'SOLD'].includes(listing.status)) throw new ConflictException({ message: 'Эту вещь нельзя опубликовать' });
    if (listing.hiddenByAdmin) throw new ConflictException({ message: 'Объявления этого аккаунта скрыты администрацией' });

    const verdict = await this.checkPublishable(userId, listing, opts.trustedPhotos, opts.allowUnchecked, opts.trustedContent);
    // An account whose listings an admin hid: new items (the shop import too) are saved hidden as well.
    const seller = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { listingsHiddenAt: true, brandVerifiedAt: true, catalogApprovedAt: true } });
    const hidden = !!seller.listingsHiddenAt;
    // The status write is conditional and the auction is opened in the same transaction: two publishes racing (a
    // double click, the scheduler and the seller) can't both go through, open two auctions or notify twice.
    let won: boolean;
    try {
      won = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.listing.updateMany({
          where: { id, status: listing.status, hiddenByAdmin: false },
          data: {
            status: hidden ? 'HIDDEN' : 'PUBLISHED',
            soldAt: null,
            hiddenByAdmin: hidden,
            ...(!listing.marketByAdmin ? { market: marketFor(seller) } : {}),
            publishedAt: listing.publishedAt ?? new Date(),
            liftedAt: listing.liftedAt ?? new Date(),
            scheduledAt: null,
          },
        });
        if (!count) return false;
        // Auction clock starts at publication (decision D16). One ACTIVE auction per listing is a partial unique index:
        // ON CONFLICT DO NOTHING (skipDuplicates) treats an existing one as "already active" without failing the
        // transaction, as a caught error would in Postgres.
        if (!hidden && listing.saleType === 'AUCTION') {
          await tx.auction.createMany({
            data: [
              {
                listingId: id,
                startPrice: listing.price!,
                step: listing.auctionStep ?? defaultStep(listing.price!),
                reservePrice: listing.auctionReserve,
                buyNowPrice: listing.auctionBuyNow,
                endsAt: new Date(Date.now() + listing.auctionHours! * 3600 * 1000),
              },
            ],
            skipDuplicates: true,
          });
        }
        return true;
      });
    } catch (e) {
      // A racing publish opened the auction first: the listing is live already.
      if (isUniqueViolation(e)) return this.getForOwner(userId, id);
      throw e;
    }
    // Someone else published (or hid) it meanwhile: nothing more to do here.
    if (!won) return this.getForOwner(userId, id);
    await this.moderator.record(listing, verdict);
    if (hidden) return this.getForOwner(userId, id);
    // «Снять с продажи» is a pause, not a goodbye: an item back after a day (not the undo of a misclick) is lifted to
    // the top of the feed, and everyone who kept it in ♡ hears it is on sale again.
    if (listing.status === 'HIDDEN' && listing.hiddenAt && Date.now() - listing.hiddenAt.getTime() >= RETURN_LIFT_AFTER_MS) {
      await this.prisma.listing.update({ where: { id }, data: { liftedAt: new Date(), hiddenAt: null } });
      await this.notifyWatchers(id, 'item_available', listing.title);
    }
    if (!listing.publishedAt) {
      const [followers, seller] = await Promise.all([
        this.prisma.follow.findMany({ where: { sellerId: userId }, select: { followerId: true } }),
        this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true, ...identitySelect } }),
      ]);
      await this.notifications.notifyMany(followers.map((f) => f.followerId), 'follow_new_item', { listingId: id, title: listing.title, seller: seller.username, actorName: publicIdentity(seller).displayName });
    }
    return this.getForOwner(userId, id);
  }

  /** Required fields, then automatic moderation (rules + AI ensemble); violations come back as field errors. */
  private async checkPublishable(userId: string, listing: Listing, trustedPhotos = false, allowUnchecked = false, trustedContent = false) {
    const keys = await this.moderationKeys(userId, listing.id);
    const photoCount = await this.prisma.photo.count({ where: { listingId: listing.id } });
    const fields = this.publishErrors(listing, photoCount);
    if (Object.keys(fields).length) throw new BadRequestException({ message: 'Заполните обязательные поля', fields });
    const duplicate = await this.findDuplicate(listing, trustedPhotos);
    if (duplicate) {
      throw new BadRequestException({
        message: 'У вас уже есть такое объявление',
        code: 'DUPLICATE',
        duplicateOf: duplicate.id,
        fields: { [duplicate.by === 'photo' ? 'photos' : 'title']: `Похоже на вашу вещь «${duplicate.title}». Поднимите или отредактируйте её вместо нового объявления` },
      });
    }
    const verdict = await this.moderator.check(listing, keys, { allowUnchecked });
    if (verdict.decision === 'reject') {
      if (trustedContent) return { ...verdict, decision: 'review' as const, reasons: ['Выставлено владельцем площадки (вручную или из магазина бренда), автомодерация была против', ...verdict.reasons] };
      throw new BadRequestException({ message: 'Объявление не прошло проверку', code: 'MODERATION', fields: verdict.fields, retry: !!verdict.retry });
    }
    return verdict;
  }

  /**
   * One item = one listing (as on Avito): a seller can't publish the same thing twice to take more space in
   * feeds. A duplicate is one of their live or scheduled listings with a near-identical photo, or with the same
   * title, category and size. Copies in other sizes (same groupId) are the same item on purpose.
   */
  private async findDuplicate(listing: Listing, skipPhotos = false): Promise<{ id: string; title: string; by: 'photo' | 'text' } | null> {
    const others = await this.prisma.listing.findMany({
      where: {
        sellerId: listing.sellerId,
        id: { not: listing.id },
        OR: [{ status: { in: ['PUBLISHED', 'RESERVED'] } }, { status: 'DRAFT', scheduledAt: { not: null } }],
        ...(listing.groupId ? { NOT: { groupId: listing.groupId } } : {}),
      },
      // The latest 100 are where a re-post would be; a big shop's whole catalogue isn't compared photo by photo.
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, title: true, category: true, sizeValue: true, groupId: true, photos: { select: { dhash: true } } },
    });
    if (!others.length) return null;
    const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').trim();
    const text = others.find((o) => norm(o.title) === norm(listing.title) && o.category === listing.category && (o.sizeValue ?? '') === (listing.sizeValue ?? ''));
    if (text) return { id: text.id, title: text.title, by: 'text' };
    if (skipPhotos) return null;

    // Stored hashes only (filled at upload, old photos by the backfill job): no image reads on this path.
    const mine = await this.prisma.photo.findMany({ where: { listingId: listing.id }, select: { dhash: true } });
    const myHashes = mine.map((p) => usableHash(p.dhash)).filter((h): h is string => !!h);
    if (!myHashes.length) return null;
    for (const o of others) {
      for (const p of o.photos) {
        const h = usableHash(p.dhash);
        // ≤ 6 of 64 bits: the same shot (re-saved, recompressed, slightly cropped), not just a similar item.
        if (h && myHashes.some((m) => hashDistance(m, h) <= 6)) return { id: o.id, title: o.title, by: 'photo' };
      }
    }
    return null;
  }

  /**
   * "Отложенная публикация": the draft is checked now, so the seller fixes problems while still here,
   * and published by the cron at the chosen time.
   */
  async schedule(userId: string, id: string, at: Date) {
    const listing = await this.ownListing(userId, id);
    if (listing.status !== 'DRAFT') throw new ConflictException({ message: 'Запланировать можно только черновик' });
    const ms = at.getTime() - Date.now();
    if (ms < 5 * 60_000) throw new BadRequestException({ message: 'Выберите время хотя бы через 5 минут', fields: { scheduledAt: 'Не раньше чем через 5 минут' } });
    if (ms > 30 * 24 * 3600_000) throw new BadRequestException({ message: 'Запланировать можно не дальше чем на 30 дней', fields: { scheduledAt: 'Не дальше 30 дней' } });
    await this.checkPublishable(userId, listing);
    await this.prisma.listing.update({ where: { id }, data: { scheduledAt: at } });
    return this.getForOwner(userId, id);
  }

  async unschedule(userId: string, id: string) {
    await this.ownListing(userId, id);
    await this.prisma.listing.update({ where: { id }, data: { scheduledAt: null } });
    return { ok: true };
  }

  private readonly logger = new Logger('Listings');

  @Cron(CronExpression.EVERY_MINUTE)
  async publishScheduled() {
    await withJobLock(this.redis, 'listings.publishScheduled', 60_000, () => this.publishDue());
  }

  private async publishDue() {
    const now = Date.now();
    for (const [id, at] of this.retriedAt) if (now - at >= 5 * 60_000) this.retriedAt.delete(id);
    const due = await this.prisma.listing.findMany({
      where: {
        status: 'DRAFT',
        scheduledAt: { lte: new Date() },
        // A blocked or deleted seller's drafts stay drafts.
        seller: { blockedAt: null, deletedAt: null },
        // Ones that just failed for want of a model wait a few minutes, so they don't take every turn from the rest.
        ...(this.retriedAt.size ? { id: { notIn: [...this.retriedAt.keys()] } } : {}),
      },
      select: { id: true, sellerId: true, title: true },
      orderBy: { scheduledAt: 'asc' },
      take: 50,
    });
    for (const l of due) {
      try {
        await this.publish(l.sellerId, l.id);
        await this.notifications.notify(l.sellerId, 'listing_scheduled_published', { listingId: l.id, title: l.title });
      } catch (e) {
        // No model could look at the photos this minute: the listing stays scheduled and is tried again later.
        if (e instanceof BadRequestException && (e.getResponse() as { retry?: boolean }).retry) {
          this.retriedAt.set(l.id, Date.now());
          continue;
        }
        // Something changed since scheduling (moderation rules, a deleted photo): back to a plain draft.
        await this.prisma.listing.update({ where: { id: l.id }, data: { scheduledAt: null } });
        const reason = e instanceof BadRequestException || e instanceof ConflictException ? ((e.getResponse() as { message?: string }).message ?? null) : null;
        await this.notifications.notify(l.sellerId, 'listing_schedule_failed', { listingId: l.id, title: l.title, reason });
        if (!reason) this.logger.warn(`scheduled publish of ${l.id} failed: ${(e as Error).message}`);
      }
    }
  }

  async bulk(userId: string, action: 'hide' | 'sold' | 'delete', items: {id:string;status:ListingStatus}[]) {
    const results: {id:string;error?:string}[] = [];
    for (const {id,status} of items) {
      try {
        if (action === 'hide') await this.hide(userId,id,status);
        else if (action === 'sold') await this.markSold(userId,id,status);
        else await this.remove(userId,id,status);
        results.push({id});
      } catch (err) {
        const error = err instanceof ConflictException ? err.message :
          err instanceof ForbiddenException || err instanceof NotFoundException ? 'Вещь недоступна' : 'Проверьте статус вещи';
        results.push({id,error});
      }
    }
    return results;
  }

  private async changeSaleStatus(listing: Listing, expected: ListingStatus | undefined, data: Prisma.ListingUpdateManyMutationInput) {
    const { id, sellerId, status } = listing;
    const guard: Prisma.ListingWhereInput = { id, sellerId, status };
    if (expected) {
      if (expected !== status) throw new ConflictException('Статус изменился');
      guard.requestItems = { none: { request: { status: { in: [
        'ACCEPTED','WAITING_PAYMENT','WAITING_HANDOVER','HANDED_OVER','IN_TRANSIT','RECEIVED','DISPUTED',
      ] } } } };
      if (!await this.prisma.listing.count({where:guard})) throw new ConflictException('Идёт сделка или статус изменился');
    }
    await this.stopAuction(id);
    const changed = await this.prisma.listing.updateMany({ where: guard, data });
    if (!changed.count) throw new ConflictException('Статус изменился или началась сделка');
  }

  async hide(userId: string, id: string, expected?: ListingStatus) {
    const listing = await this.ownListing(userId, id);
    if (listing.status !== 'PUBLISHED') throw new ConflictException({ message: 'Скрыть можно только вещь в продаже' });
    await this.changeSaleStatus(listing, expected, { status: 'HIDDEN', hiddenAt: new Date() });
    await this.prisma.offer.updateMany({ where: { listingId: id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
    return { ok: true };
  }

  /**
   * "Поднять" (feature 11): moves a listing to the top of "Новинки" and search by freshness. Free, once per
   * 72 h, the first time 24 h after publication — often enough to help a seller, rare enough not to flood.
   */
  async bump(userId: string, id: string) {
    const listing = await this.ownListing(userId, id);
    const next = nextBumpAt(listing);
    if (!next) throw new ConflictException({ message: 'Поднять можно только вещь в продаже' });
    if (next.getTime() > Date.now()) {
      const hours = Math.ceil((next.getTime() - Date.now()) / 3600_000);
      throw new ConflictException({ message: `Поднять снова можно через ${hours} ч`, nextAt: next });
    }
    const now = new Date();
    // Guarded update: two clicks can't both pass the cooldown.
    const { count } = await this.prisma.listing.updateMany({
      where: { id, status: 'PUBLISHED', lastBumpAt: listing.lastBumpAt },
      data: { liftedAt: now, lastBumpAt: now, bumpsCount: { increment: 1 } },
    });
    if (!count) throw new ConflictException({ message: 'Вещь уже подняли — обновите страницу' });
    return { liftedAt: now, nextAt: nextBumpAt({ ...listing, lastBumpAt: now }) };
  }

  /** "Продано вне платформы": pending requests are declined and buyers notified. */
  async markSold(userId: string, id: string, expected?: ListingStatus) {
    const listing = await this.ownListing(userId, id);
    if (listing.status === 'RESERVED') throw new ConflictException({ message: 'Идёт сделка — завершите или отмените её в «Мои продажи»' });
    if (!['PUBLISHED', 'HIDDEN'].includes(listing.status)) throw new ConflictException({ message: 'Эту вещь нельзя пометить проданной' });
    // A SOLD page is public again: what an admin (or a block) took down must not come back through «Продано».
    if (listing.hiddenByAdmin || listing.hiddenByBlock) throw new ConflictException({ message: 'Объявление скрыто администрацией — его нельзя пометить проданным' });
    if (listing.status === 'HIDDEN') await this.ensureModerated(userId, listing);
    await this.changeSaleStatus(listing, expected, { status: 'SOLD', soldAt: new Date() });
    await this.prisma.offer.updateMany({ where: { listingId: id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
    await this.declinePendingRequests(id, 'Уже продано');
    await this.notifyWatchers(id, 'item_sold', listing.title);
    return { ok: true };
  }

  /**
   * A hidden item about to become public (as SOLD) must show content moderation saw: the stored verdict's hash has to
   * match what it holds now; otherwise (edited while hidden before edits there were moderated) it is checked first.
   */
  private async ensureModerated(userId: string, listing: Listing) {
    const keys = await this.moderationKeys(userId, listing.id);
    const prev = listing.moderation as { hash?: string; status?: string } | null;
    if (prev?.hash === this.moderator.contentHash(listing, keys) && prev.status !== 'rejected') return;
    const verdict = await this.moderator.check(listing, keys);
    if (verdict.decision === 'reject') throw new BadRequestException({ message: 'Объявление не прошло проверку — исправьте его', code: 'MODERATION', fields: verdict.fields, retry: !!verdict.retry });
    await this.moderator.record(listing, verdict);
  }

  /** Soft delete; finished deals keep pointing at the listing. */
  async remove(userId: string, id: string, expected?: ListingStatus) {
    const listing = await this.ownListing(userId, id);
    if (listing.status === 'RESERVED') throw new ConflictException({ message: 'Идёт сделка — завершите или отмените её в «Мои продажи»' });
    await this.changeSaleStatus(listing, expected, { status: 'DELETED' });
    await this.prisma.offer.updateMany({ where: { listingId: id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
    await this.declinePendingRequests(id, 'Передумал продавать');
    return { ok: true };
  }

  /**
   * Taken off sale by an admin (blocked item, blocked or hidden account): pending offers are void and a running
   * auction is cancelled, bids or not, so the closing cron never tries to award an item that is gone.
   */
  async withdrawFromSale(listingIds: string[]) {
    if (!listingIds.length) return;
    const auctioned = await this.prisma.auction.findMany({ where: { listingId: { in: listingIds }, status: 'ACTIVE' }, select: { listingId: true } });
    await this.prisma.$transaction([
      this.prisma.offer.updateMany({ where: { listingId: { in: listingIds }, status: 'PENDING' }, data: { status: 'CANCELLED' } }),
      this.prisma.auction.updateMany({ where: { listingId: { in: listingIds }, status: 'ACTIVE' }, data: { status: 'CANCELLED' } }),
      // Back on sale later (unblocked), such an item is sold at a fixed price, as after an auction without a sale.
      this.prisma.listing.updateMany({ where: { id: { in: auctioned.map((a) => a.listingId) } }, data: { saleType: 'FIXED' } }),
    ]);
  }

  /**
   * The seller was blocked: everything on sale is hidden and marked as hidden by the block, so unblocking brings back
   * exactly these items. Drafts, items the seller or an admin hid, moderator-blocked, reserved, sold and deleted items
   * are left as they are.
   */
  async hideForBlock(sellerId: string) {
    const onSale = await this.prisma.listing.findMany({ where: { sellerId, status: 'PUBLISHED' }, select: { id: true } });
    const ids = onSale.map((l) => l.id);
    await this.prisma.listing.updateMany({ where: { id: { in: ids }, status: 'PUBLISHED' }, data: { status: 'HIDDEN', hiddenByBlock: true } });
    // Scheduled drafts would otherwise go live on their own (the scheduler skips blocked sellers too).
    await this.prisma.listing.updateMany({ where: { sellerId, status: 'DRAFT', scheduledAt: { not: null } }, data: { scheduledAt: null } });
    await this.withdrawFromSale(ids);
    return ids.length;
  }

  /**
   * The seller was unblocked: items hidden only by the block go back on sale. An item hidden for another reason too
   * (all of the account's items hidden by an admin) stays hidden; one blocked by a moderator or deleted meanwhile
   * isn't HIDDEN any more and is not touched. The mark is cleared either way.
   */
  async restoreAfterUnblock(sellerId: string) {
    const seller = await this.prisma.user.findUnique({ where: { id: sellerId }, select: { listingsHiddenAt: true } });
    // The account's items are also hidden by an admin: they wait for «Показать аккаунт» instead.
    const hiddenByAdminToo = !!seller?.listingsHiddenAt;
    const [{ count }] = await this.prisma.$transaction([
      this.prisma.listing.updateMany({
        where: { sellerId, hiddenByBlock: true, status: 'HIDDEN', hiddenByAdmin: false },
        data: hiddenByAdminToo ? { hiddenByAdmin: true } : { status: 'PUBLISHED' },
      }),
      this.prisma.listing.updateMany({ where: { sellerId, hiddenByBlock: true }, data: { hiddenByBlock: false } }),
    ]);
    return hiddenByAdminToo ? 0 : count;
  }

  /** A running auction can be stopped only before the first bid. */
  private async stopAuction(listingId: string) {
    const a = await this.prisma.auction.findFirst({ where: { listingId, status: 'ACTIVE' }, include: { _count: { select: { bids: true } } } });
    if (!a) return;
    if (a._count.bids > 0) throw new ConflictException({ message: 'Идёт аукцион и уже есть ставки — дождитесь окончания' });
    await this.prisma.auction.update({ where: { id: a.id }, data: { status: 'CANCELLED' } });
  }

  async declinePendingRequests(listingId: string, reason: string, exceptRequestId?: string) {
    const pending = await this.prisma.buyRequest.findMany({
      where: { status: 'PENDING_SELLER', items: { some: { listingId } }, id: exceptRequestId ? { not: exceptRequestId } : undefined },
      include: { items: { include: { listing: { select: { title: true } } } } },
    });
    for (const r of pending) {
      await this.prisma.buyRequest.update({
        where: { id: r.id },
        data: { status: 'DECLINED', reason, events: { create: { status: 'DECLINED', reason } } },
      });
      await this.notifications.notify(r.buyerId, 'request_declined', { requestId: r.id, title: r.items[0]?.listing.title, reason });
    }
  }

  async notifyWatchers(listingId: string, type: 'item_reserved' | 'item_sold' | 'item_available', title: string, exceptUserId?: string) {
    const favs = await this.prisma.favorite.findMany({ where: { listingId, userId: exceptUserId ? { not: exceptUserId } : undefined }, select: { userId: true } });
    await this.notifications.notifyMany(favs.map((f) => f.userId), type, { listingId, title });
  }

  // ---------- read: product page ----------

  /**
   * Whether this is the person's (or IP's) first view of the item today: reloads and scripted hits don't inflate the
   * counter. In memory, bounded: swept hourly of past days, cleared outright if it still grows past the cap.
   */
  private firstViewToday(listingId: string, viewer: string | undefined) {
    if (!viewer) return true;
    const day = Math.floor(Date.now() / DAY_MS);
    if (Date.now() - this.viewsSweptAt > 3600_000 || this.views.size >= VIEW_KEYS_MAX) {
      for (const [k, d] of this.views) if (d !== day) this.views.delete(k);
      if (this.views.size >= VIEW_KEYS_MAX) this.views.clear();
      this.viewsSweptAt = Date.now();
    }
    const key = `${listingId}:${viewer}`;
    if (this.views.get(key) === day) return false;
    this.views.set(key, day);
    return true;
  }

  async getForOwner(userId: string, id: string) {
    return this.get(id, userId, { trackView: false });
  }

  /** `viewer`: who is looking when nobody is signed in (the IP), so a guest's reloads count once too. */
  async get(key: string, viewerId?: string, opts: { trackView?: boolean; viewer?: string } = {}) {
    const article = key.includes('-')
      ? (await this.prisma.listingRedirect.findUnique({ where: { legacyId: key.toLowerCase() } }))?.article
      : key;
    if (!article) throw new NotFoundException({ message: 'Такой вещи нет' });
    const listing = await this.prisma.listing.findUnique({
      where: { id: article },
      include: { photos: { orderBy: { order: 'asc' } }, video: true, seller: { select: { id: true, username: true, city: true, createdAt: true, listingsHiddenAt: true, deletedAt: true, brandVerifiedAt:true } } },
    });
    if (!listing || listing.status === 'DELETED') throw new NotFoundException({ message: 'Такой вещи нет' });

    const id = listing.id;
    const isOwner = viewerId === listing.sellerId;
    const out = !isOwner && listing.status === 'HIDDEN' && !listing.hiddenByAdmin && !listing.hiddenByBlock && !!listing.seller.brandVerifiedAt && await importedOut(this.prisma,id);
    if (!isOwner) {
      if (listing.status === 'DRAFT') throw new NotFoundException({ message: 'Такой вещи нет' });
      // An account hidden by an admin (or deleted) shows nothing to the public, sold and reserved items included: the
      // page reads «unavailable», with no link to a wardrobe that isn't there. A buyer with a deal on it still sees it.
      if (listing.seller.listingsHiddenAt || listing.seller.deletedAt) {
        const buyer = viewerId ? await this.prisma.buyRequest.count({ where: { buyerId: viewerId, items: { some: { listingId: id } } } }) : 0;
        if (!buyer) return { unavailable: 'blocked', id: listing.id, seller: { username: listing.seller.username } } as const;
      }
      if ((listing.status === 'HIDDEN' && !out) || listing.status === 'BLOCKED') {
        return { unavailable: listing.status === 'HIDDEN' ? 'hidden' : 'blocked', id: listing.id, seller: { username: listing.seller.username } } as const;
      }
    }

    if (!isOwner && opts.trackView !== false) {
      // The response doesn't wait for the view to be written: the counter and the taste signal go in the background.
      if (this.firstViewToday(id, viewerId ?? opts.viewer)) {
        // Raw UPDATE: a view must not touch `updatedAt`, which the sitemap gives crawlers as the page's lastmod.
        background(this.prisma.$executeRaw`UPDATE "Listing" SET "viewsCount" = "viewsCount" + 1 WHERE id = ${id}`, 'item view');
        this.stats.track(id, 'views');
      }
      if (viewerId) background(this.recs.record(viewerId, 'view', id), 'view signal');
    }

    // Everything below depends only on the listing: one round of parallel reads instead of five in a row.
    const [auctionRow, inCart, pendingOffers, appealOpen, viewer, seller, shipping, isFavorite, myRequest, ownerStats, siblings] = await Promise.all([
      // Its latest auction, if it ever had one (an auction may outlive a switch back to a fixed price).
      this.prisma.auction.findFirst({ where: { listingId: id }, orderBy: { createdAt: 'desc' }, include: auctionInclude }),
      viewerId && !isOwner ? this.prisma.cartItem.findUnique({ where: { userId_listingId: { userId: viewerId, listingId: id } } }).then(Boolean) : false,
      isOwner ? this.prisma.offer.count({ where: { listingId: id, status: 'PENDING', from: 'BUYER', expiresAt: { gt: new Date() } } }) : 0,
      isOwner && listing.status === 'BLOCKED' ? this.prisma.report.count({ where: { targetType: 'APPEAL', targetId: id, status: 'OPEN' } }).then(Boolean) : false,
      viewerId && !isOwner ? this.prisma.user.findUnique({ where: { id: viewerId }, select: { sizes: true, bodyMeasurements: true } }) : null,
      this.sellerSummary(listing.sellerId, viewerId),
      listing.deliveryOptions.includes('DELIVERY')
        ? checkoutOptions(this.prisma, [listing.sellerId]).then(options => options[listing.sellerId])
        : null,
      viewerId ? this.prisma.favorite.findUnique({ where: { userId_listingId: { userId: viewerId, listingId: id } } }).then(Boolean) : false,
      viewerId && !isOwner
        ? this.prisma.buyRequest.findFirst({
            where: { buyerId: viewerId, items: { some: { listingId: id } }, status: { in: [...ACTIVE_REQUEST_STATUSES, 'COMPLETED'] } },
            orderBy: { createdAt: 'desc' },
            select: { id: true, status: true, number: true },
          })
        : null,
      isOwner
        ? this.prisma.buyRequest.count({ where: { items: { some: { listingId: id } }, status: 'PENDING_SELLER' } })
        : null,
      // Other sizes of the same item (multi-size listing).
      listing.groupId
        ? this.prisma.listing.findMany({
            where: { groupId: listing.groupId, OR: [{ status: { in: VISIBLE_IN_FEED } }, { id }] },
            select: { id: true, sizeValue: true, status: true },
          })
        : [],
    ]);
    const sizeOrder = (s: string | null) => (s && /^\d+$/.test(s.replace(/^W/, '')) ? Number(s.replace(/^W/, '')) : ['XS', 'S', 'M', 'L', 'XL', 'XXL'].indexOf(s ?? ''));
    const ai = (listing.aiAttributes ?? {}) as Record<string, { accepted_by_user?: boolean; edited_by_user?: boolean }>;
    const category = categoryBySlug(listing.category);
    const auction = auctionRow ? serializeAuction(auctionRow, viewerId, listing.sellerId) : null;
    // The snippet is built from the row as it is now: a new price or a sale shows in search the next time it is read.
    const seo = seoOf(listing, auction?.status === 'ACTIVE' ? (auction.currentBid ?? auction.startPrice) : null);
    return {
      id: listing.id,
      article: listing.id,
      season: listing.season,
      slug: seo.slug,
      seo,
      status: out ? 'SOLD' as const : listing.status,
      title: listing.title,
      price: listing.price,
      priceNegotiable: listing.priceNegotiable,
      previousPrice: listing.previousPrice,
      originalPrice: listing.originalPrice,
      labels: listing.labels,
      /** «Пошив по меркам»: the brand sews this model to the buyer's measurements (in `days`, when stated). */
      madeToMeasure: listing.madeToMeasure && seller?.brand ? { days: listing.madeToMeasureDays } : null,
      /** Section the item is shown in (brands = the main catalogue): links from its page stay in it. */
      market: marketOf(listing),
      /** «Несколько размеров»: every size in stock (empty for a one-size listing). */
      stockSizes: listing.sizes,
      category: listing.category,
      categoryLabel: category?.label ?? null,
      subcategory: listing.subcategory,
      subcategoryLabel: category?.subcategories.find((s) => s.slug === listing.subcategory)?.label ?? null,
      sizeSystem: listing.sizeSystem,
      size: listing.sizeValue,
      condition: listing.condition,
      hasTags: listing.hasTags,
      ...(isOwner ? { multipleItems: listing.multipleItems, stockQuantity: listing.stockQuantity } : {}),
      defectsPresent: listing.defectsPresent,
      defectsDescription: listing.defectsDescription,
      brand: listing.brand,
      color: listing.color,
      material: listing.material,
      measurements: listing.measurements,
      description: listing.description,
      descriptionByAi: !!ai.description?.accepted_by_user && !ai.description?.edited_by_user,
      city: listing.city,
      deliveryOptions: listing.deliveryOptions,
      acceptsOffers: listing.acceptsOffers,
      gender: listing.gender,
      styleTags: listing.styleTags,
      viewsCount: listing.viewsCount,
      favoritesCount: listing.favoritesCount,
      publishedAt: listing.publishedAt,
      createdAt: listing.createdAt,
      soldAt: listing.soldAt,
      blockedReason: isOwner ? listing.blockedReason : null,
      photos: listing.photos.map(serializePhoto),
      video: listing.video ? serializeVideo(listing.video) : null,
      sizes:
        siblings.length > 1
          ? siblings.sort((a, b) => sizeOrder(a.sizeValue) - sizeOrder(b.sizeValue)).map((s) => ({ id: s.id, size: s.sizeValue, available: s.status === 'PUBLISHED', current: s.id === id }))
          : null,
      seller,
      shipping: seller.brand ? shipping : null,
      isOwner,
      isFavorite,
      inCart,
      saleType: listing.saleType,
      auction,
      myRequest,
      // Size hint for the signed-in buyer: null when we know nothing about their sizes.
      fit: viewer ? fitHint(listing, { body: viewer.bodyMeasurements as BodyMeasurements | null, sizes: viewer.sizes as PreferredSizes | null }) : null,
      fitProfile: viewer ? !!(viewer.bodyMeasurements || viewer.sizes) : null,
      // Owner-only extras (frame 10 Edit Item needs these to rebuild the form).
      owner: isOwner
        ? {
            pendingRequests: ownerStats,
            pendingOffers,
            appealOpen,
            auctionStep: listing.auctionStep,
            auctionReserve: listing.auctionReserve,
            auctionHours: listing.auctionHours,
            auctionBuyNow: listing.auctionBuyNow,
            minOfferPrice: listing.minOfferPrice,
            autoAcceptPrice: listing.autoAcceptPrice,
            scheduledAt: listing.scheduledAt,
            likersOfferAt: listing.likersOfferAt,
            aiAttributes: listing.aiAttributes,
            sizeSystem: listing.sizeSystem,
            bump: (() => {
              const next = nextBumpAt(listing);
              return next ? { nextAt: next, available: next.getTime() <= Date.now(), count: listing.bumpsCount } : null;
            })(),
          }
        : null,
    };
  }

  /**
   * A seller's 2×2 collage: their latest items, one of each kind (a hoodie, jeans, shoes, a cap — not four caps),
   * topped up with the latest others when they sell fewer kinds.
   */
  private async collages(sellerIds: string[]) {
    const sellers = await this.prisma.user.findMany({
      where: { id: { in: sellerIds } },
      select: {
        id: true,
        listings: {
          where: { status: 'PUBLISHED' },
          select: { category: true, subcategory: true, photos: { ...cardInclude.photos, take: 1 } },
          orderBy: { publishedAt: 'desc' },
          take: 60,
        },
      },
    });
    return new Map(sellers.map(({ id, listings }) => {
      const picked: typeof listings = [];
      const kinds = new Set<string>();
      for (const l of listings) {
        if (picked.length === 4) break;
        if (kinds.has(kindOf(l))) continue;
        kinds.add(kindOf(l));
        picked.push(l);
      }
      for (const l of listings) if (picked.length < 4 && !picked.includes(l)) picked.push(l);
      return [id, picked.map(l => {
        const p = l.photos[0];
        return p ? { width: p.width, height: p.height, urls: photoUrls(p) } : null;
      })] as const;
    }));
  }

  async sellerSummary(sellerId: string, viewerId?: string) {
    const summary = (await this.sellerSummaries([sellerId], viewerId)).get(sellerId);
    if (!summary) throw new NotFoundException({ message: 'Такого продавца нет' });
    return summary;
  }

  /** Seller summaries for many sellers at once: one grouped query per metric, whatever the number of sellers. */
  async sellerSummaries(ids: string[], viewerId?: string) {
    const [users, listingCounts, ratings, viewerFollows, shops, channels] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, username: true, ...identitySelect, city: true, bio: true, createdAt: true, eripUrl: true, eripTree: true, freeShippingFrom: true, deliveryNote: true, bundleDiscounts: true,
          avatar: { select: { key: true, provider: true } },
          _count: { select: { followers: true, following: true, sales: { where: { status: 'COMPLETED' } } } },
        },
      }),
      this.prisma.listing.groupBy({ by: ['sellerId', 'status'], where: { sellerId: { in: ids }, status: { in: [...VISIBLE_IN_FEED, 'SOLD'] } }, _count: { _all: true } }),
      this.prisma.review.groupBy({ by: ['sellerId'], where: { sellerId: { in: ids }, hidden: false }, _avg: { rating: true }, _count: { _all: true } }),
      viewerId ? this.prisma.follow.findMany({ where: { followerId: viewerId, sellerId: { in: ids } }, select: { sellerId: true } }) : [],
      // Accounts mirrored from the brand's own shop (shops/) or Telegram channel (tg/): the «живой каталог» plaque.
      this.prisma.shopSource.findMany({ where: { userId: { in: ids }, enabled: true, lastSyncAt: { gte: new Date(Date.now() - SYNC_FRESH_MS) } }, select: { userId: true, lastSyncAt: true } }),
      this.prisma.tgSource.findMany({ where: { userId: { in: ids }, enabled: true, lastSyncAt: { gte: new Date(Date.now() - SYNC_FRESH_MS) } }, select: { userId: true, lastSyncAt: true } }),
    ]);
    // The latest sync of each account, by where it came from. Only a recent one counts: a shop the sync has failed to
    // read for a day (site down, API changed) is no longer a live mirror and loses the plaque until it reads again.
    const syncOf = new Map<string, { from: 'site' | 'telegram'; at: Date }>();
    for (const [rows, from] of [[shops, 'site'], [channels, 'telegram']] as const) {
      for (const r of rows) {
        const prev = syncOf.get(r.userId);
        if (r.lastSyncAt && (!prev || r.lastSyncAt > prev.at)) syncOf.set(r.userId, { from, at: r.lastSyncAt });
      }
    }
    const active = new Map<string, number>();
    const sold = new Map<string, number>();
    for (const r of listingCounts) {
      const m = r.status === 'SOLD' ? sold : active;
      m.set(r.sellerId, (m.get(r.sellerId) ?? 0) + r._count._all);
    }
    const ratingOf = new Map(ratings.map((r) => [r.sellerId, r]));
    const followed = new Set(viewerFollows.map((f) => f.sellerId));
    return new Map(
      users.map((user) => {
        const { bundleDiscounts, avatar, brandVerifiedAt, brandName, catalogApprovedAt, shopDisplayName, displayName, shopSpecialization, eripUrl, eripTree, _count, ...profile } = user;
        const rating = ratingOf.get(user.id);
        const summary = {
          /** «Бренд» status: the brand's name, or null. */
          brand: brandVerifiedAt ? (brandName ?? user.username) : null,
          ...profile, ...publicIdentity(user),
          avatar: avatar ? photoUrls(avatar) : null,
          activeCount: active.get(user.id) ?? 0,
          soldCount: sold.get(user.id) ?? 0,
          followers: _count.followers,
          following: _count.following,
          completedDeals: _count.sales,
          isFollowing: !!viewerId && viewerId !== user.id && followed.has(user.id),
          rating: rating?._count._all ? { avg: Math.round((rating._avg.rating ?? 0) * 10) / 10, count: rating._count._all } : null,
          bundleDiscounts: brandVerifiedAt ? tiersOf(bundleDiscounts) : [],
          eripAvailable: !!(brandVerifiedAt && (eripUrl || eripTree)),
          freeShippingFrom: brandVerifiedAt ? user.freeShippingFrom : null,
          deliveryNote: brandVerifiedAt ? user.deliveryNote : null,
          /** The catalogue mirrors the brand's own shop or channel and was read within a day: where from, and when. */
          sync: syncOf.get(user.id) ?? null,
        };
        return [user.id, summary] as const;
      }),
    );
  }

  /**
   * "Похожие" (Wildberries-style): items of the same category ranked by how alike they are — subcategory,
   * brand, colour, audience, size, price and how close the cover photos look (difference hash).
   * Other sizes of the same item and the viewer's own items are left out.
   */
  private async rankSimilar(listing: Listing, viewerId?: string, pool = 300) {
    const rows = await this.prisma.listing.findMany({
      where: {
        status: { in: VISIBLE_IN_FEED },
        ...marketWhere(marketOf(listing)),
        id: { not: listing.id },
        category: listing.category,
        ...(viewerId ? { sellerId: { not: viewerId } } : {}),
        ...(listing.groupId ? { NOT: { groupId: listing.groupId } } : {}),
      },
      // Rank lightweight candidates; fetch seller, media and auction data only for the selected page.
      select: {
        id: true, subcategory: true, brand: true, color: true, gender: true, sizeValue: true, price: true,
        photos: { orderBy: cardInclude.photos.orderBy, take: 1, select: { dhash: true } },
      },
      orderBy: { liftedAt: 'desc' },
      take: pool,
    });
    // How alike the photos are: the photo vectors (the same look as «Для вас», on a z-scale over the candidates);
    // the cover's stored hash only where an item has no vector yet. No image reads on a public page.
    const [myCover, looks] = await Promise.all([
      this.prisma.photo.findFirst({ where: { listingId: listing.id }, orderBy: [{ isCover: 'desc' }, { order: 'asc' }], select: { dhash: true } }),
      this.recs.lookVectors(),
    ]);
    const mine = usableHash(myCover?.dhash);
    const myLook = looks.get(listing.id);
    const sims = rows.map((l) => (myLook && looks.has(l.id) ? cosine(myLook, looks.get(l.id)!) : null));
    const known = sims.filter((x): x is number => x != null);
    const mean = known.reduce((a, b) => a + b, 0) / (known.length || 1);
    const sd = Math.sqrt(known.reduce((a, b) => a + (b - mean) ** 2, 0) / (known.length || 1)) || 1;
    const price = listing.price ?? 0;
    const scored = rows.map((l, i) => {
      let s = 0;
      if (listing.subcategory && l.subcategory === listing.subcategory) s += 3;
      if (listing.brand && l.brand && l.brand.toLowerCase() === listing.brand.toLowerCase()) s += 2;
      if (listing.color && l.color === listing.color) s += 1.5;
      if (listing.gender && (l.gender === listing.gender || l.gender == null || l.gender === 'UNISEX')) s += 0.5;
      if (listing.sizeValue && l.sizeValue === listing.sizeValue) s += 0.5;
      if (price && l.price) s -= Math.min(2, Math.abs(l.price - price) / price) * 1.5;
      // Measured on the site's items (scripts/recs-eval.ts): 30% → 36% of the first 8 from the same taste.
      if (sims[i] != null) s += ((sims[i]! - mean) / sd) * 2;
      else {
        const h = mine ? usableHash(l.photos[0]?.dhash) : null;
        // Photos within ~20 of 64 bits share composition and tones: a weak but useful visual signal.
        if (mine && h) s += Math.max(0, (20 - hashDistance(mine, h)) / 20) * 2;
      }
      return { l, s };
    });
    const ids = scored.sort((a, b) => b.s - a.s).map((x) => x.l.id);
    return {
      ids,
      page: (offset: number, limit: number) => this.cardsByIds(ids.slice(offset, offset + limit), viewerId, {
        status: { in: VISIBLE_IN_FEED }, market: listing.market,
      }),
    };
  }

  /**
   * Candidates for a search by photo (ai/photo-search.ts ranks them): everything on sale in the market, whatever its
   * type — the photo's own look decides, the AI's idea of the category only weighs in. Every photo but the defect
   * close-ups, cover first: another angle of the item is often what the visitor photographed.
   */
  async photoCandidates(market: Market, viewerId?: string) {
    return this.prisma.listing.findMany({
      where: {
        status: { in: VISIBLE_IN_FEED },
        ...marketWhere(market),
        ...(viewerId ? { sellerId: { not: viewerId } } : {}),
        ...(await this.notInterested(viewerId)),
      },
      select: {
        id: true,
        market: true,
        title: true,
        category: true,
        subcategory: true,
        color: true,
        brand: true,
        photos: {
          where: { isDefect: false },
          orderBy: [{ isCover: 'desc' }, { order: 'asc' }],
          take: 12,
          select: { id: true, key: true, provider: true, dhash: true, palette: true },
        },
      },
      orderBy: [{ liftedAt: { sort: 'desc', nulls: 'last' } }, { publishedAt: 'desc' }],
      take: 3000,
    });
  }

  /**
   * The listing behind «Похожие» / related blocks, under the item page's own rule (see get()): drafts, hidden and
   * blocked items are their owner's only; to anyone else their title and content don't exist.
   */
  private async publicListing(id: string, viewerId?: string) {
    const listing = await this.prisma.listing.findUnique({ where: { id } });
    if (!listing || listing.status === 'DELETED') throw new NotFoundException({ message: 'Такой вещи нет' });
    if (listing.sellerId !== viewerId && !PUBLIC_STATUSES.includes(listing.status)) throw new NotFoundException({ message: 'Такой вещи нет' });
    return listing;
  }

  async similar(id: string, offset: number, limit: number, viewerId?: string) {
    const listing = await this.publicListing(id, viewerId);
    const ranked = await this.rankSimilar(listing, viewerId);
    return {
      source: { id: listing.id, title: listing.title },
      items: await ranked.page(offset, limit),
      total: ranked.ids.length,
    };
  }

  async related(id: string, viewerId?: string) {
    const listing = await this.publicListing(id, viewerId);
    const base = { status: { in: VISIBLE_IN_FEED }, id: { not: id } };

    const [ranked, fromSeller, personalized] = await Promise.all([
      this.rankSimilar(listing, viewerId, 120),
      this.prisma.listing.findMany({ where: { ...base, sellerId: listing.sellerId }, include: cardInclude, orderBy: { publishedAt: 'desc' }, take: 8 }),
      viewerId ? this.recs.hasProfile(viewerId) : false,
    ]);
    const [similar, sellerCards, recommendations] = await Promise.all([
      ranked.page(0, 8),
      this.cards(fromSeller, viewerId),
      personalized && viewerId ? this.feed('for_you', 0, 16, viewerId, marketOf(listing), `item:${marketOf(listing)}`) : null,
    ]);

    const exclude = new Set([id, ...similar.map(s => s.id), ...sellerCards.map(s => s.id)]);
    const forYou = recommendations?.items.filter(c => !exclude.has(c.id)).slice(0, 8) ?? [];
    return { similar, fromSeller: sellerCards, forYou };
  }

  // ---------- read: discovery ----------

  /** Items the viewer marked «Не интересно»: left out of their feeds and search. */
  private async notInterested(viewerId?: string): Promise<Prisma.ListingWhereInput> {
    const ids = await this.notInterestedIds(viewerId);
    return ids.length ? { id: { notIn: ids } } : {};
  }

  /** The 500 latest «Не интересно» marks: older ones have mostly sold anyway, and the list goes into every query. */
  private async notInterestedIds(viewerId?: string): Promise<string[]> {
    if (!viewerId) return [];
    const rows = await this.prisma.signal.findMany({
      where: { userId: viewerId, type: 'not_interested', listingId: { not: null } },
      select: { listingId: true },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return rows.map((r) => r.listingId!);
  }

  async setNotInterested(userId: string, listingId: string, on: boolean) {
    await this.prisma.signal.deleteMany({ where: { userId, listingId, type: 'not_interested' } });
    if (on) await this.recs.record(userId, 'not_interested', listingId);
    return { ok: true };
  }

  /**
   * `orderKey`: which «Для вас» order to page through (the home feed's, or a block of its own like the item page's).
   * `sort`: the sort menu beside «Фильтры» (search-view.tsx) — it orders the feed the way it orders a search, while the
   * chip keeps filtering it (auctions, «До 50 BYN»).
   */
  async feed(chip: string, offset: number, limit: number, viewerId?: string, market?: Market, orderKey: string = market ?? 'brands', sort?: FeedSort) {
    // Guests have no «Для вас»: they get «Новое». A signed-in person without a profile yet sees the popular items.
    const effective = chip === 'for_you' && !viewerId ? 'new' : chip;
    const notInterested = await this.notInterestedIds(viewerId);
    const where: Prisma.ListingWhereInput = { status: { in: VISIBLE_IN_FEED }, ...marketWhere(market), ...(notInterested.length ? { id: { notIn: notInterested } } : {}) };
    if (effective === 'under_50') where.price = { lte: 50 };
    if (['clothing', 'shoes', 'accessories', 'bags'].includes(effective)) {
      where.category = { in: categoriesInGroup(effective as 'clothing') };
    }
    // Without a chosen sort the chip orders the feed itself: «Для вас» and «Популярное» by their own ranking, the rest
    // by freshness.
    const order: FeedSort = sort ?? (effective === 'for_you' || effective === 'popular' ? effective : 'new');

    if (order === 'for_you' || order === 'popular') {
      // The 1000 latest items are the same for everyone for a minute: loaded once, then each viewer's own items and
      // «Не интересно» are taken out (frame 06: own items are excluded from personalised and popular feeds).
      const shared = await this.cache.get(`pool:${market ?? 'brands'}`, 60_000, () =>
        this.prisma.listing.findMany({ where: { status: 'PUBLISHED', ...marketWhere(market) }, select: RANK_SELECT, orderBy: { publishedAt: 'desc' }, take: CANDIDATE_POOL }),
      );
      // A chip's own filter (a price cap, a category group) narrows the pool too; such a feed is not the shared one.
      const filtered = !!where.price || !!where.category;
      const hidden = new Set(notInterested);
      const pool = (filtered ? await this.prisma.listing.findMany({ where: { ...where, status: 'PUBLISHED' }, select: RANK_SELECT, orderBy: { publishedAt: 'desc' }, take: CANDIDATE_POOL }) : shared).filter(
        (p) => p.sellerId !== viewerId && !hidden.has(p.id),
      );
      const ids =
        order === 'for_you' && (await this.recs.hasProfile(viewerId!))
          ? await this.recs.forYou(viewerId!, orderKey, pool, offset === 0)
          : await this.recs.rankPopular(pool);
      return { chip: effective, items: await this.cardsByIds(ids.slice(offset, offset + limit), viewerId), total: ids.length };
    }

    if (effective === 'auctions') {
      const auctionWhere: Prisma.ListingWhereInput = { status: 'PUBLISHED', ...marketWhere(market), auctions: { some: { status: 'ACTIVE' } } };
      const [rows, total] = await Promise.all([
        this.prisma.auction.findMany({
          where: { status: 'ACTIVE', listing: { status: 'PUBLISHED', ...marketWhere(market) } },
          orderBy: { endsAt: 'asc' },
          skip: offset,
          take: limit,
          select: { listingId: true },
        }),
        this.prisma.listing.count({ where: auctionWhere }),
      ]);
      return { chip: effective, items: await this.cardsByIds(rows.map((r) => r.listingId), viewerId), total };
    }
    // Cheaper or dearer first; otherwise newest first, but no two of a kind side by side.
    const priceOrder: Prisma.ListingOrderByWithRelationInput[] | null =
      order === 'cheap' ? [{ price: { sort: 'asc', nulls: 'last' } }] : order === 'expensive' ? [{ price: { sort: 'desc', nulls: 'last' } }] : null;
    // This feed is capped at the candidate pool. Its length is already the capped count.
    // Only the prefix through this page participates in the ordering.
    const pool = await this.prisma.listing.findMany({
      where,
      select: { id: true, category: true, subcategory: true, sellerId: true },
      orderBy: priceOrder ?? [{ liftedAt: { sort: 'desc', nulls: 'last' } }, { publishedAt: 'desc' }],
      take: CANDIDATE_POOL,
    });
    const ordered = priceOrder ? pool : spread(pool, offset + limit);
    const ids = ordered.slice(offset, offset + limit).map(p => p.id);
    return { chip: effective, items: await this.cardsByIds(ids, viewerId), total: pool.length };
  }

  /**
   * Data for the home page, the brands' showcase: the feed above is market=brands, under it the brands themselves and
   * the categories. The second-hand market lives on its own page (/resale) and isn't mixed in here.
   */
  async home(viewerId?: string, compact = false) {
    // Counts and category tiles are the same for everyone: computed at most every two minutes. The brands block is
    // too for guests; a signed-in viewer gets their own (their brand left out, «Вы подписаны»).
    const [shared, brands] = await Promise.all([
      this.cache.get(compact ? 'home:compact' : 'home', 120_000, () => this.homeShared(compact)),
      viewerId ? this.topWardrobes(viewerId, 'brands') : this.cache.get('home:brands', 120_000, () => this.topWardrobes(undefined, 'brands')),
    ]);
    return { totalVisible: shared.totalVisible, brandsVisible: shared.brandsVisible, brands, categories: shared.categories, forYouAvailable: !!viewerId };
  }

  /** How many things are on sale right now, for the footer of every page: one number, at most a minute old. */
  publicCount() {
    return this.cache.get('count', 60_000, async () => ({ total: await this.prisma.listing.count({ where: { status: { in: VISIBLE_IN_FEED } } }) }));
  }

  private async homeShared(compact: boolean) {
    const [totalVisible, brandsVisible, categoryCounts] = await Promise.all([
      this.prisma.listing.count({ where: { status: { in: VISIBLE_IN_FEED } } }),
      this.prisma.listing.count({ where: { status: { in: VISIBLE_IN_FEED }, ...marketWhere('brands') } }),
      compact ? [] : this.prisma.listing.groupBy({ by: ['category'], where: { status: 'PUBLISHED', ...marketWhere('brands') }, _count: true }),
    ]);

    const categories = await Promise.all(
      categoryCounts
        .filter((c) => c.category)
        .sort((a, b) => b._count - a._count)
        .slice(0, 8)
        .map(async (c) => {
          // The tile is 4:5 and its photo fills it edge to edge: among the category's popular items, the cover whose
          // proportions are closest to the tile's (the least cropped); popularity breaks ties.
          const popular = await this.prisma.listing.findMany({ where: { status: 'PUBLISHED', category: c.category, ...marketWhere('brands') }, include: cardInclude, orderBy: { favoritesCount: 'desc' }, take: 30 });
          const misfit = (l: CardListing) => (l.photos[0] ? Math.abs(Math.log(l.photos[0].width / l.photos[0].height / TILE_RATIO)) : Infinity);
          const sample = popular.reduce<CardListing | null>((best, l) => (!best || misfit(l) < misfit(best) - 0.02 ? l : best), null);
          return { slug: c.category!, label: categoryBySlug(c.category)?.label ?? c.category!, count: c._count, cover: sample ? serializeCard(sample).cover : null };
        }),
    );

    return { totalVisible, brandsVisible, categories };
  }

  /** Wardrobe cards (summary + collage) for these sellers, in this order; summaries are one batch. */
  private async wardrobeCards(sellerIds: string[], viewerId?: string) {
    if (!sellerIds.length) return [];
    const [summaries, collages] = await Promise.all([this.sellerSummaries(sellerIds, viewerId), this.collages(sellerIds)]);
    return sellerIds.flatMap((id) => {
      const s = summaries.get(id);
      return s ? [{ ...s, collage: collages.get(id) ?? [] }] : [];
    });
  }

  /** The sellers with the most on sale, each with a collage of their latest items (home: the brands). */
  private async topWardrobes(viewerId: string | undefined, market: Market) {
    const top = await this.prisma.listing.groupBy({
      by: ['sellerId'],
      where: {
        status: 'PUBLISHED',
        sellerId: viewerId ? { not: viewerId } : undefined,
        ...marketWhere(market),
        // The brands' block shows brands: a reseller whose single item an admin let into the catalogue isn't one.
        ...(market === 'brands' ? { seller: { brandVerifiedAt: { not: null } } } : {}),
      },
      _count: true,
      orderBy: { _count: { sellerId: 'desc' } },
      take: 6,
    });
    return this.wardrobeCards(
      top.map((t) => t.sellerId),
      viewerId,
    );
  }

  /** «Гардеробы»: other people's wardrobes with something on sale, the most recently active first. */
  async publicShops() {
    return this.cache.get('publicShops', 60_000, async () => {
      const rows = await this.prisma.user.findMany({
        where: { ...PUBLIC_PROFILE, blockedAt: null, catalogApprovedAt: { not: null }, brandVerifiedAt: null,
          listings: { some: { market: 'CATALOG', status: 'PUBLISHED', hiddenByAdmin: false } } },
        select: { username: true, city: true, shopDisplayName: true, shopSpecialization: true },
        orderBy: [{ shopDisplayName: 'asc' }, { username: 'asc' }],
      });
      return rows.map(({username, city, shopDisplayName, shopSpecialization}) =>
        ({username, city, name: shopDisplayName || '@' + username, specialty: shopSpecialization}));
    });
  }

  async wardrobes(offset: number, limit: number, q: string | undefined, viewerId?: string) {
    const where: Prisma.ListingWhereInput = {
      status: 'PUBLISHED',
      // Wardrobes are the second-hand market's people; brands stand on the home page.
      ...marketWhere('resale'),
      seller: { brandVerifiedAt: null, catalogApprovedAt: null },
      ...(viewerId ? { sellerId: { not: viewerId } } : {}),
      ...(q?.trim() ? { seller: { brandVerifiedAt: null, catalogApprovedAt: null, OR: [
        { username: { contains: q.trim().replace(/^@/, '').toLowerCase() } },
        ...(q.trim().startsWith('@') ? [] : [{ displayName: { contains: q.trim(), mode: 'insensitive' as const } }]),
      ] } } : {}),
    };
    const all = await this.prisma.listing.groupBy({ by: ['sellerId'], where, _max: { publishedAt: true }, orderBy: { _max: { publishedAt: 'desc' } } });
    // Each wardrobe is a collage and a summary: a page is capped whatever `limit` asks for.
    const page = all.slice(offset, offset + Math.min(limit, WARDROBES_MAX));
    const items = await this.wardrobeCards(
      page.map((t) => t.sellerId),
      viewerId,
    );
    return { items, total: all.length };
  }

  async search(q: SearchQueryT, viewerId?: string) {
    // "Мой размер": the sizes the buyer saved in the profile.
    if (q.my_size === '1' && viewerId) {
      const me = await this.prisma.user.findUnique({ where: { id: viewerId }, select: { sizes: true } });
      const s = (me?.sizes ?? {}) as PreferredSizes;
      const mine = [...(s.clothing ?? []), ...(s.shoes ?? []), ...(s.jeans ?? [])];
      if (mine.length) q = { ...q, size: [...new Set([...(q.size ?? []), ...mine])] };
    }
    const where: Prisma.ListingWhereInput = { AND: [this.searchWhere(q), marketWhere(q.market), await this.notInterested(viewerId)] };
    let items;
    let total: number;
    if (q.sort === 'similar' && q.ids) {
      // A search by photo: the items keep the order the photo ranked them in, whatever narrowed them.
      const found = new Set((await this.prisma.listing.findMany({ where, select: { id: true } })).map((r) => r.id));
      const ids = q.ids.filter((id) => found.has(id));
      total = ids.length;
      items = await this.cardsByIds(ids.slice(q.offset, q.offset + q.limit), viewerId);
    } else if (q.sort === 'for_you' && viewerId) {
      const pool = await this.prisma.listing.findMany({
        where,
        select: RANK_SELECT,
        orderBy: { publishedAt: 'desc' },
        take: CANDIDATE_POOL,
      });
      const ids = await this.recs.rankForUser(viewerId, pool);
      total = ids.length;
      items = await this.cardsByIds(ids.slice(q.offset, q.offset + q.limit), viewerId);
    } else {
      const orderBy: Prisma.ListingOrderByWithRelationInput[] =
        q.sort === 'cheap'
          ? [{ price: { sort: 'asc', nulls: 'last' } }]
          : q.sort === 'expensive'
            ? [{ price: { sort: 'desc', nulls: 'last' } }]
            : q.sort === 'popular'
              ? [{ favoritesCount: 'desc' }, { viewsCount: 'desc' }]
              : [{ liftedAt: { sort: 'desc', nulls: 'last' } }, { publishedAt: 'desc' }];
      const [rows, count] = await Promise.all([
        this.prisma.listing.findMany({ where, include: cardInclude, orderBy, skip: q.offset, take: q.limit }),
        this.prisma.listing.count({ where }),
      ]);
      items = await this.cards(rows, viewerId);
      total = count;
    }

    // What the person searches for shapes «Для вас» (the first page only, so scrolling doesn't count twice).
    if (viewerId && q.offset === 0 && !q.ids) {
      const meta = { category: q.category, brand: q.brand, style: q.style, size: q.size, color: q.color };
      const traits = Object.values(meta).some((v) => v?.length);
      if (q.q?.trim() || traits) await this.recs.record(viewerId, q.q?.trim() ? 'search' : 'filter', undefined, meta);
    }

    // Empty-state hint (frame 07): "без фильтра «M» — 23 вещи".
    let relax: { filter: string; label: string; count: number } | null = null;
    if (total === 0) {
      const hasFilters = !!(q.category?.length || q.subcategory?.length || q.style?.length || q.size?.length || q.color?.length || q.brand?.length || q.price_max != null || q.condition?.length);
      const candidates: Array<[keyof SearchQueryT, string]> = [
        // After a natural-language search the leftover words are the most likely culprit.
        ...(q.q && hasFilters ? ([['q', `слов «${q.q}»`]] as Array<[keyof SearchQueryT, string]>) : []),
        ['style', `стиля «${q.style?.join(', ')}»`],
        ['subcategory', 'подкатегории'],
        ['size', `«${q.size?.join(', ')}»`],
        ['condition', 'по состоянию'],
        ['color', 'по цвету'],
        ['brand', `«${q.brand?.join(', ')}»`],
        ['price_max', 'по цене'],
        ['city', `«${q.city}»`],
      ];
      // At most three extra counts: an empty result page shouldn't cost ten full scans.
      let tries = 0;
      for (const [key, label] of candidates) {
        const value = q[key];
        if (value == null || (Array.isArray(value) && !value.length)) continue;
        if (++tries > 3) break;
        const count = await this.prisma.listing.count({ where: { AND: [this.searchWhere({ ...q, [key]: undefined, ...(key === 'price_max' ? { price_min: undefined } : {}) }), marketWhere(q.market)] } });
        if (count > 0) {
          relax = { filter: key, label, count };
          break;
        }
      }
    }
    return { items, total, relax };
  }

  private searchWhere(q: SearchQueryT): Prisma.ListingWhereInput {
    const and: Prisma.ListingWhereInput[] = [];
    if (q.ids) and.push({ id: { in: q.ids } });
    if (q.q && /^[1-9]\d{8,9}$/.test(q.q.trim())) {
      and.push({ id: q.q.trim() });
    } else if (q.q && /^@[a-z0-9_]{3,24}$/i.test(q.q.trim())) {
      and.push({ seller: { username: q.q.trim().slice(1).toLowerCase() } });
    } else if (q.q) {
      const query = q.q.trim().toLowerCase().replace(/\s+/g, ' ');
      // Curated intent expansion only for broad queries. A seller's specialty alone
      // never establishes that a particular item is rare or vintage.
      const niche = /^(?:где )?(?:купить )?(нишевая одежда|нишевую одежду|нишевые вещи|редкие вещи|нишевая мода|независимые бренды(?: одежды)?)(?: в (беларуси|минске))?$/u.exec(query);
      if (niche) {
        const terms = niche[1].startsWith('независимые') ? ['независим', 'локальный бренд', 'собственный бренд']
          : ['нишев', 'архивн', 'редкая', 'редкий', 'редкое', 'винтаж', 'лимитирован', 'малый тираж'];
        and.push({ OR: terms.flatMap(term => [
          { title: { contains: term, mode: 'insensitive' as const } },
          { description: { contains: term, mode: 'insensitive' as const } },
        ]) });
        if (niche[2] === 'минске') and.push({ city: 'Минск' });
      }
      for (const token of niche ? [] : query.split(/\s+/).filter(Boolean).slice(0, 6)) {
        // Crude Russian stemming: match on the word without its last 1–2 letters ("куртки" → "курт").
        const stem = token.length > 5 ? token.slice(0, -2) : token.length > 3 ? token.slice(0, -1) : token;
        const catMatches = CATEGORIES.filter((c) => c.label.toLowerCase().includes(stem) || c.slug.includes(token)).map((c) => c.slug);
        const subMatches = CATEGORIES.flatMap((c) => c.subcategories.filter((s) => s.label.toLowerCase().includes(stem)).map((s) => s.slug));
        and.push({
          OR: [
            { title: { contains: stem, mode: 'insensitive' } },
            { brand: { contains: stem, mode: 'insensitive' } },
            { description: { contains: stem, mode: 'insensitive' } },
            ...(catMatches.length ? [{ category: { in: catMatches } }] : []),
            ...(subMatches.length ? [{ subcategory: { in: subMatches } }] : []),
          ],
        });
      }
    }
    if (q.category?.length) and.push({ category: { in: q.category } });
    if (q.subcategory?.length) and.push({ subcategory: { in: q.subcategory } });
    if (q.style?.length) and.push({ styleTags: { hasSome: q.style } });
    if (q.gender?.length) {
      // A gender that wasn't chosen means "fits anyone": such items show up for women and for men,
      // except skirts and dresses for men.
      const g = q.gender.filter((x): x is 'MALE' | 'FEMALE' => x === 'MALE' || x === 'FEMALE');
      const womenOnly = g.length === 1 && g[0] === 'MALE' ? CATEGORIES.filter((c) => c.genders && !c.genders.includes('MALE')).map((c) => c.slug) : [];
      const neutral = { OR: [{ gender: null }, { gender: 'UNISEX' as const }], ...(womenOnly.length ? { category: { notIn: womenOnly } } : {}) };
      if (g.length) and.push({ OR: [{ gender: { in: g } }, neutral] });
    }
    if (q.size?.length) and.push({ OR: [{ sizeValue: { in: q.size } }, { sizes: { hasSome: q.size } }] });
    if (q.condition?.length) and.push({ condition: { in: q.condition as ('GOOD' | 'LIKE_NEW')[] } });
    if (q.color?.length) and.push({ color: { in: q.color } });
    if (q.brand?.length) and.push({ OR: q.brand.map((b) => ({ brand: { equals: canonicalBrand(b) ?? b, mode: 'insensitive' as const } })) });
    if (q.city) and.push({ city: q.city });
    if (q.seller) and.push({ seller: { username: q.seller.replace(/^@/, '').toLowerCase() } });
    if (q.price_min != null || q.price_max != null) and.push({ price: { gte: q.price_min, lte: q.price_max } });
    return { hiddenByAdmin: false, seller: { ...PUBLIC_PROFILE, blockedAt: null }, status: q.available === '1' ? 'PUBLISHED' : { in: VISIBLE_IN_FEED }, AND: and };
  }

  /** Crawlers fetch it often and it is 45 000 rows: rebuilt at most every five minutes. */
  sitemap() {
    return this.cache.get('sitemap', 300_000, () => this.buildSitemap());
  }

  private async buildSitemap() {
    const soldSince = new Date(Date.now() - SOLD_INDEXED_DAYS * 24 * 3600_000);
    const [listings, sellers] = await Promise.all([
      // Sold items stay while their page is still in search (item page metadata); the cover goes in as an image entry.
      this.prisma.listing.findMany({
        where: { OR: [{ status: { in: ['PUBLISHED', 'RESERVED'] } }, { status: 'SOLD', soldAt: { gte: soldSince } }], hiddenByAdmin: false, seller: PUBLIC_PROFILE },
        include: { photos: { where: { isDefect: false }, orderBy: [{ isCover: 'desc' }, { order: 'asc' }], take: 3 } },
        orderBy: { liftedAt: 'desc' },
        take: 45_000,
      }),
      this.prisma.listing.groupBy({ by: ['sellerId'], where: { status: 'PUBLISHED', hiddenByAdmin: false }, _max: { updatedAt: true } }),
    ]);
    const users = await this.prisma.user.findMany({ where: { id: { in: sellers.map((s) => s.sellerId) }, blockedAt: null, ...PUBLIC_PROFILE }, select: { id: true, username: true, updatedAt: true } });
    const last = new Map(sellers.map((s) => [s.sellerId, s._max.updatedAt]));
    return {
      listings: listings.map((l) => ({ id: l.id, path: itemPath(l), updatedAt: l.updatedAt, images: l.photos.map((p) => photoUrls(p).l) })),
      wardrobes: users.map((u) => ({ username: u.username, updatedAt: new Date(Math.max(u.updatedAt.getTime(), last.get(u.id)?.getTime() ?? 0)) })),
    };
  }

  // ---------- wardrobe ----------

  /**
   * A wardrobe page: counts per section, and one section's items, WARDROBE_PAGE at a time (`offset`, `hasMore`), so a
   * big shop's wardrobe isn't loaded whole on every visit. Visitors see sold items after everything else.
   */
  async wardrobe(username: string, viewerId: string | undefined, section: string, sort: string, offset = 0, filters: OwnerFiltersT = {}) {
    // A hidden or deleted account has no public wardrobe; its owner still sees theirs.
    const user = await visibleProfile(this.prisma, username, viewerId);
    const isOwner = viewerId === user.id;

    // Visitors see PUBLISHED, RESERVED and SOLD; the owner also sees hidden and blocked items, and drafts apart.
    const statuses: ListingStatus[] = isOwner ? ['PUBLISHED', 'RESERVED', 'SOLD', 'HIDDEN', 'BLOCKED'] : ['PUBLISHED', 'RESERVED', 'SOLD'];
    const base: Prisma.ListingWhereInput = { sellerId: user.id, status: { in: statuses } };
    const freshSince = new Date(Date.now() - 14 * DAY_MS);
    const sectionWhere: Prisma.ListingWhereInput =
      section === 'all'
        ? {}
        : section === 'new'
          ? { publishedAt: { gte: freshSince } }
          : section === 'selling'
            ? { status: 'PUBLISHED' }
            : section === 'sold'
              ? { status: 'SOLD' }
              : { category: { in: categoriesInSection(section as WardrobeSection) } };
    const orderBy: Prisma.ListingOrderByWithRelationInput =
      sort === 'old' ? { createdAt: 'asc' } : sort === 'cheap' ? { price: 'asc' } : sort === 'expensive' ? { price: 'desc' } : { createdAt: 'desc' };

    // A storefront can narrow the public inventory, never request private statuses or search internal SKUs.
    const f = isOwner ? filters : {
      ...filters,
      state: filters.state && statuses.includes(filters.state as ListingStatus) ? filters.state : undefined,
    };
    const match: Prisma.ListingWhereInput = {};
    if (f.term) {
      const contains = { contains: f.term.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const };
      match.OR = [{ title: contains }, ...(isOwner ? [{ sellerSku: contains }] : []), { id: f.term.replace(/^№\s*/, '') }];
    }
    if (f.brand) match.brand = { contains: f.brand.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' };
    if (f.size) match.AND = [{ OR: [{ sizeValue: { equals: f.size, mode: 'insensitive' } }, { sizes: { has: f.size.toUpperCase() } }] }];
    if (f.color) match.color = f.color;
    if (f.condition) match.condition = f.condition;
    if (f.min != null || f.max != null) match.price = { gte: f.min, lte: f.max };
    if (f.format === 'OFFERS') match.priceNegotiable = true;
    else if (f.format) match.saleType = f.format;
    const draftsOnly = f.state === 'DRAFT' || f.state === 'SCHEDULED';
    if (f.state) match.status = f.state === 'SCHEDULED' ? 'DRAFT' : f.state;
    if (f.state === 'SCHEDULED') match.scheduledAt = { not: null };
    const [byCategory, fresh, rows, draftRows, seller] = await Promise.all([
      this.prisma.listing.groupBy({ by: ['category', 'status'], where: isOwner ? { sellerId: user.id, status: { in: [...statuses, 'DRAFT'] } } : base, _count: { _all: true } }),
      this.prisma.listing.count({ where: { ...base, publishedAt: { gte: freshSince } } }),
      draftsOnly ? Promise.resolve([] as CardListing[]) : this.wardrobePage({ AND: [base, sectionWhere, match] }, orderBy, offset, isOwner),
      isOwner && (!f.state || draftsOnly) && !['selling','sold','new'].includes(section)
        ? this.prisma.listing.findMany({ where: { sellerId: user.id, status: 'DRAFT', AND: [match, sectionWhere] },
            include: cardInclude, orderBy: [orderBy, { id: 'asc' }], skip: offset, take: WARDROBE_PAGE + 1 })
        : Promise.resolve([] as CardListing[]),
      this.sellerSummary(user.id, viewerId),
    ]);

    const counts = { all: 0, top: 0, bottom: 0, shoes: 0, accessories: 0, new: fresh, selling: 0, sold: 0 };
    const statusCounts: Record<string,number> = {};
    for (const g of byCategory) {
      statusCounts[g.status] = (statusCounts[g.status] ?? 0) + g._count._all;
      if (g.status === 'DRAFT') continue;
      const n = g._count._all;
      counts.all += n;
      counts[categoryBySlug(g.category)?.section ?? 'accessories'] += n;
      if (g.status === 'PUBLISHED') counts.selling += n;
      if (g.status === 'SOLD') counts.sold += n;
    }

    const filterCounts = { ...counts };
    for (const g of byCategory) {
      if (g.status !== 'DRAFT') continue;
      filterCounts.all += g._count._all;
      const section = categoryBySlug(g.category)?.section;
      if (section) filterCounts[section] += g._count._all;
    }
    const hasMore = rows.length > WARDROBE_PAGE || draftRows.length > WARDROBE_PAGE;
    draftRows.length = Math.min(draftRows.length, WARDROBE_PAGE);
    const page = rows.slice(0, WARDROBE_PAGE);
    // The owner sees each item's numbers on its card and in the list view; visitors never do.
    const stats = isOwner ? await this.ownerStats([...page, ...draftRows]) : null;
    const withStats = <T extends { id: string }>(c: T) => (stats ? { ...c, stats: stats.get(c.id) ?? null } : c);
    const cards = (await this.cards(page, viewerId)).map(withStats);
    // The default order mixes kinds (no two of a kind side by side); an explicit sort is kept as asked.
    // For visitors sold items stay last (frame 09): the page is already ordered that way, so each part is mixed apart.
    const mix = (part: typeof cards) => {
      if (sort !== 'new') return part;
      const byId = new Map(page.map((l) => [l.id, l]));
      return spread(part.map((c) => ({ c, category: c.category, subcategory: byId.get(c.id)?.subcategory ?? null, sellerId: user.id }))).map((x) => x.c);
    };
    const ordered = isOwner ? mix(cards) : [...mix(cards.filter((c) => c.status !== 'SOLD')), ...mix(cards.filter((c) => c.status === 'SOLD'))];
    const groups = (['top', 'bottom', 'shoes', 'accessories'] as const)
      .map((s) => ({ section: s, items: ordered.filter((c) => (categoryBySlug(c.category)?.section ?? 'accessories') === s) }))
      .filter((g) => g.items.length);

    return {
      seller,
      isOwner,
      counts,
      ...(isOwner ? { statusCounts, filterCounts } : {}),
      /** The page in the order asked for (sort, or the mixed default with sold last): the grid shows this. */
      items: ordered,
      groups,
      drafts: isOwner ? mix((await this.cards(draftRows, viewerId)).map(withStats)) : [],
      offset,
      /** More of this section past this page: ask again with `offset` + 200. */
      hasMore,
      nextOffset: hasMore ? offset + WARDROBE_PAGE : null,
    };
  }

  /**
   * WARDROBE_PAGE + 1 items of a wardrobe from `offset` (the extra one tells there is more). For visitors the unsold
   * items come first and sold ones after, paged as one list.
   */
  /**
   * What the owner sees under each of their items: views and ♡ (kept on the listing), contacts — how many wrote,
   * offered a price or asked to buy (ListingStat, every day summed; ichiba shows no phone, so this is the
   * «просмотр контактов» of a classifieds site) — the photos, and the days since it went on sale.
   */
  private async ownerStats(listings: Array<{ id: string; viewsCount: number; favoritesCount: number; publishedAt: Date | null }>) {
    const ids = listings.map((l) => l.id);
    if (!ids.length) return new Map<string, OwnerStats>();
    const [contacts, photos] = await Promise.all([
      this.prisma.listingStat.groupBy({ by: ['listingId'], where: { listingId: { in: ids } }, _sum: { chats: true, offers: true, requests: true } }),
      this.prisma.photo.groupBy({ by: ['listingId'], where: { listingId: { in: ids } }, _count: { _all: true } }),
    ]);
    const contactsBy = new Map(contacts.map((c) => [c.listingId, (c._sum.chats ?? 0) + (c._sum.offers ?? 0) + (c._sum.requests ?? 0)]));
    const photosBy = new Map(photos.map((p) => [p.listingId, p._count._all]));
    return new Map<string, OwnerStats>(
      listings.map((l) => [
        l.id,
        {
          views: l.viewsCount,
          favorites: l.favoritesCount,
          contacts: contactsBy.get(l.id) ?? 0,
          photos: photosBy.get(l.id) ?? 0,
          days: l.publishedAt ? Math.max(0, Math.floor((Date.now() - l.publishedAt.getTime()) / DAY_MS)) : null,
        },
      ]),
    );
  }

  private async wardrobePage(where: Prisma.ListingWhereInput, orderBy: Prisma.ListingOrderByWithRelationInput, offset: number, isOwner: boolean): Promise<CardListing[]> {
    const take = WARDROBE_PAGE + 1;
    if (isOwner) return this.prisma.listing.findMany({ where, include: cardInclude, orderBy, skip: offset, take });
    const unsold: Prisma.ListingWhereInput = { AND: [where, { status: { not: 'SOLD' } }] };
    const sold: Prisma.ListingWhereInput = { AND: [where, { status: 'SOLD' }] };
    const unsoldCount = await this.prisma.listing.count({ where: unsold });
    const first = offset < unsoldCount ? await this.prisma.listing.findMany({ where: unsold, include: cardInclude, orderBy, skip: offset, take }) : [];
    if (first.length >= take) return first;
    const rest = await this.prisma.listing.findMany({ where: sold, include: cardInclude, orderBy, skip: Math.max(0, offset - unsoldCount), take: take - first.length });
    return [...first, ...rest];
  }
}
