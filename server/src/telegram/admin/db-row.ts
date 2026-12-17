import { qs } from './api.js';
import type { Ctx, Routes } from './ctx.js';
import { btn, clip, go, h, menu, screen, site, str, toast, type Btn } from './ui.js';

interface Column {
  name: string;
  type: string;
  nullable: boolean;
  enumValues: string[] | null;
  pk: boolean;
  secret: boolean;
}

/** The row card is read-only (item 8): no editing, no deleting — those live in the site's admin panel. */
const show = (v: unknown, n = 160) => (v === null || v === undefined ? '<i>NULL</i>' : h(clip(typeof v === 'object' ? JSON.stringify(v) : String(v), n)));
const keyText = (key: Record<string, unknown>) => Object.entries(key).map(([k, v]) => `${h(k)}=${h(clip(String(v), 40))}`).join(', ');

async function fetchRow(api: Ctx['api'], table: string, key: Record<string, unknown>) {
  const r = await api<{ columns: Column[]; rows: Array<Record<string, unknown>> }>('GET', `/admin/db/${encodeURIComponent(table)}${qs({ filter: JSON.stringify(key) })}`);
  return { columns: r.columns, row: r.rows[0] ?? null };
}
const keyOf = (p: Record<string, unknown>) => (p.key && typeof p.key === 'object' ? (p.key as Record<string, unknown>) : {});
const backTo = (p: Record<string, unknown>) => (p.back && typeof p.back === 'object' ? (p.back as Record<string, unknown>) : { table: p.table });

export const dbRowRoutes: Routes = {
  async 'db.row'({ api, p }) {
    const table = str(p.table);
    const { columns, row } = await fetchRow(api, table, keyOf(p));
    if (!row) return toast('Строка не найдена', go('db.table', backTo(p)), true);
    const lines = [`🗄 <b>${h(table)}</b> · ${keyText(keyOf(p))}`, ''];
    for (const c of columns) {
      // Secret columns (hashes, tokens, PINs) are never shown, only named (item 8).
      lines.push(`${c.pk ? '🔑 ' : c.secret ? '🔒 ' : ''}<b>${h(c.name)}</b>: ${c.secret ? '<i>•••</i>' : show(row[c.name])}`);
    }
    const rows: Btn[][] = [[...site('🌐 Правки — на сайте', '/admin/db')]];
    rows.push([btn('← К таблице', 'db.table', backTo(p)), menu()]);
    return screen(lines.join('\n'), rows);
  },
};
