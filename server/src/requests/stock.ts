import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;
type Stock = { multipleItems: boolean; stockQuantity: number | null; sizes: string[] };
export const capacity = (l: Stock) => l.multipleItems ? l.stockQuantity : l.sizes.length > 1 ? null : 1;
export async function lockStock(tx: Tx, ids: string[]) {
  if (ids.length) await tx.$queryRaw(Prisma.sql`SELECT id FROM "Listing" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`);
}

// Pending requests compete independently. Accepted units count against capacity
// without changing the public listing or its physical stock.
export async function checkCapacity(tx: Tx, listingId: string, stock: Stock, units: number) {
  const limit = capacity(stock);
  if (limit == null) return;
  const busy = await tx.buyRequestItem.count({ where: {
    listingId, bodyMeasurements: { equals: Prisma.DbNull },
    request: { status: { in: ['ACCEPTED','WAITING_PAYMENT','WAITING_HANDOVER','HANDED_OVER','IN_TRANSIT','RECEIVED','DISPUTED'] } },
  } });
  if (busy + units > limit) throw new ConflictException({ message: 'Недостаточно экземпляров с учётом подтверждённых сделок', code: 'UNAVAILABLE' });
}

export function stockCounts(ids: string[]) {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

// Called only after the guarded transition to COMPLETED, in the same transaction.
export async function finishStock(tx: Tx, ids: string[]) {
  const counts = stockCounts(ids);
  const sold: string[] = [];
  await lockStock(tx, [...counts.keys()]);
  for (const [id, units] of counts) {
    const item = await tx.listing.findUniqueOrThrow({ where: { id }, select: { sizes:true, multipleItems:true, stockQuantity:true, status:true } });
    const limit = capacity(item);
    if (limit == null) continue;
    const left = Math.max(0, limit - units);
    const close = !left && ['PUBLISHED','RESERVED'].includes(item.status);
    await tx.listing.update({ where:{id}, data:{
      ...(item.multipleItems ? { stockQuantity:left } : {}),
      ...(close ? { status:'SOLD' as const, soldAt:new Date() } : {}),
    } });
    if (close) sold.push(id);
  }
  if (sold.length) {
    await tx.offer.updateMany({where:{listingId:{in:sold},status:'PENDING'},data:{status:'CANCELLED'}});
    const pending = await tx.buyRequest.findMany({where:{status:'PENDING_SELLER',items:{some:{listingId:{in:sold},bodyMeasurements:{equals:Prisma.DbNull}}}},select:{id:true}});
    for (const {id} of pending) {
      const reason = 'Все экземпляры проданы';
      const moved = await tx.buyRequest.updateMany({where:{id,status:'PENDING_SELLER'},data:{status:'DECLINED',reason}});
      if (moved.count) await tx.buyRequestEvent.create({data:{requestId:id,status:'DECLINED',reason}});
    }
  }
  return sold;
}
