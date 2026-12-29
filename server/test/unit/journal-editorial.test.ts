import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JournalService } from '../../src/journal/journal.js';

const admin = { id: 'owner', username: 'private', role: 'ADMIN' } as const;
function fixture() {
  const row = {
    id: 'article', authorId: admin.id, editorial: true, status: 'DRAFT', rubric: 'care',
    title: 'Как стирать пальто', description: 'Описание '.repeat(8), body: 'Текст '.repeat(400),
    publishedAt: null as Date | null, updatedAt: new Date(), cover: null,
  };
  const db = {
    journalArticle: {
      findUnique: async () => row,
      updateMany: async ({ where, data }: { where: { status: string; publishedAt?: { gt: Date } }; data: object }) => {
        if (where.status !== row.status || (where.publishedAt && !(row.publishedAt && row.publishedAt > where.publishedAt.gt))) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
      findMany: async ({ where }: { where: { status: string; publishedAt: { lte: Date } } }) =>
        row.status === where.status && row.publishedAt && row.publishedAt <= where.publishedAt.lte ? [row] : [],
    },
    moderationAction: { create: async () => ({}) },
  };
  return { row, service: new JournalService(db as never, {} as never, {} as never, {} as never) };
}

test('editorial release waits for the publication time and keeps the login private', async () => {
  const { service, row } = fixture();
  await service.release(admin, row.id, new Date(Date.now() + 60000).toISOString());
  assert.deepEqual((await service.published()).items, []);
  row.publishedAt = new Date(Date.now() - 1);
  const items = (await service.published()).items;
  assert.equal(items.length, 1);
  assert.equal(items[0].editorial, true);
  assert.ok(!JSON.stringify(items).includes(admin.username));
  await assert.rejects(service.backToDraft(admin, row.id));
});

test('a scheduled article can be returned to drafts, only by its owner', async () => {
  const { service, row } = fixture();
  await assert.rejects(service.one(admin.id, row.id));
  await assert.rejects(service.release(admin, row.id, new Date(0).toISOString()));
  await service.release(admin, row.id, new Date(Date.now() + 60000).toISOString());
  await assert.rejects(service.backToDraft({ ...admin, id: 'other' }, row.id));
  await service.backToDraft(admin, row.id);
  assert.equal(row.status, 'DRAFT');
  assert.equal(row.publishedAt, null);
  row.editorial = false;
  await assert.rejects(service.release(admin, row.id));
});

test('the article minimum is 1500 characters', async () => {
  const { service, row } = fixture();
  const date = new Date(Date.now() + 60000).toISOString();
  row.body = 'я'.repeat(1499);
  await assert.rejects(service.release(admin, row.id, date));
  row.body += 'я';
  await service.release(admin, row.id, date);
  assert.equal(row.publishedAt?.toISOString(), date);
});

test('only an admin revision can change submitted text, without republishing', async () => {
  const { service, row } = fixture();
  const edit = { rubric: row.rubric, title: 'Как хранить пальто', body: row.body, description: row.description, updatedAt: row.updatedAt.toISOString() };
  await assert.rejects(service.revise(admin, row.id, edit));
  row.editorial = false;
  row.status = 'PENDING';
  await assert.rejects(service.update(row.authorId, row.id, edit));
  await assert.rejects(service.revise(admin, row.id, { ...edit, body: 'short' }));
  await service.revise(admin, row.id, edit);
  assert.equal(row.status, 'PENDING');
  assert.equal(row.title, edit.title);
  row.status = 'PUBLISHED';
  const scheduled = new Date(Date.now() + 60000);
  row.publishedAt = scheduled;
  await assert.rejects(service.update(row.authorId, row.id, edit));
  await service.revise(admin, row.id, { ...edit, title: 'Как почистить пальто' });
  assert.equal(row.status, 'PUBLISHED');
  assert.equal(row.publishedAt, scheduled);
});
