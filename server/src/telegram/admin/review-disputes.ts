import type { Routes } from './ctx.js';
import { ask, btn, clip, go, h, int, menu, pager, screen, site, str, toast, type Btn } from './ui.js';

/**
 * Споры об отзывах (item 14): очередь по одному, как у остальных разделов. Данные — GET
 * /admin/product-reviews/disputes (открытые треды ReviewThread.kind='dispute'). Решение закрывается через
 * POST /admin/product-reviews/<reviewId>/close: текст от 20 символов и повторный PIN (item 4,
 * 'reviewdisputes.close' в DANGEROUS).
 */
interface Thread {
  reviewId: string;
  status: string;
  resolutionType: string | null;
}

const RESOLUTIONS = [
  ['resolved_by_parties', '🤝 Решено сторонами'],
  ['resolved_by_admin', '⚖️ Решено админом'],
  ['closed_no_response', '🕳 Закрыт без ответа'],
] as const;
const TYPE: Record<string, string> = {
  resolved_by_parties: 'решено сторонами',
  resolved_by_admin: 'решено админом',
  closed_no_response: 'закрыт без ответа',
};
/** Быстрые шаблоны причины (item 15): кнопка подставляет текст, его можно дописать перед отправкой. */
const TEMPLATES: Array<[string, string]> = [
  ['Покупатель не получил', 'Стороны не согласовали передачу вещи, отзыв остаётся без ответа.'],
  ['Не соответствует описанию', 'Изложенное в отзыве подтвердилось: вещь не соответствует описанию объявления.'],
  ['Стороны договорились', 'Стороны урегулировали разногласия самостоятельно, претензий друг к другу не имеют.'],
];
const MIN_TEXT = 20;

export const reviewDisputeRoutes: Routes = {
  async reviewdisputes({ api, p }) {
    const items = await api<Thread[]>('GET', '/admin/product-reviews/disputes');
    const i = Math.min(int(p.i), Math.max(0, items.length - 1));
    if (!items.length) return screen('⭐ <b>Споры об отзывах</b>\n\nОткрытых споров нет ✨', [[menu()]]);
    const t = items[i];
    const P = { id: t.reviewId, i };
    const rows: Btn[][] = [RESOLUTIONS.map(([type, label]) => btn(label, 'reviewdisputes.close', { ...P, type }))];
    rows.push([...site('💬 Переписка и отзыв на сайте', '/admin/product-reviews'), menu()]);
    rows.push(pager('reviewdisputes', {}, 'i', i, items.length));
    rows.push([btn('🔄', 'reviewdisputes', { i }), menu()]);
    const text = [
      '⭐ <b>Споры об отзывах</b>',
      `${i + 1} из ${items.length}`,
      '',
      `Отзыв: <code>${h(t.reviewId)}</code>`,
      `Статус: ${h(t.status)}${t.resolutionType ? ` · ${h(TYPE[t.resolutionType] ?? t.resolutionType)}` : ''}`,
      '',
      '<i>Стороны переписывались в треде отзыва — читайте его на сайте, кнопка ниже.</i>',
    ].join('\n');
    return screen(text, rows);
  },

  /** Итог выбран и подтверждён PIN (item 4): экран текста решения с быстрыми шаблонами (item 15). */
  async 'reviewdisputes.close'({ p }) {
    const type = str(p.type);
    if (!RESOLUTIONS.some(([t]) => t === type)) return toast('Неизвестный итог', go('reviewdisputes', { i: p.i }));
    const rows: Btn[][] = [
      ...TEMPLATES.map(([label]): Btn[] => [btn(`📝 ${label}`, 'reviewdisputes.template', { ...p, template: label })]),
      [btn('✍️ Своими словами', 'reviewdisputes.own', p)],
      [btn('← Назад', 'reviewdisputes', { i: p.i })],
    ];
    return screen(`Итог: <b>${h(TYPE[type])}</b>.\n\nТекст решения — его увидят обе стороны (от ${MIN_TEXT} символов). Быстрый шаблон или своими словами:`, rows);
  },

  /** Шаблон (item 15): его текст показан в вопросе, админ отправляет его же или дописанный. */
  async 'reviewdisputes.template'({ p }) {
    const t = TEMPLATES.find(([label]) => label === str(p.template));
    if (!t) return toast('Шаблон не найден', go('reviewdisputes', { i: p.i }));
    return ask(`Шаблон:\n«${h(t[1])}»\n\nОтправьте этот текст сообщением — целиком или дописанный:`, go('reviewdisputes.do', p), go('reviewdisputes', { i: p.i }));
  },
  async 'reviewdisputes.own'({ p }) {
    return ask(`Свой текст решения (от ${MIN_TEXT} символов):`, go('reviewdisputes.do', p), go('reviewdisputes', { i: p.i }));
  },

  async 'reviewdisputes.do'({ api, p }) {
    const text = str(p.input).trim();
    if (text.length < MIN_TEXT) return ask(`⚠️ Слишком коротко — нужно от ${MIN_TEXT} символов. Опишите решение ещё раз:`, go('reviewdisputes.do', { ...p, input: undefined }), go('reviewdisputes', { i: p.i }));
    await api('POST', `/admin/product-reviews/${str(p.id)}/close`, { resolutionType: str(p.type), resolutionText: clip(text, 2000) });
    return toast('✅ Спор закрыт', go('reviewdisputes', { i: int(p.i) }));
  },
};
