import { identitySelect, publicIdentity } from '../users/public-name.js';
import type { Prisma } from '../generated/prisma/client.js';
import { photoUrls, type StoredPhoto } from '../media/media.service.js';
import { seoOf } from '../seo/seo.service.js';

export const cardInclude = {
  photos: { orderBy: [{ isCover: 'desc' }, { order: 'asc' }], take: 10, select: { width:true, height:true, key:true, provider:true } },
  seller: { select: { id: true, username: true, ...identitySelect } },
  video: { select: { id: true } },
  auctions: {
    where: { status: 'ACTIVE' },
    take: 1,
    select: { endsAt: true, startPrice: true, _count: { select: { bids: true } }, bids: { orderBy: { amount: 'desc' }, take: 1, select: { amount: true } } },
  },
} satisfies Prisma.ListingInclude;

export type CardListing = Prisma.ListingGetPayload<{ include: typeof cardInclude }>;

/** «S · M · L» for a listing with several sizes in stock. */
const sizeLabel = (l: { sizeValue: string | null; sizes: string[] }) => (l.sizes.length > 1 ? l.sizes.join(' · ') : l.sizeValue);

export const serializePhoto = (p: StoredPhoto & { id: string; width: number; height: number; isCover: boolean; isDefect: boolean; order: number }) => ({
  id: p.id,
  width: p.width,
  height: p.height,
  isCover: p.isCover,
  isDefect: p.isDefect,
  order: p.order,
  urls: photoUrls(p),
});

/** Item card used by every list (frame 05: photo, price, size; title/condition on hover). */
export function serializeCard(l: CardListing, favoriteIds?: Set<string>) {
  const cover = l.photos[0];
  return {
    id: l.id,
    article: l.id,
    slug: seoOf(l).slug,
    title: l.title,
    price: l.price,
    priceNegotiable: l.priceNegotiable,
    previousPrice: l.previousPrice,
    originalPrice: l.originalPrice,
    hasVideo: !!l.video,
    /** Owner's drafts only: when a scheduled draft goes live. */
    scheduledAt: l.status === 'DRAFT' ? l.scheduledAt : null,
    size: sizeLabel(l),
    /** «Несколько размеров»: the buyer picks a size on the item page before buying. */
    sizeSystem: l.sizeSystem,
    stockSizes: l.sizes.length > 1 ? l.sizes : undefined,
    multiSize: l.sizes.length > 1,
    condition: l.condition,
    /** «Новое»: с биркой (true) или без (false). */
    hasTags: l.hasTags,
    brand: l.brand,
    category: l.category,
    subcategory: l.subcategory,
    status: l.status,
    ...(l.photos.length > 1 && l.status === 'PUBLISHED' ? { previews:l.photos.slice(1).map(p=>photoUrls(p).m) } : {}),
    cover: cover ? { width: cover.width, height: cover.height, urls: photoUrls(cover) } : null,
    /** `brand`: a «Бренд» seller's name, which the card shows instead of the nickname; null for everyone else. */
    seller: { id: l.seller.id, username: l.seller.username, ...publicIdentity(l.seller), brand: l.seller.brandVerifiedAt ? (l.seller.brandName ?? l.seller.username) : null },
    /** The seller has the «Бренд» status: the card carries the brand seal. */
    isBrand: !!l.seller.brandVerifiedAt,
    /** The seals the brand chose for this item, in order; none for private sellers. */
    labels: l.seller.brandVerifiedAt ? l.labels : [],
    favoritesCount: l.favoritesCount,
    isFavorite: favoriteIds ? favoriteIds.has(l.id) : false,
    publishedAt: l.publishedAt,
    saleType: l.saleType,
    auction: l.auctions[0]
      ? { endsAt: l.auctions[0].endsAt, currentBid: l.auctions[0].bids[0]?.amount ?? null, startPrice: l.auctions[0].startPrice, bidsCount: l.auctions[0]._count.bids }
      : null,
  };
}

