import type { PrismaService } from '../prisma/prisma.service.js';
import { dispatch } from './providers.js';

export async function shippingOptions(db: PrismaService, ids: string[]) {
  const rows = await db.shippingProfile.findMany({
    where: { userId: { in: ids }, user: { brandVerifiedAt: { not: null } } },
    select: { userId: true, dispatch: true },
  });
  return Object.fromEntries(rows.flatMap((row) => (row.dispatch ? [[row.userId, dispatch.parse(row.dispatch).carriers] as const] : [])));
}
