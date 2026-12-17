import type { Routes } from './ctx.js';
import { DEAL_STATUS } from './home.js';
import { a, age, ask, btn, byn, clip, dt, go, h, int, menu, pager, screen, site, str, tabs, toast, type Btn } from './ui.js';

interface Dispute {
  id: string;
  number: number;
  status: string;
  priceTotal: number;
  deliveryMethod: string | null;
  trackingNumber: string | null;
  createdAt: string;
  buyer: { username: string };
  seller: { username: string };
  items: Array<{ id: string; slug: string; title: string; dealPrice: number; size?: string | null; sewnTo?: unknown }>;
  dispute: { at: string; reason: string | null; by: 'buyer' | 'seller' } | null;
  decisions: Array<{ action: string; reason: string | null; at: string }>;
}

const TABS = [
  ['open', 'Открытые'],
  ['resolved', 'Решённые'],
] as const;
const DECISION: Record<string, string> = { complete: '✅ Сделка завершена', cancel: '↩️ Сделка отменена', keep: '📝 Оставлен открытым' };
const ACTION: Record<string, string> = {
  complete: 'Завершить сделку — как будто покупатель подтвердил получение. Уникальные вещи станут проданными.',
  cancel: 'Отменить сделку. Вещь вернётся в продажу, если она не уезжала к покупателю (иначе — будет скрыта).',
  keep: 'Оставить спор открытым — запись попадёт в историю сделки.',
};

function card(d: Dispute) {
  const lines = [
    `Сделка <b>№ ${d.number}</b> · ${h(DEAL_STATUS[d.status] ?? d.status)} · ${byn(d.priceTotal)}`,
    `Покупатель @${h(d.buyer.username)} · продавец @${h(d.seller.username)}`,
    `Создана ${dt(d.createdAt)}${d.deliveryMethod ? ` · ${h(d.deliveryMethod)}` : ''}${d.trackingNumber ? ` · трек <code>${h(d.trackingNumber)}</code>` : ''}`,
    '',
    ...d.items.map((i) => `• ${a(clip(i.title, 70), `/item/${i.id}-${i.slug}`)} — ${byn(i.dealPrice)}${i.size ? `, ${h(i.size)}` : ''}${i.sewnTo ? ', по меркам' : ''}`),
  ];
  if (d.dispute) {
    lines.push('', `⚠️ <b>${d.dispute.by === 'buyer' ? 'Покупатель' : 'Продавец'}</b> открыл спор ${dt(d.dispute.at)}`, d.dispute.reason ? `«${h(clip(d.dispute.reason, 800))}»` : '');
    lines.push(`⏱ Ждёт решения: ${age(d.dispute.at)}`);
  }
  if (d.decisions.length) lines.push('', '<b>Решения</b>', ...d.decisions.map((x) => `${DECISION[x.action] ?? h(x.action)} · ${dt(x.at)}${x.reason ? `\n<i>${h(clip(x.reason, 300))}</i>` : ''}`));
  lines.push('', '<i>Ichiba не двигает деньги: возврат, если нужен, — между сторонами.</i>');
  return lines.join('\n');
}

export const disputeRoutes: Routes = {
  async disputes({ api, p }) {
    const tab = p.tab === 'resolved' ? 'resolved' : 'open';
    const order = p.order === 'new' ? 'new' : 'old'; // старые сверху по умолчанию (item 15)
    const { items } = await api<{ items: Dispute[] }>('GET', `/admin/disputes?status=${tab}`);
    const sorted = [...items].sort((a, b) => {
      const ka = a.dispute?.at ?? a.createdAt;
      const kb = b.dispute?.at ?? b.createdAt;
      return order === 'old' ? new Date(ka).getTime() - new Date(kb).getTime() : new Date(kb).getTime() - new Date(ka).getTime();
    });
    const i = Math.min(int(p.i), Math.max(0, sorted.length - 1));
    const rows: Btn[][] = [...tabs(TABS, tab, 'disputes')];
    if (!sorted.length) return screen(`⚖️ <b>Споры</b>\n\n${tab === 'open' ? 'Открытых споров нет ✨' : 'Пусто'}`, [...rows, [menu()]]);
    const d = sorted[i];
    if (d.status === 'DISPUTED') {
      rows.push([btn('✅ Завершить сделку', 'disputes.act', { id: d.id, action: 'complete', tab, i, order }), btn('↩️ Отменить сделку', 'disputes.act', { id: d.id, action: 'cancel', tab, i, order })]);
      rows.push([btn('📝 Оставить открытым', 'disputes.act', { id: d.id, action: 'keep', tab, i, order })]);
    }
    rows.push(site('Открыть сделку на сайте', `/deals/${d.id}`));
    rows.push(site('💬 Переписка в чате сделки', `/deals/${d.id}#chat`));
    rows.push(pager('disputes', { tab, order }, 'i', i, sorted.length));
    rows.push([btn(`⏳ ${order === 'old' ? 'Старые сверху' : 'Новые сверху'}`, 'disputes', { tab, order: order === 'old' ? 'new' : 'old', i: 0 }), btn('🔄', 'disputes', { tab, order, i }), menu()]);
    return screen(`⚖️ <b>Споры</b> · ${i + 1} из ${sorted.length}\n\n${card(d)}`, rows);
  },

  /** Решение: PIN уже подтверждён (disputes.act в DANGEROUS) — выбор текста через шаблоны или своими словами (item 15). */
  async 'disputes.act'({ p }) {
    const action = str(p.action);
    const templates: Array<[string, string]> = [
      ['Покупатель не получил', 'Покупатель не получил вещь: сделка завершается в его пользу, продавцу — вернуть средства.'],
      ['Не соответствует описанию', 'Вещь не соответствует описанию: сделка отменяется, вещь возвращается продавцу.'],
      ['Стороны договорились', 'Стороны договорились сами: спор закрыт, решение зафиксировано в истории сделки.'],
    ];
    const rows: Btn[][] = [
      ...templates.map(([label, text]): Btn[] => [btn(`📝 ${label}`, 'disputes.tpl', { ...p, template: text })]),
      [btn('✍️ Своими словами', 'disputes.text', p)],
      [btn('← Назад', 'disputes', { tab: p.tab, i: p.i, order: p.order })],
    ];
    return screen(`${h(ACTION[action] ?? '')}\n\nТекст решения — увидят обе стороны (от 20 символов). Быстрый шаблон или своими словами:`, rows);
  },

  async 'disputes.tpl'({ p }) {
    return ask(`Шаблон:\n«${h(str(p.template))}»\n\nОтправьте этот текст сообщением — целиком или дописанный:`, go('disputes.do', p), go('disputes', { tab: p.tab, i: p.i, order: p.order }));
  },
  async 'disputes.text'({ p }) {
    return ask('Опишите решение своими словами (от 20 символов):', go('disputes.do', p), go('disputes', { tab: p.tab, i: p.i, order: p.order }));
  },

  async 'disputes.do'({ api, p }) {
    const reason = str(p.input).trim();
    if (reason.length < 20) return ask('⚠️ Нужно от 20 символов — опишите решение подробнее:', go('disputes.do', { ...p, input: undefined }), go('disputes', { tab: p.tab, i: p.i, order: p.order }));
    await api('POST', `/admin/disputes/${str(p.id)}/resolve`, { action: str(p.action), reason });
    return toast('✅ Решение записано', go('disputes', { tab: p.tab, i: p.i, order: p.order }));
  },
};
