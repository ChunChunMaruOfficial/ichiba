import { command } from '../../src/activity/commands.js';
import { AdminLogNotifier } from '../../src/telegram/admin/log-notifier.js';
import type { AdminBotService } from '../../src/telegram/admin/admin-bot.js';
import type { RedisService } from '../../src/redis/redis.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { resetAndMigrate, useTestDatabaseForApp, withClient } from './helpers/testdb.js';
import { activityContext } from '../../src/activity/context.js';
import { ActivityLogService } from '../../src/activity/activity-log.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

test('commit, rollback, batch diff, snapshot, Prisma context and migration reversal', async () => {
  await resetAndMigrate();
  useTestDatabaseForApp();
  const db = new PrismaService();
  try {
    const seller = await db.user.create({ data: { username: 'audit_seller' } });
    await activityContext.run({ source: 'web', actor: seller.id, metadata: { requestId: 'test' } }, async () => {
      for (const title of ['shirt', 'dress']) await db.listing.create({ data: { sellerId: seller.id, title, price: 150 } });
      await db.listing.updateMany({ where: { sellerId: seller.id }, data: { price: 120 } });
      await db.listing.updateMany({ where: { sellerId: seller.id }, data: { price: 120 } });
      await assert.rejects(
        db.$transaction(async (tx) => {
          await tx.listing.updateMany({ where: { sellerId: seller.id }, data: { price: 999 } });
          throw new Error('rollback');
        }),
      );
    });
    await new ActivityLogService(db).flush();
    const rows = await db.sellerActivity.findMany({ where: { userId: seller.id } });
    assert.equal(rows.length, 4);
    assert.ok(
      rows.every(
        (r) => r.sellerDisplayName === 'audit_seller' && r.source === 'web' && (r.metadata as { requestId: string }).requestId === 'test',
      ),
    );
    const prices = rows.filter((r) => r.kind === 'PRICE_CHANGED');
    assert.equal(prices.length, 2);
    assert.deepEqual(prices[0].changes, { price: { old: 150, new: 120 } });
    const chat = '141414';
    const previousChat = process.env.ADMIN_TELEGRAM_CHAT_ID;
    process.env.ADMIN_TELEGRAM_CHAT_ID = chat;
    try {
      const admin = await db.user.create({
        data: {
          username: 'audit_admin',
          role: 'ADMIN',
          tgChatId: chat,
          tgUsername: 'ChunChunMaruOn',
          tgSessionVersion: 0,
          sessionVersion: 0,
        },
      });
      assert.match(await command(db, chat, '/activity @audit_seller'), /120 BYN/);
      assert.match(await command(db, chat, '/today'), /добавлено: 2, изменено: 2/);
      assert.match(await command(db, chat, '/inactive 7'), /Все продавцы были активны/);
      await command(db, chat, '/mute @audit_seller');
      assert.deepEqual((await db.activitySettings.findUniqueOrThrow({ where: { id: chat } })).muted, [seller.id]);
      await command(db, chat, '/unmute @audit_seller');
      await command(db, chat, '/filter PRICE_CHANGED');
      const calls: { chat_id: string; text: string }[] = [];
      const bot = { enabled: true, call: async (_: string, p: { chat_id: string; text: string }) => calls.push(p) };
      const delivery = new AdminLogNotifier(db, { client: null } as RedisService, bot as unknown as AdminBotService);
      await db.sellerActivity.updateMany({ where: { kind: 'PRICE_CHANGED' }, data: { at: new Date(Date.now() - 60000), pending: true } });
      await delivery.tick();
      assert.equal(calls.length, 1);
      assert.equal(calls[0].chat_id, chat);
      assert.match(calls[0].text, /2 товаров/);
      await delivery.tick();
      assert.equal(calls.length, 1);
      await command(db, chat, '/digest on', admin.id);
      assert.ok((await db.activitySettings.findUniqueOrThrow({ where: { id: chat } })).digest);
      assert.equal(await db.sellerActivity.count(), 4);
    } finally {
      if (previousChat === undefined) delete process.env.ADMIN_TELEGRAM_CHAT_ID;
      else process.env.ADMIN_TELEGRAM_CHAT_ID = previousChat;
    }
    await db.$disconnect();
    await withClient(async (c) => {
      await c.query(readFileSync(new URL('../../prisma/migrations/20261202090000_seller_activity_log/down.sql', import.meta.url), 'utf8'));
      assert.equal((await c.query('SELECT * FROM "SellerActivity"')).rowCount, 4);
    });
  } finally {
    await db.$disconnect();
  }
});
