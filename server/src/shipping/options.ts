import type { PrismaService } from '../prisma/prisma.service.js';
import { carrier, dispatch } from './providers.js';

export async function checkoutOptions(db: PrismaService, ids: string[]) {
  const rows = await db.shippingProfile.findMany({
    where: { userId: { in: ids } },
    select: { userId: true, payer: true, dispatch: true, disabledCarriers: true },
  });
  return Object.fromEntries(
    rows.flatMap((row) => {
      if (!row.dispatch && !row.disabledCarriers.length && row.payer === 'CHOICE') return [];
      const settings = row.dispatch ? dispatch.parse(row.dispatch) : null;
      const carriers = (settings?.carriers ?? carrier.options).filter(code => !row.disabledCarriers.includes(code));
      const payer = row.payer === 'SELLER' || row.payer === 'BUYER' ? row.payer : 'CHOICE';
      return [[row.userId, { carriers, payer } as const] as const];
    }),
  );
}

export async function shippingOptions(db: PrismaService, ids: string[]) {
  return Object.fromEntries(Object.entries(await checkoutOptions(db, ids)).map(([id, options]) => [id, options.carriers]));
}
