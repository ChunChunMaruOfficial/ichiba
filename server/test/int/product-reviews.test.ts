import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { resetAndMigrate, useTestDatabaseForApp, withClient } from './helpers/testdb.js';
import { ReviewsService } from '../../src/reviews/reviews.js';
import { LocalReviewStorage } from '../../src/reviews/storage.js';
import { closeDispute, openDispute, writeMessage } from '../../src/reviews/workflow.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { ProductReviewsController } from '../../src/reviews/product-reviews.js';
import { ReviewJobs } from '../../src/reviews/jobs.js';

test('приглашения по позициям, отрицательный отзыв, переписка и закрытие спора', async (t) => {
  useTestDatabaseForApp();
  await resetAndMigrate();
  const db = new PrismaService();
  const photoDir = await mkdtemp(join(tmpdir(), 'ichiba-review-test-'));
  process.env.REVIEW_PHOTO_DIR = photoDir;
  const storage = new LocalReviewStorage();
  const svc = new ReviewsService(db, { notify: async () => {} } as never, {} as never, storage);
  const catalog = new ProductReviewsController(db, svc, storage);
  try {
    const buyer = await db.user.create({ data: { username: 'review-buyer' } });
    const seller = await db.user.create({ data: { username: 'review-seller' } });
    const admin = await db.user.create({ data: { username: 'review-admin', role: 'ADMIN' } });
    const items = await Promise.all(
      ['M', 'XL'].map((size) =>
        db.listing.create({
          data: { sellerId: seller.id, title: size, sizeValue: size, color: 'синий', deliveryOptions: [], status: 'PUBLISHED' },
        }),
      ),
    );
    const req = await db.buyRequest.create({
      data: {
        buyerId: buyer.id,
        sellerId: seller.id,
        priceTotal: 20,
        deliveryMethod: 'IN_PERSON',
        items: { create: items.map((i) => ({ listingId: i.id, price: 10 })) },
      },
      include: { items: true },
    });
    const dto = { fit: 'small' as const, rating: 1, text: 'Шов разошёлся', tags: [], orderItemId: req.items[0].id };
    await assert.rejects(svc.create(buyer.id, req.id, dto), /подтвердите/);
    await db.buyRequest.update({ where: { id: req.id }, data: { status: 'COMPLETED', completedAt: new Date() } });
    await assert.rejects(svc.create(seller.id, req.id, dto), /покупатель/);
    await assert.rejects(
      svc.create(buyer.id, req.id, dto, [{ buffer: Buffer.from('not an image') } as Express.Multer.File]),
      /изображение/,
    );
    const picture = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'white' } })
      .png()
      .toBuffer();
    const r = await svc.create(buyer.id, req.id, { ...dto, height: 170 }, [{ buffer: picture } as Express.Multer.File]);
    assert.equal((await sharp(await storage.read(r.photos[0])).metadata()).format, 'webp');
    const page = await catalog.product(req.items[0].listingId, { page: 1, sort: 'photo', photos: 'true', heightMin: 169 });
    assert.equal(page.items[0].id, r.id);
    assert.equal(page.avg, 1);
    assert.equal((await catalog.product(req.items[0].listingId, { page: 1, sort: 'new', heightMin: 180 })).total, 0);
    assert.ok(r.variantId);
    assert.equal(r.rating, 1);
    await assert.rejects(svc.create(buyer.id, req.id, dto));
    assert.equal((await db.buyRequest.findUniqueOrThrow({ where: { id: req.id } })).buyerId, buyer.id);
    await svc.create(buyer.id, req.id, { ...dto, orderItemId: req.items[1].id });
    await svc.reply(seller.id, r.id, 'Проверим шов');
    await db.$transaction((tx) => writeMessage(tx, r.id, buyer.id, 'Пришлю подробности'));
    await assert.rejects(db.$transaction((tx) => openDispute(tx, r.id, seller.id)));
    await db.$transaction((tx) => openDispute(tx, r.id, buyer.id));
    await db.$transaction((tx) => writeMessage(tx, r.id, seller.id, 'идиот'));
    assert.equal((await catalog.thread({ id: buyer.id, role: 'USER', username: buyer.username }, r.id)).messages.length, 1);
    await assert.rejects(catalog.thread({ id: admin.id, role: 'ADMIN', username: admin.username }, r.id));
    await withClient(async (c) => {
      await assert.rejects(c.query(`UPDATE "ReviewThread" SET status='closed' WHERE "reviewId"=$1`, [r.id]), { code: '23514' });
    });
    await db.$transaction((tx) =>
      closeDispute(tx, r.id, admin.id, { resolutionType: 'resolved_by_parties', resolutionText: 'Продавец заменил вещь' }),
    );
    await assert.rejects(db.$transaction((tx) => writeMessage(tx, r.id, buyer.id, 'Ещё сообщение')));
    assert.ok(await db.reviewAudit.count({ where: { reviewId: r.id, action: 'dispute_close' } }));
    const jobs = new ReviewJobs(db);
    await jobs.metrics();
    assert.equal((await db.sellerMetrics.findUniqueOrThrow({ where: { sellerId: seller.id } })).responseRate, 0.5);
    await db.user.update({ where: { id: seller.id }, data: { tgChatId: '1001', tgSessionVersion: seller.sessionVersion } });
    const monday = new Date('2026-12-07T06:00:00Z');
    await jobs.digest(monday);
    await jobs.digest(monday);
    const digest = await db.reviewDelivery.findFirstOrThrow({ where: { recipientId: seller.id, event: { startsWith: 'digest:' } } });
    assert.equal(await db.reviewDelivery.count({ where: { event: digest.event, recipientId: seller.id } }), 1);
    assert.match(digest.text, /без ответа/);
    const oldToken = process.env.TELEGRAM_BOT_TOKEN;
    process.env.TELEGRAM_BOT_TOKEN = 'test-token';
    let attempts = 0;
    const send = t.mock.method(globalThis, 'fetch', async () => {
      attempts++;
      return Response.json(attempts === 1 ? { ok: false, error_code: 429, parameters: { retry_after: 60 } } : { ok: true, result: {} });
    });
    try {
      await jobs.deliver();
      const pending = await db.reviewDelivery.findUniqueOrThrow({ where: { id: digest.id } });
      assert.equal(pending.sentAt, null);
      assert.ok(pending.dueAt.getTime() > Date.now() + 50_000);
      await db.reviewDelivery.update({ where: { id: digest.id }, data: { dueAt: new Date(0) } });
      await jobs.deliver();
      assert.equal(attempts, 2);
      assert.ok((await db.reviewDelivery.findUniqueOrThrow({ where: { id: digest.id } })).sentAt);
    } finally {
      send.mock.restore();
      if (oldToken) process.env.TELEGRAM_BOT_TOKEN = oldToken;
      else delete process.env.TELEGRAM_BOT_TOKEN;
    }
  } finally {
    await db.$disconnect();
    delete process.env.REVIEW_PHOTO_DIR;
    await rm(photoDir, { recursive: true, force: true });
  }
});
