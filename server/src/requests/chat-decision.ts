import { Body, ConflictException, Controller, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { classifyDecision, type Turn } from '../ai/chat-decision.js';
import { AiEnsemble, hashKey } from '../ai/ensemble/ensemble.js';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RequestsService } from './requests.service.js';

const input = z.object({ threadId: z.uuid(), messageId: z.uuid() }).strict();
const ticket = z.object({ token: z.uuid() }).strict();
const proposal = input.extend({ token: z.uuid(), fingerprint: z.string(), due: z.number(), action: z.enum(['ACCEPT', 'DECLINE']) });
const delay = 15_000;
const stale = () => new ConflictException({ message: 'Условия изменились. Ответьте на запрос вручную.' });

async function snapshot(db: Prisma.TransactionClient, sellerId: string, id: string, ref: z.infer<typeof input>) {
  const order = await db.buyRequest.findFirst({
    where: { id, sellerId, status: 'PENDING_SELLER', source: { in: ['BUY', 'CART'] }, seller: { chatAutoDecision: true } },
    select: {
      buyerId: true, createdAt: true, expiresAt: true, priceTotal: true, deliveryMethod: true,
      items: { select: { listingId: true, bodyMeasurements: true, size: true, price: true,
        listing: { select: { sellerId: true, status: true, price: true } } } },
      threads: { select: { id: true, sellerId: true, buyerId: true, listingId: true } },
    },
  });
  if (!order || order.items.length !== 1 || order.threads.length !== 1 || (order.expiresAt && order.expiresAt.getTime() <= Date.now())) return null;
  const [thread] = order.threads;
  const [item] = order.items;
  if (thread.id !== ref.threadId || thread.buyerId !== order.buyerId || thread.sellerId !== sellerId ||
      item.listingId !== thread.listingId || item.listing.sellerId !== sellerId || item.listing.status !== 'PUBLISHED' ||
      item.bodyMeasurements || item.price !== item.listing.price || item.price !== order.priceTotal) return null;
  // Never truncate the order context or use a previous order on this thread.
  const messages = await db.message.findMany({
    where: { threadId: thread.id, createdAt: { gte: order.createdAt } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 31,
    select: { id: true, senderId: true, body: true, createdAt: true, kind: true, editedAt: true, deletedAt: true,
      hiddenFor: true, hiddenContacts: true, risk: true, replyToId: true },
  });
  const last = messages.at(-1);
  if (messages.length > 30 || !last || last.id !== ref.messageId || last.senderId !== sellerId ||
      Date.now() - last.createdAt.getTime() > 90_000) return null;
  const turns: Turn[] = [];
  for (const m of messages) {
    if (m.kind !== 'TEXT' || m.editedAt || m.deletedAt || m.hiddenFor.length || m.hiddenContacts.length ||
        m.risk || m.replyToId || (m.senderId !== sellerId && m.senderId !== order.buyerId)) return null;
    turns.push({ role: m.senderId === sellerId ? 'seller' : 'buyer', text: m.body });
  }
  if (!turns.some(t => t.role === 'buyer')) return null;
  const competing = await db.buyRequest.findFirst({
    where: { id: { not: id }, status: 'PENDING_SELLER', items: { some: { listingId: item.listingId } } }, select: { id: true },
  });
  if (competing || await db.offer.findFirst({ where: { listingId: item.listingId, status: 'PENDING' }, select: { id: true } })) return null;
  return { turns, fingerprint: hashKey(JSON.stringify({ order, messages })) };
}

@Controller('requests/:id/chat-decision')
export class ChatDecisionController {
  constructor(private readonly db: PrismaService, private readonly ai: AiEnsemble, private readonly requests: RequestsService) {}

  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  async suggest(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(input)) ref: z.infer<typeof input>) {
    const manual = { decision: null };
    if (!this.ai.available) return manual;
    const current = await snapshot(this.db, user.id, id, ref);
    if (!current) return manual;
    const action = await classifyDecision(this.ai, id, current.turns);
    if (!action) return manual;
    const latest = await snapshot(this.db, user.id, id, ref);
    if (latest?.fingerprint !== current.fingerprint) return manual;
    const token = randomUUID();
    const saved = await this.db.buyRequest.updateMany({
      where: { id, sellerId: user.id, status: 'PENDING_SELLER', seller: { chatAutoDecision: true }, OR: [
        { chatDecision: { equals: Prisma.DbNull } }, { chatDecision: { path: ['messageId'], not: ref.messageId } },
      ] },
      data: { chatDecision: { ...ref, fingerprint: current.fingerprint, token, action, due: Date.now() + delay } },
    });
    return saved.count ? { decision: { action, token, delay } } : manual;
  }

  @Post('cancel')
  @HttpCode(200)
  async cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(ticket)) body: z.infer<typeof ticket>) {
    const row = await this.db.buyRequest.findFirst({ where: { id, sellerId: user.id }, select: { chatDecision: true } });
    const saved = proposal.safeParse(row?.chatDecision);
    if (saved.success && saved.data.token === body.token) {
      await this.db.buyRequest.updateMany({
        where: { id, sellerId: user.id, status: 'PENDING_SELLER', chatDecision: { path: ['token'], equals: body.token } },
        data: { chatDecision: { cancelled: true, messageId: saved.data.messageId } },
      });
    }
    return { ok: true };
  }

  @Post('apply')
  @HttpCode(200)
  async apply(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(ticket)) body: z.infer<typeof ticket>) {
    const row = await this.db.buyRequest.findFirst({ where: { id, sellerId: user.id }, select: { chatDecision: true } });
    const result = proposal.safeParse(row?.chatDecision);
    if (!result.success || result.data.token !== body.token) throw stale();
    const saved = result.data;
    const guard = async (tx: Prisma.TransactionClient) => {
      // Recheck against an immutable context inside the existing reserve/decline transaction.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Thread" WHERE id = ${saved.threadId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Message" WHERE "threadId" = ${saved.threadId} ORDER BY "createdAt" DESC LIMIT 31 FOR UPDATE`;
      const live = await snapshot(tx, user.id, id, saved);
      if (live?.fingerprint !== saved.fingerprint || Date.now() < saved.due || Date.now() > saved.due + 20_000) throw stale();
      const consumed = await tx.buyRequest.updateMany({
        where: { id, sellerId: user.id, status: 'PENDING_SELLER', chatDecision: { path: ['token'], equals: body.token } },
        data: { chatDecision: Prisma.DbNull },
      });
      if (!consumed.count) throw stale();
    };
    return saved.action === 'ACCEPT' ? this.requests.accept(user.id, id, guard) : this.requests.decline(user.id, id, null, guard);
  }
}
