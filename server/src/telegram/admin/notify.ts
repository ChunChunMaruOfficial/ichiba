import type { PrismaService } from '../../prisma/prisma.service.js';
import { groupActions, LOG_GROUPS, type LogGroup } from './activity-labels.js';
import { logPrefsOf, patchTgAdmin, stateOf, type LogPrefs } from './access.js';
import type { Routes } from './ctx.js';
import { btn, h, menu, screen, str, toast, go, type Btn } from './ui.js';

const MODES: Array<[LogPrefs['mode'], string, string]> = [
  ['instant', '⚡️ Сразу', 'каждое изменение — не чаще одного сообщения в минуту'],
  ['hourly', '🕐 Раз в час', 'одна сводка за последний час'],
  ['off', '🔕 Выключить', 'журнал не присылается'],
];

/** 🔔 Journal notifications: how often, and which kinds of seller actions. Kept in User.tgAdmin.log. */
export function notifyRoutes(prisma: PrismaService): Routes {
  const read = async (id: string) => stateOf((await prisma.user.findUniqueOrThrow({ where: { id }, select: { tgAdmin: true } })).tgAdmin);
  // Only the `log` key is written, in place: a session closed meanwhile stays closed (access.ts patchTgAdmin).
  const write = async (id: string, change: (p: LogPrefs) => Partial<LogPrefs>) => {
    await patchTgAdmin(prisma, id, 'log', change(logPrefsOf(await read(id))), true);
  };

  return {
    async notify({ admin }) {
      const prefs = logPrefsOf(await read(admin.id));
      const mode = MODES.find(([m]) => m === prefs.mode)!;
      const rows: Btn[][] = [MODES.map(([m, label]) => btn(m === prefs.mode ? `• ${label} •` : label, 'notify.mode', { mode: m }))];
      if (prefs.mode !== 'off') {
        for (const [g, def] of Object.entries(LOG_GROUPS)) {
          const mutedCount = groupActions(g as LogGroup).filter((a) => (prefs.muted ?? []).includes(a.code)).length;
          rows.push([btn(`${prefs.off.includes(g as LogGroup) ? '⬜️' : '✅'} ${def.label.split(':')[0].split(',')[0].trim()}${mutedCount ? ` · тише: ${mutedCount}` : ''}`, 'notify.group', { group: g })]);
        }
        rows.push([btn('🎚 Точечно: какие действия', 'notify.actions', { group: Object.keys(LOG_GROUPS)[0] })]);
      }
      rows.push([btn('📜 Открыть журнал', 'log'), menu()]);
      const text = [
        '🔔 <b>Уведомления журнала</b>',
        '',
        'Сюда приходят изменения в «Журнале» админки: что выставили, продали, изменили продавцы.',
        '',
        `Сейчас: <b>${mode[1]}</b> — ${mode[2]}.`,
        prefs.mode !== 'off' ? '\nКакие действия присылать:' : '',
      ].join('\n');
      return screen(text, rows);
    },
    async 'notify.mode'({ admin, p }) {
      const mode = MODES.find(([m]) => m === p.mode)?.[0] ?? 'instant';
      // The hourly digest counts from now, not from whenever it was last switched on.
      if (process.env.ADMIN_TELEGRAM_CHAT_ID) await prisma.activitySettings.updateMany({where:{id:process.env.ADMIN_TELEGRAM_CHAT_ID},data:{digest:false}});
      await write(admin.id, () => ({ mode, digestAt: mode === 'hourly' ? new Date().toISOString() : null }));
      return toast(mode === 'off' ? '🔕 Выключено' : '✅ Сохранено', go('notify'));
    },
    async 'notify.group'({ admin, p }) {
      const g = str(p.group) as LogGroup;
      if (!(g in LOG_GROUPS)) return toast('Нет такой группы', go('notify'));
      await write(admin.id, (prefs) => ({ off: prefs.off.includes(g) ? prefs.off.filter((x) => x !== g) : [...prefs.off, g] }));
      return toast('', go('notify'));
    },
    /** Точечная настройка: внутри одной группы каждое действие включается/выключается отдельно. */
    async 'notify.actions'({ admin, p }) {
      const g = str(p.group) as LogGroup;
      if (!(g in LOG_GROUPS)) return toast('Нет такой группы', go('notify'));
      const prefs = logPrefsOf(await read(admin.id));
      const muted = prefs.muted ?? [];
      const groupOff = prefs.off.includes(g);
      const actions = groupActions(g);
      const rows: Btn[][] = actions.map((a) => {
        const off = groupOff || muted.includes(a.code);
        return [btn(`${off ? '⬜️' : '✅'} ${a.label}`, 'notify.action', { group: g, code: a.code })];
      });
      if (muted.length) rows.push([btn('🔊 Вернуть все точечные', 'notify unmute-all')]);
      rows.push([btn('← К режимам', 'notify'), menu()]);
      const state = groupOff ? '<i>вся группа выключена — включите её выше, чтобы точечные заработали</i>' : 'нажмите, чтобы показать/скрыть отдельное действие';
      return screen(`🎚 <b>${h(LOG_GROUPS[g].label.split(':')[0])}</b> · точечно\n\n${state}:`, rows);
    },
    async 'notify.action'({ admin, p }) {
      const g = str(p.group) as LogGroup;
      const code = str(p.code);
      if (!(g in LOG_GROUPS) || !groupActions(g).some((a) => a.code === code)) return toast('Нет такого действия', go('notify'));
      await write(admin.id, (prefs) => {
        const muted = prefs.muted ?? [];
        return { muted: muted.includes(code) ? muted.filter((x) => x !== code) : [...muted, code] };
      });
      return toast('', go('notify.actions', { group: g }));
    },
    async 'notify unmute-all'({ admin }) {
      await write(admin.id, () => ({ muted: [] }));
      return toast('🔊 Все действия возвращены', go('notify'));
    },
  };
}
