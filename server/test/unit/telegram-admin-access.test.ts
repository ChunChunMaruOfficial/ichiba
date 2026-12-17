import assert from 'node:assert/strict';
import { test } from 'node:test';

/**
 * The first gate of the admin bot (access.ts): only Telegram ids from TELEGRAM_ADMIN_IDS get in. An empty or
 * missing list closes the panel for everyone; a @username never decides anything.
 */

test('the session dies after 30 minutes of inactivity, and every action pushes the deadline out', async () => {
  process.env.TELEGRAM_ADMIN_IDS = '777';
  const { unlocked, IDLE_MS } = await import('../../src/telegram/admin/access.js');
  const now = Date.now();
  const open = { until: new Date(now + 2 * 3600_000).toISOString(), sv: 2, chat: '777' };
  assert.equal(unlocked({ session: { ...open } }, 2, '777', now), true, 'no idle mark yet: the full term stands');
  const stale = { ...open, idle: new Date(now - 1).toISOString() };
  assert.equal(unlocked({ session: stale }, 2, '777', now), false, 'idle time is up: locked');
  const fresh = { ...open, idle: new Date(now + IDLE_MS).toISOString() };
  assert.equal(unlocked({ session: fresh }, 2, '777', now), true, 'recently active: open');
  assert.equal(unlocked({ session: { ...stale, sv: 3 } }, 3, '777', now), false, 'idle does not override the sessionVersion gate');
  delete process.env.TELEGRAM_ADMIN_IDS;
});

test('an id from the list is allowed, another id is not', async () => {
  process.env.TELEGRAM_ADMIN_IDS = '  777, 123456789012 ';
  const { allowlisted } = await import('../../src/telegram/admin/access.js');
  assert.equal(allowlisted(777), true);
  assert.equal(allowlisted('123456789012'), true);
  assert.equal(allowlisted(778), false, 'a neighboring id is refused');
  assert.equal(allowlisted(''), false);
});

test('an empty or missing list closes the panel for everyone (fail closed)', async () => {
  delete process.env.TELEGRAM_ADMIN_IDS;
  const { allowlisted } = await import('../../src/telegram/admin/access.js');
  assert.equal(allowlisted(777), false, 'nobody gets in without the list');
  process.env.TELEGRAM_ADMIN_IDS = '';
  assert.equal(allowlisted(777), false);
  process.env.TELEGRAM_ADMIN_IDS = ',,,';
  assert.equal(allowlisted(777), false);
});

test('session length: two hours by default, clamped to 1–12 hours', async () => {
  delete process.env.TELEGRAM_ADMIN_SESSION_HOURS;
  const { sessionMs } = await import('../../src/telegram/admin/access.js');
  assert.equal(sessionMs(), 2 * 3600_000);
  process.env.TELEGRAM_ADMIN_SESSION_HOURS = '24';
  assert.equal(sessionMs(), 12 * 3600_000, 'the maximum is 12 hours');
  process.env.TELEGRAM_ADMIN_SESSION_HOURS = '0';
  assert.equal(sessionMs(), 1 * 3600_000, 'the minimum is 1 hour');
  process.env.TELEGRAM_ADMIN_SESSION_HOURS = '5';
  assert.equal(sessionMs(), 5 * 3600_000);
  delete process.env.TELEGRAM_ADMIN_SESSION_HOURS;
});
