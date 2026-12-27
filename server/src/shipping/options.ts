import type { PrismaService } from '../prisma/prisma.service.js';
import { carrier, dispatch } from './providers.js';

export async function checkoutOptions(db: PrismaService, ids: string[]) {
  const rows = await db.shippingProfile.findMany({
    where: { userId: { in: ids } },
    select: { userId: true, dispatch: true, disabledCarriers: true },
  });
  return Object.fromEntries(
    rows.flatMap((row) => {
      if (!row.dispatch && !row.disabledCarriers.length) return [];
      const settings = row.dispatch ? dispatch.parse(row.dispatch) : null;
      const carriers = (settings?.carriers ?? carrier.options).filter(code => !row.disabledCarriers.includes(code));
      const payer = settings?.payer;
      return [[row.userId, { carriers, payer: payer ?? 'CHOICE' }] as const];
    }),
  );
}

export async function shippingOptions(db: PrismaService, ids: string[]) {
  return Object.fromEntries(Object.entries(await checkoutOptions(db, ids)).map(([id, options]) => [id, options.carriers]));
}
