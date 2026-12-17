import type { Routes } from './ctx.js';
import { LISTING_STATUS } from './home.js';
import { a, age, ask, btn, byn, clip, dt, go, h, int, menu, pager, screen, str, tabs, toast, type Btn } from './ui.js';

interface Report {
  id: string;
  targetType: 'LISTING' | 'USER' | 'APPEAL' | 'REVIEW';
  targetId: string;
  reason: string;
  comment: string | null;
  status: string;
  resolution: string | null;
  createdAt: string;
  reporter: string | null;
  source: string;
  details: { fields?: Record<string, string>; votes?: Array<{ provider?: string; reason?: string }>; reasons?: string[] } | null;
  reportsOnTarget: number;
  listing: { photoUrls?: string[]; id: string; slug: string; title: string; price: number; status: string; blockedReason: string | null; seller: { username: string } } | null;
  user: { id: string; username: string; blockedAt: string | null; createdAt: string } | null;
  review: { rating: number; text: string | null; reply: string | null; hidden: boolean; author: string; seller: string } | null;
}

const TABS = [
  ['OPEN', 'Открытые'],
  ['RESOLVED', 'Решённые'],
  ['REJECTED', 'Отклонённые'],
] as const;
const TYPE: Record<string, string> = { LISTING: '📦 Вещь', USER: '👤 Пользователь', APPEAL: '🙋 Обжалование блокировки', REVIEW: '⭐ Отзыв' };
const ACTION: Record<string, string> = { block: 'Заблокировать', unblock: 'Разблокировать', dismiss: 'Отклонить жалобу', block_user: 'Заблокировать пользователя' };

type Entry = Pick<Report, 'targetType' | 'source' | 'reason' | 'comment' | 'details' | 'createdAt' | 'status' | 'resolution'>;
const FIELD: Record<string, string> = { title: 'Название', description: 'Описание', photos: 'Фото', category: 'Категория', brand: 'Бренд', defectsDescription: 'Дефекты' };
const STATUS: Record<string, string> = { OPEN: 'На проверке', RESOLVED: 'Решена', REJECTED: 'Отклонена' };
const MISSING = 'Причина не сохранена';

function details(r: Entry) {
  const d = r.details;
  const reasons: string[] = [];
  const seen = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== 'string') return;
    const text = value.trim().replace(/\s+/g, ' ');
    const key = text.toLowerCase();
    if (!text || key === 'автомодерация' || seen.has(key)) return;
    seen.add(key);
    reasons.push(text);
  };
  add(r.reason);
  if (Array.isArray(d?.reasons)) d.reasons.forEach(add);
  if (Array.isArray(d?.votes)) d.votes.forEach(v => add(v?.reason));
  if (r.source === 'ai') r.comment?.split('; ').forEach(add);
  else add(r.comment);
  if (!reasons.length && d?.fields && typeof d.fields === 'object') {
    for (const [field, value] of Object.entries(d.fields)) {
      if (typeof value === 'string' && value.trim()) add((FIELD[field] ?? field) + ' — ' + value);
    }
  }
  return reasons;
}

function decision(r: Entry) {
  const key = r.resolution;
  if (key === 'block') return r.targetType === 'REVIEW' ? 'Отзыв скрыт' : 'Вещь заблокирована';
  if (key === 'unblock') return r.targetType === 'REVIEW' ? 'Отзыв восстановлен' : 'Вещь разблокирована';
  if (key === 'block_user') return 'Пользователь заблокирован';
  if (key === 'dismiss') return r.targetType === 'APPEAL' ? 'Блокировка оставлена в силе' : '';
  return key ?? '';
}

function card(r: Report, reasons: string[], history: Entry[]) {
  const lines = [`${TYPE[r.targetType] ?? r.targetType} · ${dt(r.createdAt)}`];
  const source = r.source === 'ai' ? '🤖 Автомодерация' : r.reporter ? '@' + h(r.reporter) : 'Гость';
  lines.push(source + ' · ' + (STATUS[r.status] ?? 'На проверке'));
  lines.push('', '<b>Причина проверки</b>');
  lines.push(h(clip(reasons.length ? reasons.map(reason => '• ' + reason).join('\n') : MISSING, 850)));
  if (r.listing) {
    const l = r.listing;
    lines.push('', `${a(clip(l.title, 80), `/item/${l.id}-${l.slug}`)} · ${byn(l.price)}`, `@${h(l.seller.username)} · ${h(LISTING_STATUS[l.status] ?? l.status)}`);
    if (l.blockedReason && !reasons.includes(l.blockedReason)) lines.push(`Причина блокировки: ${h(l.blockedReason)}`);
  }
  if (r.user) lines.push('', `${a(`@${r.user.username}`, `/u/${r.user.username}`)} · с ${dt(r.user.createdAt)}${r.user.blockedAt ? ' · 🚫 заблокирован' : ''}`);
  if (r.review) {
    const v = r.review;
    lines.push('', `${'★'.repeat(v.rating)}${'☆'.repeat(5 - v.rating)} от @${h(v.author)} для @${h(v.seller)}${v.hidden ? ' · скрыт' : ''}`);
    if (v.text) lines.push(`«${h(clip(v.text, 500))}»`);
  }
  if (decision(r)) lines.push('', 'Решение: ' + h(clip(decision(r), 200)));
  if (r.reportsOnTarget > 1) {
    lines.push('', '<b>Другие обращения (' + (r.reportsOnTarget - 1) + ')</b>');
    if (!history.length) lines.push('История недоступна');
    if (history.length && history.length < r.reportsOnTarget - 1) lines.push('Показаны последние ' + history.length);
    for (const item of history) {
      const label = item.targetType === 'APPEAL' ? 'Обжалование' : item.source === 'ai' ? 'Автопроверка' : 'Пользователь';
      lines.push(dt(item.createdAt) + ' · ' + label + ' · ' + (STATUS[item.status] ?? 'На проверке'));
      lines.push('• ' + h(clip(details(item).join(' · ') || MISSING, 180)));
      if (decision(item)) lines.push('Решение: ' + h(clip(decision(item), 100)));
    }
  }
  return lines.join('\n');
}

function actions(r: Report): Array<[string, string]> {
  if (r.status !== 'OPEN') return [];
  if (r.targetType === 'APPEAL') return [['✅ Разблокировать вещь', 'unblock'], ['✖️ Оставить блокировку', 'dismiss']];
  if (r.targetType === 'USER') return [['🚫 Заблокировать пользователя', 'block_user'], ['✖️ Отклонить жалобу', 'dismiss']];
  if (r.targetType === 'REVIEW') return [['🙈 Скрыть отзыв', 'block'], ['🚫 Заблокировать автора', 'block_user'], ['✖️ Отклонить', 'dismiss']];
  const blocked = r.listing?.status === 'BLOCKED';
  return [blocked ? ['✅ Разблокировать вещь', 'unblock'] : ['🚫 Заблокировать вещь', 'block'], ['👤 Заблокировать продавца', 'block_user'], ['✖️ Отклонить жалобу', 'dismiss']];
}

export const reportRoutes: Routes = {
  async reports({ api, p }) {
    const tab = TABS.some(([t]) => t === p.tab) ? str(p.tab) : 'OPEN';
    const order = p.order === 'new' ? 'new' : 'old'; // старые сверху по умолчанию (item 15)
    const { items } = await api<{ items: Report[] }>('GET', `/admin/reports?status=${tab}`);
    const sorted = [...items].sort((a, b) => (order === 'old' ? new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
    const i = Math.min(int(p.i), Math.max(0, sorted.length - 1));
    const rows: Btn[][] = [...tabs(TABS, tab, 'reports', { order })];
    if (!sorted.length) return screen(`🛡 <b>Модерация</b>\n\n${tab === 'OPEN' ? 'Открытых жалоб нет ✨' : 'Пусто'}`, [...rows, [menu()]]);
    const r = sorted[i];
    if (r.status === 'OPEN') rows.unshift([btn(`⏳ ${order === 'old' ? 'Старые сверху' : 'Новые сверху'}`, 'reports', { tab, order: order === 'old' ? 'new' : 'old', i: 0 })]);
    const reasons = details(r);
    const history = r.reportsOnTarget > 1
      ? await api<Entry[]>('GET', '/admin/reports/' + encodeURIComponent(r.id) + '/history').catch(() => [])
      : [];
    const text = [r.reason, r.comment, ...reasons, r.details?.fields?.photos && 'фото', r.targetType === 'APPEAL' && r.listing?.blockedReason].join(' ');
    const urls = r.listing?.photoUrls ?? [];
    const numbers = new Set([...text.matchAll(/фото\s*№?\s*(\d+(?:\s*,\s*\d+)*)/gi)].flatMap(m => m[1].split(',').map(Number)));
    const photos = /фото|снимк|изображени|картинк/i.test(text)
      ? urls.map((url, index) => ({ url, number: index + 1 })).filter(p => p.url.startsWith('https://') && (!numbers.size || numbers.has(p.number)))
      : [];
    const index = Math.min(int(p.photo), Math.max(0, photos.length - 1));
    const photo = photos[index];
    if (photo) {
      const row: Btn[] = [{ text: `📷 Фото №${photo.number}`, url: photo.url }];
      if (index > 0) row.unshift(btn('← Фото', 'reports', { tab, i, photo: index - 1 }));
      if (index + 1 < photos.length) row.push(btn('Фото →', 'reports', { tab, i, photo: index + 1 }));
      rows.push(row);
    }
    for (const [label, action] of actions(r)) rows.push([btn(label, 'reports.act', { id: r.id, action, tab, i, order })]);
    rows.push(pager('reports', { tab, order }, 'i', i, sorted.length));
    rows.push([btn('🔄', 'reports', { tab, order, i }), menu()]);
    const result = screen(`🛡 <b>Модерация</b> · ${i + 1} из ${sorted.length}\n\n${card(r, reasons, history)}${r.status === 'OPEN' ? `\n\n⏱ Ждёт: ${age(r.createdAt)}` : ''}`, rows);
    if (photo) result.photo = { url: photo.url, caption: `Фото №${photo.number} · ${clip(r.listing!.title, 80)}` };
    return result;
  },

  async 'reports.act'({ p }) {
    const action = str(p.action);
    // Блокировки требуют причину (item 16); отклонить жалобу и разблокировать можно без комментария.
    const optional = action === 'dismiss' || action === 'unblock';
    const text = `${h(ACTION[action] ?? action)}\n\nНапишите причину или комментарий — он попадёт в журнал модерации${action === 'block' || action === 'block_user' ? ' и (для вещи) его увидит продавец' : ''}.${optional ? '' : '\n\nПричина обязательна — от 3 символов.'}`;
    return ask(text, go('reports.do', p), go('reports', { tab: p.tab, i: p.i }), optional ? { skip: 'Без комментария' } : {});
  },

  async 'reports.do'({ api, p }) {
    const action = str(p.action);
    const reason = str(p.input).trim();
    if (!reason && action !== 'dismiss' && action !== 'unblock') return ask('⚠️ Причина обязательна — от 3 символов. Напишите ещё раз:', go('reports.do', { ...p, input: undefined }), go('reports', { tab: p.tab, i: p.i }));
    if (reason && reason.length < 3) return ask('⚠️ Причина обязательна — от 3 символов. Напишите ещё раз:', go('reports.do', { ...p, input: undefined }), go('reports', { tab: p.tab, i: p.i }));
    await api('POST', `/admin/reports/${str(p.id)}/resolve`, { action, reason: reason || null });
    return toast('✅ Готово', go('reports', { tab: p.tab, i: p.i }));
  },
};
