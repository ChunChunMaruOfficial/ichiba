import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JwtService } from '@nestjs/jwt';
import { allowlisted, lockedOutFor, logPrefsOf, unlocked } from '../../src/telegram/admin/access.js';
import { groupOf, logLine } from '../../src/telegram/admin/activity-labels.js';
import { AdminApi } from '../../src/telegram/admin/api.js';
import { ROUTES } from '../../src/telegram/admin/routes.js';
import { AdminStore } from '../../src/telegram/admin/store.js';
import { fit, maskEmail, maskPhone, pager } from '../../src/telegram/admin/ui.js';
import type { RedisService } from '../../src/redis/redis.js';

const H = 3600_000;

test('a bot session holds only until it expires or the account’s sessions are reset', () => {
  const now = Date.now();
  const s = { session: { until: new Date(now + H).toISOString(), sv: 3, chat: '42' } };
  assert.equal(unlocked(s, 3, '42', now), true);
  assert.equal(unlocked(s, 4, '42', now), false, 'a password reset / block bumps sessionVersion and closes the bot');
  assert.equal(unlocked(s, 3, '42', now + 2 * H), false);
  assert.equal(unlocked(s, 3, '43', now), false, 'a re-link to another Telegram does not carry the unlock');
  assert.equal(unlocked({ session: { until: new Date(now + H).toISOString(), sv: 3 } }, 3, '42', now), false, 'an unlock from before the chat binding is void');
  assert.equal(unlocked({}, 0, '42', now), false);
  assert.equal(unlocked({ session: null }, 0, '42', now), false);
});

test('wrong PINs lock the bot for a while', () => {
  const now = Date.now();
  assert.equal(lockedOutFor({ failed: { n: 4, until: null } }, now), 0);
  assert.ok(lockedOutFor({ failed: { n: 0, until: new Date(now + 60_000).toISOString() } }, now) > 0);
  assert.equal(lockedOutFor({ failed: { n: 0, until: new Date(now - 1).toISOString() } }, now), 0);
});

test('the Telegram allowlist is the first gate: empty list = nobody', () => {
  process.env.TELEGRAM_ADMIN_IDS = '111, 222';
  assert.equal(allowlisted(222), true);
  assert.equal(allowlisted(5), false);
  process.env.TELEGRAM_ADMIN_IDS = '';
  assert.equal(allowlisted(222), false, 'an empty list closes the panel for everyone');
});

test('journal notifications: audience off for new admins, the rest on until changed', () => {
  assert.deepEqual(logPrefsOf({}), { mode: 'instant', off: ['audience'], muted: [], digestAt: null }, 'audience starts muted (item 12)');
  assert.deepEqual(logPrefsOf({ log: { mode: 'instant', off: [] } }).off, [], 'an existing setup is not touched');
  assert.equal(logPrefsOf({ log: { mode: 'bogus' as 'off', off: [] } }).mode, 'instant');
  assert.equal(groupOf('listing_published'), 'listings');
  assert.equal(groupOf('deal_completed'), 'sales');
  assert.equal(groupOf('listing_sold'), 'sales');
  assert.equal(groupOf('price_changed'), 'prices');
  assert.equal(groupOf('offer_accepted'), 'offers');
  assert.equal(groupOf('profile_edited'), 'account');
});

test('a journal line escapes what sellers typed', () => {
  const line = logLine({ at: new Date(), action: 'listing_published', detail: '<script>', market: 'resale', seller: { username: 'a<b', brand: null }, listing: { id: 'x', title: 'Куртка <b>' } });
  assert.doesNotMatch(line, /<script>|<b>'|a<b/);
  assert.match(line, /&lt;script&gt;/);
  assert.match(line, /Выставил/);
});

test('contacts are masked in lists, full only in the card', () => {
  assert.equal(maskEmail('ab***@gmail.com'), 'ab***@gmail.com');
  assert.equal(maskEmail('anna.sokolova@gmail.com'), 'an***@gmail.com');
  assert.equal(maskEmail('a@x.by'), 'a***@x.by');
  assert.equal(maskEmail(''), '');
  assert.equal(maskPhone('+375291234567'), '+375 ** *** ** 67');
  assert.equal(maskPhone(''), '');
});

test('retired routes answer softly and do nothing', async () => {
  const { ROUTES } = await import('../../src/telegram/admin/routes.js');
  const db = ROUTES['db.save'];
  const del = ROUTES['user.deldo'];
  const pass = ROUTES['user.pass'];
  assert.ok(db && del && pass, 'the old routes still answer');
  for (const [name, handler] of [['db.save', db], ['user.deldo', del], ['user.pass', pass]] as const) {
    let ran = 0;
    const r = await handler({ admin: { id: 'a', username: 'x', role: 'ADMIN', sessionVersion: 1 }, api: (() => { ran++; return Promise.resolve({}); }) as never, p: {} });
    assert.equal(r.kind, 'toast', name);
    assert.match((r as { text: string }).text, /устарела/);
    assert.equal(ran, 0, `${name}: no API call is made`);
  }
});

test('the database row card is read-only and hides secret values', async () => {
  const { dbRowRoutes } = await import('../../src/telegram/admin/db-row.js');
  const paths: Array<{ method: string; path: string }> = [];
  const r = await dbRowRoutes['db.row']({
    admin: { id: 'a', username: 'x', role: 'ADMIN', sessionVersion: 1 },
    api: (async (method: string, path: string) => {
      paths.push({ method, path });
      return {
        columns: [
          { name: 'id', type: 'uuid', nullable: false, enumValues: null, pk: true, secret: false },
          { name: 'passwordHash', type: 'text', nullable: true, enumValues: null, pk: false, secret: true },
          { name: 'city', type: 'text', nullable: true, enumValues: null, pk: false, secret: false },
        ],
        rows: [{ id: 'u1', passwordHash: '$2a$10$secret', city: 'Минск' }],
      };
    }) as never,
    p: { table: 'User', key: { id: 'u1' } },
  });
  const text = (r as { text: string }).text;
  assert.match(text, /Минск/);
  assert.doesNotMatch(text, /secret/, 'the hash value is never shown');
  assert.match(text, /•••/);
  assert.deepEqual(paths, [{ method: 'GET', path: '/admin/db/User?filter=%7B%22id%22%3A%22u1%22%7D' }], 'read-only: a single GET');
  const kb = (r as { rows: Array<Array<{ text: string }>> }).rows.flat().map((b) => b.text);
  assert.ok(!kb.some((t) => /Изменить|Удалить/.test(t)), 'no edit or delete buttons');
});

test('the users list offers no role, password or delete actions', async () => {
  const { ROUTES } = await import('../../src/telegram/admin/routes.js');
  const r = await ROUTES['user.edit']({
    admin: { id: 'a', username: 'x', role: 'ADMIN', sessionVersion: 1 },
    api: (async () => ({})) as never,
    p: { id: 'u9' },
  });
  const kb = (r as { rows: Array<Array<{ text: string }>> }).rows.flat().map((b) => b.text);
  for (const t of kb) assert.doesNotMatch(t, /админом|Снять админа|Почта|Телефон/, t);
  assert.ok(kb.some((t) => t === 'Ник') && kb.some((t) => t === 'Город') && kb.some((t) => t === 'О себе'));
});

test('screens stay within Telegram’s limits', () => {
  const long = `<b>${'я'.repeat(5000)}</b> &amp;`;
  const out = fit(long);
  assert.ok(out.length <= 4096);
  assert.doesNotMatch(out, /<b>|<\/b>/, 'a cut never leaves a tag open');
  assert.deepEqual(pager('x', {}, 'i', 0, 1), []);
  assert.equal(pager('x', {}, 'i', 1, 3)[1].text, '2 / 3');
});

test('every button leads to a route that exists', () => {
  for (const r of ['home', 'overview', 'reports', 'disputes', 'complaints', 'listings', 'users', 'user', 'brands', 'articles', 'log', 'imports', 'db', 'db.table', 'db.row']) assert.ok(ROUTES[r], r);
});

test('button routes are per chat and refuse anything malformed', async () => {
  const store = new AdminStore({ client: null } as unknown as RedisService);
  const id = await store.saveScreen('1', [{ r: 'home' }, { r: 'users', p: { q: 'x' } }]);
  assert.deepEqual(await store.route('1', `ad:${id}:1`), { r: 'users', p: { q: 'x' } });
  assert.equal(await store.route('2', `ad:${id}:1`), null, 'another chat finds nothing');
  assert.equal(await store.route('1', `ad:${id}:9`), null);
  assert.equal(await store.route('1', `ad:../x:1`), null);
  assert.equal(await store.once('k', 60), true);
  assert.equal(await store.once('k', 60), false);
});

test('the bot’s API client reaches only the admin API', async () => {
  const api = new AdminApi(new JwtService({ secret: 'x' }));
  const admin = { id: 'a', username: 'a', role: 'ADMIN' as const, sessionVersion: 0 };
  await assert.rejects(api.call(admin, 'GET', '/auth/me'), /Недоступно/);
  await assert.rejects(api.call(admin, 'POST', '/listings'), /Недоступно/);
  await assert.rejects(api.call(admin, 'GET', '/admin/../auth/me'), /Недоступно/);
  await assert.rejects(api.call(admin, 'GET', '/admin/db/%2e%2e'), /Недоступно/);
  await assert.rejects(api.call(admin, 'GET', '//evil.example/admin/x'), /Недоступно/);
});

test('the bot’s tokens open a session only from loopback and only on the admin API', async () => {
  const { AuthGuard, TG_ADMIN_TYP } = await import('../../src/auth/auth.guard.js');
  const jwt = new JwtService({ secret: 'x' });
  const prisma = { user: { findUnique: async () => ({ deletedAt: null, blockedAt: null, sessionVersion: 0 }) } };
  const guard = new AuthGuard(jwt, { getAllAndOverride: () => true } as never, prisma as never);
  const token = await jwt.signAsync({ sub: 'u-tg', username: 'a', role: 'ADMIN', sv: 0, typ: TG_ADMIN_TYP });
  const run = async (remote: string, url: string) => {
    const req = { cookies: { ichiba_token: token }, headers: {}, socket: { remoteAddress: remote }, originalUrl: url } as Record<string, unknown>;
    await guard.canActivate({ switchToHttp: () => ({ getRequest: () => req }), getHandler: () => null, getClass: () => null } as never);
    return (req.user as { id: string } | undefined)?.id ?? null;
  };
  assert.equal(await run('127.0.0.1', '/admin/stats'), 'u-tg');
  assert.equal(await run('::ffff:127.0.0.1', '/ai/status'), 'u-tg');
  assert.equal(await run('10.0.0.5', '/admin/stats'), null, 'from the network: not a session');
  assert.equal(await run('127.0.0.1', '/auth/me'), null, 'outside the admin API: not a session');
  assert.equal(await run('127.0.0.1', '/admin/../auth/me'), null);
});

test('ADMIN_BOT_API_URL may only point at this machine', async () => {
  const api = new AdminApi(new JwtService({ secret: 'x' }));
  const admin = { id: 'a', username: 'a', role: 'ADMIN' as const, sessionVersion: 0 };
  for (const bad of ['https://evil.example', 'http://10.0.0.1:4000', 'http://u:p@127.0.0.1:1']) {
    process.env.ADMIN_BOT_API_URL = bad;
    await assert.rejects(api.call(admin, 'GET', '/admin/stats'), /должен указывать/);
  }
  delete process.env.ADMIN_BOT_API_URL;
});

test('the panel widget fits Telegram’s size limits and its script parses', async () => {
  const { deflateSync } = await import('node:zlib');
  const { ADMIN_WIDGET_HTML: html } = await import('../../src/telegram/admin/widget-html.js');
  assert.ok(Buffer.byteLength(html) <= 32768);
  assert.ok(deflateSync(Buffer.from(html), { level: 9 }).length <= 4096, 'zlib level 9 ≤ 4096 bytes');
  assert.ok(!html.includes('\u0000'));
  assert.doesNotThrow(() => new Function(html.split('<script>')[1].split('</script>')[0]));
  assert.doesNotMatch(html, /innerHTML|insertAdjacentHTML|eval\(/, 'data never becomes markup');
});

test('a screen becomes a widget model within chat_data + public_data', async () => {
  const { toModel, split } = await import('../../src/telegram/admin/widget-model.js');
  const { btn, tabs, pager } = await import('../../src/telegram/admin/ui.js');
  const text = [
    '📊 <b>Обзор</b>',
    '',
    '👥 Пользователи: <b>1 204</b> (+31 за неделю)',
    '🛡 Открытые жалобы: <b>3</b> ⚠️',
    '',
    '<b>Вещи по статусам</b>',
    '<code>▰▰▰▰▰▰▰▰</code> 812 · В продаже',
    '<code>▰▰▱▱▱▱▱▱</code> 120 · Продана',
    '',
    `«${'очень длинная строка <script>alert(1)</script> '.repeat(60)}»`,
    '<a href="https://ichiba.by/u/x">@x</a> пароль <tg-spoiler>secret</tg-spoiler>',
  ].join('\n');
  const rows = [...tabs([['OPEN', 'Открытые'], ['DONE', 'Решённые']] as const, 'OPEN', 'reports'), [btn('✅ Разблокировать', 'a'), btn('🚫 Заблокировать', 'b')], pager('reports', {}, 'i', 1, 3), [{ text: 'Сайт', url: 'https://ichiba.by/admin' }], [btn('🔄', 'reports'), btn('🏠 Меню', 'home')]];
  const { model, routes } = toModel({ text, rows }, 7, '⚠️ Не получилось');
  assert.equal(model.h, '📊 Обзор');
  assert.equal(model.ne, 1);
  assert.deepEqual(model.t, [['Открытые', 0, 1], ['Решённые', 1, 0]]);
  const tiles = model.b.find((b) => b[0] === 'k')![1] as unknown[][];
  assert.deepEqual(tiles[0].slice(0, 3), ['Пользователи', '1 204', '(+31 за неделю)']);
  assert.equal(tiles[1][3], 1, 'a warning tile');
  assert.deepEqual(model.b.find((b) => b[0] === 'r')![1], [['В продаже', 812], ['Продана', 120]]);
  assert.deepEqual(model.p!.map((x) => x[1] === null), [false, true, false]);
  assert.ok(model.a.some((row) => row.some(([, t]) => t === 'https://ichiba.by/admin')));
  assert.ok(!model.a.flat().some(([l]) => l === '🔄'), 'the footer has ↻');
  assert.equal(model.a[0][0][2], 'ok');
  assert.equal(model.a[0][1][2], 'd');
  assert.equal(model.u, 1, 'the long text was cut: «Целиком» is offered');
  assert.ok(routes.length >= 6);
  const json = JSON.stringify(model);
  assert.doesNotMatch(json, /<script>|<a /, 'only the widget’s own tags survive');
  const [c, p] = split(model);
  assert.ok(Buffer.byteLength(c) <= 1024 && Buffer.byteLength(p) <= 1024);
  assert.ok(c.startsWith('7|') && p.startsWith('7|'));
  assert.deepEqual(JSON.parse(c.slice(2) + p.slice(2)), model);
});

test('every panel screen fits the widget whatever its text', async () => {
  const { toModel, split } = await import('../../src/telegram/admin/widget-model.js');
  const { btn } = await import('../../src/telegram/admin/ui.js');
  const rows = Array.from({ length: 12 }, (_, i) => [btn(`Очень длинная кнопка номер ${i} с названием вещи и ником продавца`, 'x', { i })]);
  const { model } = toModel({ text: `Заголовок\n${'Ж'.repeat(4000)}\n${'<b>Ключ</b>: значение\n'.repeat(80)}`, rows }, 123456789);
  assert.doesNotThrow(() => split(model));
});

test('moderation deduplicates AI explanations and pages through flagged photos in listing order', async () => {
  const comment = 'Неприемлемые фото (фото 3, 5) (1 из 1)';
  const report = {
    source: 'ai', reason: 'Автомодерация', targetType: 'LISTING', createdAt: new Date().toISOString(),
    comment, details: { reasons: [comment, 'Вторая причина'], votes: [{ reason: comment }] },
    listing: { title: 'Худи', price: 210, seller: { username: 'seller' }, photoUrls: [1, 2, 3, 4, 5].map(n => 'https://example.com/' + n) },
  };
  const show = async (photo: number) => {
    const result = await ROUTES.reports({
      p: { photo }, admin: { id: '1', username: 'admin', role: 'ADMIN', sessionVersion: 1 },
      api: async <T>() => ({ items: [report] } as T),
    });
    assert.ok(result.kind !== 'ask' && result.kind !== 'toast');
    return result;
  };
  const first = await show(0);
  assert.equal(first.text.split(comment).length, 2);
  assert.equal(first.text.split('Автомодерация').length, 2);
  assert.match(first.text, /Вторая причина/);
  assert.equal(first.photo?.url, 'https://example.com/3');
  assert.equal((await show(1)).photo?.url, 'https://example.com/5');
  report.comment = 'Чужое фото';
  report.details = { reasons: [], votes: [] };
  assert.equal((await show(0)).photo?.url, 'https://example.com/1');
  report.comment = 'Неверная цена';
  assert.equal((await show(0)).photo, undefined);
});

test('moderation keeps earlier decisions separate from the current reason', async () => {
  const current = {
    id: 'current', source: 'ai', status: 'OPEN', targetType: 'LISTING', createdAt: new Date().toISOString(),
    reason: 'Автомодерация', comment: '', reportsOnTarget: 2, details: { fields: { title: 'Проверить название' } },
  };
  const earlier = { ...current, source: 'user', reason: 'Подделка', comment: '<тест>', status: 'REJECTED', resolution: 'dismiss' };
  const show = async () => {
    const result = await ROUTES.reports({
      p: {}, admin: { id: '1', username: 'admin', role: 'ADMIN', sessionVersion: 1 },
      api: async <T>(_method: string, path: string) => (path === '/admin/reports/current/history' ? [earlier] : { items: [current] }) as T,
    });
    assert.ok(result.kind !== 'ask' && result.kind !== 'toast');
    return result.text;
  };
  const text = await show();
  assert.match(text, /Название — Проверить название/);
  assert.match(text, /Другие обращения \(1\)/);
  assert.match(text, /Отклонена/);
  assert.match(text, /Подделка · &lt;тест&gt;/);
  assert.doesNotMatch(text, /dismiss/);
  current.details.fields.title = '';
  assert.match(await show(), /Причина не сохранена/);
});
