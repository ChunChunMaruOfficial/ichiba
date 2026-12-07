import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';
import { profanityFilter } from './profanityFilter.js';

export type Tx = Prisma.TransactionClient;
export const messageBody = z.object({ text: z.string().trim().min(1).max(2000) });
export const resolution = z.object({
  resolutionType: z.enum(['resolved_by_parties', 'resolved_by_admin', 'closed_no_response']),
  resolutionText: z.string().trim().min(1).max(2000),
});
export function verdict(text: string) {
  const result = profanityFilter(text);
  if (result === 'blocked') throw new BadRequestException('Уберите нецензурные слова');
  return result;
}
export async function enqueue(tx: Tx, event: string, text: string, recipients: 'admins' | string[]) {
  const users = await tx.user.findMany({
    where: {
      ...(recipients === 'admins' ? { role: 'ADMIN' as const } : { id: { in: recipients } }),
      tgChatId: { not: null },
      deletedAt: null,
      blockedAt: null,
    },
    select: { id: true },
  });
  await tx.reviewDelivery.createMany({
    data: users.map((u) => ({ recipientId: u.id, event: recipients === 'admins' ? 'admin:' + event : event, text })),
    skipDuplicates: true,
  });
}
export async function audit(tx: Tx, actorId: string, reviewId: string, action: string, reason?: string) {
  await tx.reviewAudit.create({ data: { actorId, reviewId, action, reason } });
}
export async function alertFlag(tx: Tx, id: string) {
  await enqueue(tx, 'moderation:' + randomUUID(), 'Материал требует проверки. Отзыв ' + id, 'admins');
}
export async function lockedReview(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "Review" WHERE id=${id} FOR UPDATE`;
  const review = await tx.review.findUnique({ where: { id } });
  if (!review) throw new NotFoundException('Отзыв не найден');
  return review;
}
export async function writeMessage(tx: Tx, id: string, actor: string, text: string, admin = false) {
  const r = await lockedReview(tx, id);
  const thread = await tx.reviewThread.findUnique({ where: { reviewId: id } });
  if (admin ? thread?.kind !== 'dispute' : actor !== r.authorId && actor !== r.sellerId) throw new ForbiddenException();
  if (!thread && (actor !== r.authorId || !r.reply || r.replyModeration !== 'clean'))
    throw new ConflictException('Переписку начинает покупатель после ответа продавца');
  if (thread?.status === 'closed') throw new ConflictException('Спор закрыт');
  const moderation = verdict(text);
  if (!thread) await tx.reviewThread.create({ data: { reviewId: id } });
  if (thread?.kind === 'dispute' && thread.status === 'open' && actor !== r.authorId)
    await tx.reviewThread.update({ where: { reviewId: id }, data: { status: 'in_progress' } });
  const msg = await tx.reviewMessage.create({ data: { reviewId: id, authorId: actor, text, moderation } });
  if (moderation === 'flagged') await alertFlag(tx, id);
  else if (actor !== r.sellerId) await enqueue(tx, 'message:' + msg.id, 'Новое сообщение в переписке по отзыву ' + id, [r.sellerId]);
  await audit(tx, actor, id, 'message');
  return msg;
}
export async function openDispute(tx: Tx, id: string, actor: string) {
  const r = await lockedReview(tx, id);
  if (r.authorId !== actor) throw new ForbiddenException();
  const thread = await tx.reviewThread.findUnique({ where: { reviewId: id } });
  if (thread?.kind === 'dispute') throw new ConflictException('Спор уже зарегистрирован');
  await tx.reviewThread.upsert({ where: { reviewId: id }, create: { reviewId: id, kind: 'dispute' }, update: { kind: 'dispute' } });
  await audit(tx, actor, id, 'dispute_open');
  const event = 'dispute:' + id,
    text = 'Открыт спор по отзыву ' + id;
  await enqueue(tx, event, text, [r.sellerId]);
  await enqueue(tx, event, text, 'admins');
  return { ok: true };
}
export async function closeDispute(tx: Tx, id: string, actor: string, input: z.infer<typeof resolution>) {
  const body = resolution.parse(input);
  verdict(body.resolutionText);
  await lockedReview(tx, id);
  const closed = await tx.reviewThread.updateMany({
    where: { reviewId: id, kind: 'dispute', status: { not: 'closed' } },
    data: { ...body, status: 'closed', closedAt: new Date(), closedBy: actor },
  });
  if (!closed.count) throw new ConflictException('Открытый спор не найден');
  await audit(tx, actor, id, 'dispute_close', body.resolutionText);
  return { ok: true };
}
