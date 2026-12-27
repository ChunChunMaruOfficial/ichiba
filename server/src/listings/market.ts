import type { ListingMarket, Prisma } from '../generated/prisma/client.js';

/** `all` is only ever asked for on purpose («Искать и на вторичке» in the filters). */
export type Market = 'brands' | 'resale' | 'all';

/**
 * The main catalogue (brands) and the second-hand market are shown apart: brands don't want to stand next to
 * people's closets. Anything that lists items picks one, the catalogue when nothing is said. The section is the
 * listing's own `market` field (see `marketFor`), never guessed from its seller's name, price or text.
 */
export const marketWhere = (market: Market = 'brands'): Prisma.ListingWhereInput =>
  market === 'all' ? {} : { market: market === 'resale' ? 'RESALE' : 'CATALOG' };
/** The API's name for a listing's section. */
export const marketOf = (l: { market: ListingMarket }): Exclude<Market, 'all'> => (l.market === 'CATALOG' ? 'brands' : 'resale');

/** Who may list in the catalogue: a confirmed brand, or a seller an admin admitted after reviewing them. */
export interface SellerStanding {
  brandVerifiedAt: Date | null;
  catalogApprovedAt?: Date | null;
}
export const catalogSeller = (s: SellerStanding | null) => !!(s?.brandVerifiedAt || s?.catalogApprovedAt);

/** The automatic section follows the account, regardless of condition or tags. */
export function marketFor(seller: SellerStanding | null): ListingMarket {
  return catalogSeller(seller) ? 'CATALOG' : 'RESALE';
}

type ListingUpdater = { listing: { updateMany(args: Prisma.ListingUpdateManyArgs): Promise<{ count: number }> } };

export async function reclassifySeller(db: ListingUpdater, sellerId: string, seller: SellerStanding) {
  return db.listing.updateMany({
    where: { sellerId, marketByAdmin: false, status: { not: 'DELETED' } },
    data: { market: marketFor(seller) },
  });
}
