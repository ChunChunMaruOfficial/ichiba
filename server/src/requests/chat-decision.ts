import { Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { inferStage, stages, terms } from '../ai/chat-decision.js';
import { AiEnsemble, hashKey } from '../ai/ensemble/ensemble.js';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const update = z.object({ stage: z.enum(stages).nullable() }).strict();
const stored = update.extend({ source: z.enum(['manual', 'ai']), key: z.string().optional(), at: z.number() });
const empty = { stage: null, source: null };

// An annotation only. No RequestsService dependency and no path to stock or order transitions.
@Controller('requests/:id/chat-stage')
export class ChatDecisionController {
  constructor(private readonly db: PrismaService, private readonly ai: AiEnsemble) {}

  private async order(id: string, sellerId: string) {
    const r = await this.db.buyRequest.findFirst({
      where: { id, sellerId }, select: { buyerId: true, createdAt: true, chatDecision: true,
        seller: { select: { chatAutoDecision: true } }, threads: { select: { id: true } } },
    });
    if (!r) throw new NotFoundException();
    return r;
  }

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async read(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const order = await this.order(id, user.id);
    const saved = stored.safeParse(order.chatDecision).data;
    if (saved?.source === 'manual') return { stage: saved.stage, source: saved.source };
    if (!order.seller.chatAutoDecision || order.threads.length !== 1) return empty;
    const messages = await this.db.message.findMany({
      where: { threadId: order.threads[0].id, createdAt: { gte: order.createdAt }, deletedAt: null,
        hiddenFor: { isEmpty: true }, assistantReply: false, orderEvent: false, kind: 'TEXT', risk: { equals: Prisma.DbNull },
        senderId: { in: [user.id, order.buyerId] } },
      select: { senderId: true, body: true, id: true, editedAt: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 30,
    });
    const key = hashKey(messages.map(m => [m.id, m.editedAt]));
    if (saved?.key === key && (saved.stage || Date.now() - saved.at < 60_000)) return { stage: saved.stage, source: 'ai' };
    const lines = messages.reverse().map(m => ({
      role: m.senderId === user.id ? 'seller' as const : 'buyer' as const, words: terms(m.body),
    })).filter(l => l.words.length);
    if (!messages.some(m => m.senderId === user.id) || !messages.some(m => m.senderId === order.buyerId)) return empty;
    const stage = await inferStage(this.ai, lines).catch(() => null);
    // Don't overwrite the seller's correction if a slow model finishes later.
    const written = await this.db.buyRequest.updateMany({
      where: { id, sellerId: user.id, chatDecision: { equals: order.chatDecision ?? Prisma.DbNull } },
      data: { chatDecision: { source: 'ai', key, stage, at: Date.now() } },
    });
    if (!written.count) {
      const newer = stored.safeParse((await this.order(id, user.id)).chatDecision).data;
      return newer ? { stage: newer.stage, source: newer.source } : empty;
    }
    return { stage, source: 'ai' };
  }

  @Put()
  async set(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(update)) input: z.infer<typeof update>) {
    await this.order(id, user.id);
    await this.db.buyRequest.update({ where: { id, sellerId: user.id },
      data: { chatDecision: input.stage ? { stage: input.stage, source: 'manual', at: Date.now() } : Prisma.DbNull } });
    return input.stage ? { stage: input.stage, source: 'manual' } : empty;
  }
}
