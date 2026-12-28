import { Body, Controller, ForbiddenException, Get, Injectable, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AiEnsemble } from '../ai/ensemble/ensemble.js';
import { activeShop, classifyQuestion, composeReply, needsSeller, settings, type Settings } from '../ai/shop-assistant.js';
import { ChatGuard } from '../ai/chat-guard.js';
import { AuthUser, CurrentUser } from '../auth/auth.guard.js';
import { ZodPipe } from '../common/zod.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { dispatch } from '../shipping/providers.js';
import { Prisma } from '../generated/prisma/client.js';

const include = {
  seller: { select: { brandVerifiedAt: true, blockedAt: true, deletedAt: true, shopAssistant: true, freeShippingFrom: true, shippingProfile: { select: { dispatch: true, payer: true } } } },
  buyer: { select: { blockedAt: true, deletedAt: true } },
  listing: true, request: { select: { status: true } },
  messages: { where: { orderEvent: false }, take: 12, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, senderId: true, body: true, assistantReply: true, kind: true, risk: true,
      hiddenContacts: true, hiddenFor: true, editedAt: true, deletedAt: true, replyToId: true, createdAt: true } },
} satisfies Prisma.ThreadInclude;
type Conversation = Prisma.ThreadGetPayload<{ include: typeof include }>;

function eligible(t: Conversation, mid: string) {
  const m = t.messages[0];
  if (t.assistantPaused || !t.seller.brandVerifiedAt || t.seller.blockedAt || t.seller.deletedAt || t.buyer.deletedAt ||
      t.buyer.blockedAt || t.listing.sellerId !== t.sellerId || m?.id !== mid || m.senderId !== t.buyerId ||
      (t.sellerReadAt && t.sellerReadAt >= m.createdAt) || m.deletedAt || m.editedAt || m.hiddenFor.length || Date.now() - m.createdAt.getTime() > 30000) return null;
  return activeShop(t.seller.shopAssistant);
}

@Injectable()
export class ShopAssistant {
  constructor(private readonly db: PrismaService, private readonly ai: AiEnsemble, private readonly guard: ChatGuard) {}

  async answer(id: string, mid: string) {
    // Coalesce bursts. The triggering message must still be the newest at commit.
    await new Promise(resolve => setTimeout(resolve, 950));
    const t = await this.db.thread.findUnique({ where: { id }, include });
    if (!t) return;
    const cfg = eligible(t, mid);
    if (!cfg) return;
    const recent = t.messages.filter(m => m.createdAt.getTime() > Date.now() - 86400000);
    if (recent.some(m => m.senderId === t.sellerId && !m.assistantReply && Date.now() - m.createdAt.getTime() < 1800000)) return;
    const count = await this.db.message.count({ where: { threadId: id, assistantReply: true, createdAt: { gte: new Date(Date.now() - 86400000) } } });
    const batch = [];
    for (const m of recent) {
      if (m.senderId !== t.buyerId || Date.now() - m.createdAt.getTime() > 15000) break;
      batch.push(m);
    }
    const body = batch.reverse().map(m => m.body).join(' ');
    const sensitive = batch.some(m => m.risk || m.hiddenContacts.length || m.deletedAt || m.hiddenFor.length ||
      m.editedAt || m.kind !== 'TEXT' || m.replyToId) || body.length > 400 || needsSeller(body);
    if (!sensitive && (/^(?:привет|добрый день|здравствуйте|спасибо|спс|понятно|ок|хорошо)[.! ]*$/i.test(body.trim()) || count >= cfg.limit)) return;
    const manual = sensitive || (!!t.request && !['CANCELLED','DECLINED','COMPLETED'].includes(t.request.status));
    const topics = manual ? [] : await classifyQuestion(this.ai, body).catch(() => []);
    const reply = composeReply(cfg, t.listing, topics, count === 0, {
      payer: t.seller.shippingProfile?.payer,
      dispatch: dispatch.safeParse(t.seller.shippingProfile?.dispatch).data,
      freeFrom: t.seller.freeShippingFrom,
    });
    const repeated = reply && recent.some(m => m.assistantReply && m.body === reply);
    const pause = !reply || !!repeated;
    const text = pause ? (!manual && !repeated ? cfg.handoff : '') : reply;
    const check = text ? this.guard.prepare(text) : null;
    const safe = check && !check.immediate && !check.masked && check.signals.score === 0;
    return this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Thread" WHERE id = ${id} FOR UPDATE`;
      const current = await tx.thread.findUnique({ where: { id }, include });
      if (!current || !eligible(current, mid) || JSON.stringify([current.messages, current.listing, current.seller, current.request, current.requestId]) !==
          JSON.stringify([t.messages, t.listing, t.seller, t.request, t.requestId])) return;
      if (pause || !safe) await tx.thread.update({ where: { id }, data: { assistantPaused: true } });
      if (!safe) return;
      if (await tx.chatBlock.findFirst({ where: { OR: [
        { userId: t.buyerId, otherId: t.sellerId }, { userId: t.sellerId, otherId: t.buyerId },
      ] } })) return;
      const now = new Date();
      const m = await tx.message.create({ data: { senderId: t.sellerId, threadId: id, body: check.body,
        assistantReply: true, createdAt: now } });
      // Don't advance sellerReadAt. A robot cannot mark a buyer's message read for a human.
      await tx.thread.update({ where: { id }, data: { lastMessageAt: now } });
      return m.id;
    });
  }
}

@Controller('shop-assistant')
export class ShopAssistantController {
  constructor(private readonly db: PrismaService) {}

  private async brand(id: string) {
    const seller = await this.db.user.findUnique({ where: { id }, select: { brandVerifiedAt: true, shopAssistant: true } });
    if (!seller?.brandVerifiedAt) throw new ForbiddenException({ message: 'Доступно подтверждённым магазинам' });
    return seller;
  }

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    const brand = await this.brand(user.id);
    const paused = await this.db.thread.findMany({ where: { sellerId: user.id, assistantPaused: true },
      orderBy: { lastMessageAt: 'desc' }, take: 50,
      select: { id: true, buyer: { select: { username: true } }, listing: { select: { title: true } } } });
    const saved = settings.safeParse(brand.shopAssistant);
    return { configured: saved.success, settings: saved.data ?? settings.parse({}), paused };
  }

  @Put()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  async save(@CurrentUser() user: AuthUser, @Body(new ZodPipe(settings)) dto: Settings) {
    const result = await this.db.user.updateMany({ where: { id: user.id, brandVerifiedAt: { not: null } }, data: { shopAssistant: dto } });
    if (!result.count) throw new ForbiddenException();
    return this.get(user);
  }

  @Post(':id/resume')
  async resume(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.brand(user.id);
    await this.db.thread.updateMany({ where: { id, sellerId: user.id }, data: { assistantPaused: false } });
    return this.get(user);
  }
}
