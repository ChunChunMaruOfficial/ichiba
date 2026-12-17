import type { Routes } from './ctx.js';
import { ask, btn, go, h, screen, str, toast } from './ui.js';

const FIELDS: Record<string, string> = { username: 'Ник', city: 'Город', bio: 'О себе' };
const user = (p: Record<string, unknown>) => go('user', { id: p.id, tab: p.tab, q: p.q, page: p.page });
const confirm = (text: string, yes: string, route: string, p: Record<string, unknown>) => screen(text, [[btn(yes, route, p), btn('Отмена', 'user', p)]]);

/**
 * Account actions from the panel (item 9): roles, passwords and deletion are site-only — the panel edits just the
 * harmless profile fields (ник, город, «О себе»), and every change asks for the PIN again (item 4, user.field).
 * The API re-checks the rest (not yourself, not an admin's password…).
 */
export const userActionRoutes: Routes = {
  async 'user.edit'({ p }) {
    return screen('✏️ <b>Что изменить?</b>\n\n<i>Почта, телефон, роли, пароли и удаление — только в админке на сайте.</i>', [
      [btn('Ник', 'user.field', { ...p, f: 'username' }), btn('Город', 'user.field', { ...p, f: 'city' })],
      [btn('О себе', 'user.field', { ...p, f: 'bio' })],
      [btn('← Назад', 'user', p)],
    ]);
  },
  async 'user.field'({ p }) {
    const f = str(p.f);
    if (!(f in FIELDS)) return toast('Такое поле из бота не меняется', user(p));
    const hint = f === 'username' ? '3–24 латинских буквы, цифры или _' : f === 'bio' ? 'или «-», чтобы очистить' : 'или «-», чтобы очистить';
    return ask(`✏️ Новое значение поля «${h(FIELDS[f] ?? f)}» (${hint}):`, go('user.set', p), user(p));
  },
  async 'user.set'({ api, p }) {
    const f = str(p.f);
    if (!(f in FIELDS)) return toast('Неизвестное поле', user(p));
    const raw = str(p.input).trim();
    const value = raw === '-' && f !== 'username' ? null : raw;
    await api('PATCH', `/admin/users/${str(p.id)}`, { [f]: value });
    return toast('✅ Сохранено', user(p));
  },

  async 'user.block'({ p }) {
    return ask('🚫 Причина блокировки (от 3 символов). Все сессии аккаунта закончатся, вещи скроются:', go('user.blockdo', p), user(p));
  },
  async 'user.blockdo'({ api, p }) {
    if (str(p.input).trim().length < 3) return toast('Причина обязательна — от 3 символов', user(p), true);
    await api('POST', `/admin/users/${str(p.id)}/block`, { reason: str(p.input) });
    return toast('🚫 Заблокирован', user(p));
  },
  async 'user.unblock'({ p }) {
    return confirm('Разблокировать аккаунт? Вещи, скрытые блокировкой, вернутся в продажу.', '✅ Разблокировать', 'user.unblockdo', p);
  },
  async 'user.unblockdo'({ api, p }) {
    const r = await api<{ restored: number }>('POST', `/admin/users/${str(p.id)}/unblock`);
    return toast(`✅ Разблокирован, вернулось вещей: ${r.restored}`, user(p));
  },
  async 'user.hide'({ p }) {
    return confirm('🙈 Скрыть аккаунт с сайта? Профиль и вещи пропадут, владелец сможет входить, но не вернёт их сам.', '🙈 Скрыть', 'user.hidedo', p);
  },
  async 'user.hidedo'({ api, p }) {
    const r = await api<{ hidden: number }>('POST', `/admin/users/${str(p.id)}/hide-listings`);
    return toast(`🙈 Скрыт, вещей снято: ${r.hidden}`, user(p));
  },
  async 'user.show'({ p }) {
    return confirm('👁 Показать аккаунт снова? Вернутся вещи, которые скрыл админ.', '👁 Показать', 'user.showdo', p);
  },
  async 'user.showdo'({ api, p }) {
    const r = await api<{ shown: number }>('POST', `/admin/users/${str(p.id)}/show-listings`);
    return toast(`👁 Показан, вещей вернулось: ${r.shown}`, user(p));
  },

  async 'user.revoke'({ p }) {
    return ask(`Забрать статус ${p.kind === 'CATALOG' ? '«основной каталог»' : '«Бренд»'}? Напишите причину для журнала (от 3 символов):`, go('user.revokedo', p), user(p));
  },
  async 'user.revokedo'({ api, p }) {
    if (str(p.input).trim().length < 3) return toast('Причина обязательна — от 3 символов', user(p), true);
    await api('POST', `/admin/brand-applications/users/${str(p.id)}/revoke`, { note: str(p.input), kind: p.kind === 'CATALOG' ? 'CATALOG' : 'BRAND' });
    return toast('✅ Статус снят', user(p));
  },
};
