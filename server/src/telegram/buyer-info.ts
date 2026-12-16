/**
 * What the bot shows about a buyer in a request card: completed deals (as a buyer), the rating of their own shop
 * (hidden reviews excluded) and when the account was registered. Never email or phone.
 */
import type { PrismaService } from '../prisma/prisma.service.js';

export interface BuyerCardInfo {
  deals: number;
  rating: number | null;
  reviews: number;
  since: Date | null;
}

export async function buyerCardInfo(prisma: PrismaService, userId: string): Promise<BuyerCardInfo> {
  const [deals, stats, user] = await Promise.all([
    prisma.buyRequest.count({ where: { buyerId: userId, status: 'COMPLETED' } }),
    prisma.review.aggregate({ where: { sellerId: userId, hidden: false }, _avg: { rating: true }, _count: true }),
    prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
  ]);
  const reviews = stats._count;
  const rating = reviews ? Math.round((stats._avg.rating ?? 0) * 10) / 10 : null;
  return { deals, rating, reviews, since: user?.createdAt ?? null };
}

/** The fields `notificationMessage('request_new', p)` reads for the buyer line. */
export const buyerPayload = (info: BuyerCardInfo): Record<string, unknown> => ({
  buyerDeals: info.deals,
  buyerRating: info.rating,
  buyerReviews: info.reviews,
  ...(info.since ? { buyerSince: info.since.toISOString() } : {}),
});

/** The same fields, never failing the notification: an unavailable lookup just leaves the line out. */
export async function buyerPayloadFor(prisma: PrismaService, userId: string): Promise<Record<string, unknown>> {
  try {
    return buyerPayload(await buyerCardInfo(prisma, userId));
  } catch {
    return {};
  }
}
