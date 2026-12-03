import type { ListingMarket } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ActivityLogService } from './activity-log.service.js';

const actions = {
  offer_countered: 'OFFER_COUNTERED',
  offer_accepted: 'OFFER_ACCEPTED',
  offer_declined: 'OFFER_DECLINED',
  likers_offer: 'LIKERS_OFFER',
  auction_cancelled: 'AUCTION_CANCELLED',
  brand_applied: 'BRAND_APPLIED',
  look_created: 'LOOK_CREATED',
} as const;

/** Domain events whose intent is known to the service that performed the action. */
export function recordActivity(
  db: PrismaService,
  seller: string,
  action: keyof typeof actions,
  opts: { listingId?: string | null; market?: ListingMarket | null; detail?: string | null } = {},
) {
  ActivityLogService.log(db, { seller, kind: actions[action], code: action, listingId: opts.listingId, detail: opts.detail });
}
