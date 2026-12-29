import { z } from 'zod';
import { CONDITIONS } from '../catalog/catalog.js';
import type { Listing } from '../generated/prisma/client.js';
import { findContacts, fraudSignals, hasProfanity, looksLikeInjection, maskCardNumbers } from './text-rules.js';
import type { Dispatch } from '../shipping/providers.js';
import { terms } from './chat-decision.js';
import type { AiEnsemble } from './ensemble/ensemble.js';

const topics = ['STOCK', 'PRICE', 'SIZE', 'MEASURE', 'CONDITION', 'DELIVERY', 'OFFERS', 'DISPATCH'] as const;
type Topic = typeof topics[number];
const safeCopy = z.string().trim().max(120).refine(s =>
  !findContacts(s).length && !hasProfanity(s) && !looksLikeInjection(s) && !maskCardNumbers(s).masked &&
  !fraudSignals(s).certain && !/оплат|перевод|предоплат|карт[уы]|парол|код из|https?:/i.test(s), 'Уберите контакты, ссылки и платёжные инструкции');

export const settings = z.object({
  enabled: z.boolean().default(false),
  topics: z.array(z.enum(topics)).max(topics.length).default([...topics]),
  tone: z.enum(['neutral','warm','brief']).default('neutral'),
  greeting: safeCopy.default(''),
  handoff: safeCopy.default(''),
  schedule: z.boolean().default(false),
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7).default([1,2,3,4,5,6,0]),
  start: z.number().int().min(0).max(23).default(18),
  end: z.number().int().min(0).max(23).default(9),
  limit: z.number().int().min(1).max(10).default(4),
  dispatchDays: z.number().int().min(1).max(30).nullable().default(null),
  autoAccept: z.boolean().default(false),
  ceiling: z.number().int().min(1).max(1000000).default(100),
}).strict().refine(s => !s.schedule || s.start !== s.end, 'Укажите разные часы начала и окончания');
export type Settings = z.infer<typeof settings>;
export function activeShop(value: unknown, now = new Date()) {
  const s = settings.safeParse(value).data;
  if (!s?.enabled) return null;
  if (!s.schedule) return s;
  const local = new Date(now.getTime() + 3 * 3600_000); // Minsk
  const h = local.getUTCHours();
  const overnight = s.start > s.end;
  const day = (local.getUTCDay() + (overnight && h < s.end ? 6 : 0)) % 7;
  if (!s.days.includes(day)) return null;
  return (overnight ? h >= s.start || h < s.end : h >= s.start && h < s.end) ? s : null;
}

export function needsSeller(body: string) {
  return looksLikeInjection(body) || findContacts(body).length > 0 || hasProfanity(body) ||
    /человек|менеджер|оператор|позов|продавц|свяж|возврат|верну|верни|вернет|жалоб|спор|обман|мошенн|оплат|деньг|перевод|отмен|претензи|не приш|повреж|не дош|брак|заказ|трек|банк|карт[уы]|парол/i.test(body);
}

const signals: Record<Topic, RegExp> = {
  STOCK: /налич|актуал|доступ|прода[её]т|^есть[?!. ]*$/,
  PRICE: /стоим|стоит|цен[ауые]|поч[её]м/,
  SIZE: /размер|рост|подойдет/,
  MEASURE: /замер|ширин|длин|рукав|плеч|талия|груд|стельк/,
  CONDITION: /состояни|дефект|износ|ношен|бирк/,
  DELIVERY: /достав|почт|сдэк|самовывоз|встреч/,
  OFFERS: /торг|скид|дешевле|уступ|сброс/,
  DISPATCH: /отправ|срок/,
};

export async function classifyQuestion(ai: AiEnsemble, body: string): Promise<Topic[]> {
  if (needsSeller(body) || !ai.available) return [];
  const hints = topics.filter(k => signals[k].test(body.toLowerCase()));
  if (!hints.length && /есть/i.test(body)) hints.push('STOCK');
  if (!hints.length || hints.some(t => t === 'SIZE' && /подойд[её]т|посадк/i.test(body))) return [];
  const result = await ai.first({
    feature: 'shop-question', timeoutMs: 4500, maxTokens: 140, temperature: 0,
    schema: z.object({ topics: z.array(z.enum(topics)), certain: z.boolean() }),
    system: 'Определи темы вопроса покупателя по ключевым словам и возможным темам hints. STOCK — наличие вещи, PRICE — цена, SIZE — размеры, MEASURE — замеры, CONDITION — состояние, DELIVERY — способ доставки, OFFERS — торг, DISPATCH — срок отправки. Не добавляй темы без прямого вопроса. При сомнении certain=false.',
    prompt: JSON.stringify({ words: terms(body), hints }),
  });
  if (!result?.value.certain || result.value.topics.some(t => !hints.includes(t))) return [];
  return [...new Set(result.value.topics)];
}

// Only published attributes and seller-approved copy may reach a customer.
// The classifier never sees prices, internal offer floors, addresses or account IDs.
export function composeReply(s: Settings, listing: Listing, questions: Topic[], first: boolean, delivery?: { payer?: string; dispatch?: Dispatch; freeFrom: number | null }) {
  if (!questions.length || listing.status !== 'PUBLISHED' || listing.saleType !== 'FIXED') return null;
  const lines: string[] = [];
  for (const q of questions) {
    if (!s.topics.includes(q)) return null;
    switch (q) {
      case 'STOCK': lines.push('Вещь в продаже.'); break;
      case 'PRICE':
        if (!listing.price || listing.priceNegotiable) return null;
        lines.push('Цена — ' + listing.price + ' BYN.'); break;
      case 'SIZE': {
        const sizes = listing.sizes.length ? listing.sizes : [listing.sizeValue].filter(Boolean);
        if (!sizes.length) return null;
        lines.push((sizes.length > 1 ? 'Размеры' : 'Размер') + ' — ' + sizes.join(', ') + '.'); break;
      }
      case 'MEASURE': {
        const labels = { shoulders: 'плечи', chest: 'грудь', waist: 'талия', length: 'длина', sleeve: 'рукав', foot_length: 'стопа' };
        const values = listing.measurements as Record<string, unknown> | null;
        const parts = Object.entries(labels).flatMap(([k,label]) => typeof values?.[k] === 'number' ? [label + ' ' + values[k]] : []);
        if (!parts.length) return null;
        lines.push('Замеры в см — ' + parts.join(', ') + '.'); break;
      }
      case 'CONDITION': {
        const label = CONDITIONS.find(c => c.value === listing.condition)?.label;
        if (!label || listing.defectsPresent == null || (listing.defectsPresent && !listing.defectsDescription)) return null;
        lines.push('Состояние — ' + label.toLowerCase() + '. ' + (listing.defectsPresent ? listing.defectsDescription : 'Дефекты не указаны.')); break;
      }
      case 'DELIVERY': {
        const modes = listing.deliveryOptions.map(d => d === 'DELIVERY' ? 'доставка' : 'личная встреча');
        if (!modes.length) return null;
        lines.push('Получение — ' + modes.join(' или ') + '.');
        if (delivery && (delivery.dispatch || delivery.payer || delivery.freeFrom) && listing.deliveryOptions.includes('DELIVERY')) {
          const names = { BELPOST: 'Белпочта', EUROPOST: 'Европочта', CDEK: 'СДЭК' };
          const payer = delivery.payer ?? delivery.dispatch?.payer;
          const carriers = delivery.dispatch?.carriers;
          if (carriers) lines.push('Службы доставки — ' + carriers.map(c => names[c]).join(', ') + '.');
          if (payer === 'SELLER') lines.push('Доставка за наш счёт.');
          else if (delivery.freeFrom) lines.push('Бесплатная доставка от ' + delivery.freeFrom + ' BYN.');
          else if (payer === 'BUYER') lines.push('Доставка за счёт покупателя.');
          else lines.push('При оформлении можно выбрать, кто несёт расходы на доставку.');
        }
        break;
      }
      case 'OFFERS': lines.push(listing.acceptsOffers ? 'Предложите свою цену в карточке вещи.' : 'Цена фиксированная.'); break;
      case 'DISPATCH':
        if (!s.dispatchDays || !listing.deliveryOptions.includes('DELIVERY')) return null;
        lines.push('Обычно отправляем в течение ' + s.dispatchDays + ' дн.'); break;
    }
  }
  const greeting = s.greeting || ({ neutral: 'Здравствуйте!', warm: 'Привет! Спасибо за интерес.', brief: '' })[s.tone];
  const text = [first ? greeting : '', ...lines].filter(Boolean).join(' ');
  return text.length <= 750 && !findContacts(text).length && !looksLikeInjection(text) ? text : null;
}
