import { z } from 'zod';
import type { AiEnsemble } from './ensemble/ensemble.js';

// The classifier gets commerce terms in their original order, never free text,
// personal names, handles, phone numbers, arbitrary instructions or payment details.
const allowed = new Set(('я мы он вы ты мне вам тебе у от на по за в с и или до для уже еще да нет не если пока возможно позже завтра сегодня вчера ' +
  'купить хочу беру куплю заказ запрос заявку оформил оформила отправил отправила отправлю отправлено отправлен выслал выслала посылку посылка трек ' +
  'доставка доставку почта почтой европочтой сдэк белпочтой доставкой самовывоз встреча встретиться забрать заберу договорились адрес пункт отделение ' +
  'принят принимаю подтверждаю отклоняю отклонен продан продано продана согласен согласна цена цене цену сколько стоит скидка скидку торг уступите дешевле ' +
  'получил получила забрал забрала пришло пришла возврат вернуть проблема брак спор дырка поврежден отменить отмена передумал передумала ' +
  'размер размеру размеры размером замер замеры длина длину ширина талия плечи рукав рост грудь состояние дефект дефекты есть наличии наличие актуально актуален доступен ' +
  'можно когда какой какая как какие где подходит подойдет хочу обмен продавец продавцом человек менеджер оператор оплата оплатил оплатила карта деньги').split(' '));

export function terms(body: string) {
  return (body.toLowerCase().replace(/ё/g, 'е').match(/[а-я]+|\?/g) ?? [])
    .filter(word => word === '?' || allowed.has(word)).slice(0, 50);
}

export const stages = ['DISCUSSION', 'PRICE', 'AGREED', 'DELIVERY', 'SENT', 'RECEIVED', 'ISSUE', 'REFUSED'] as const;
export type Stage = typeof stages[number];
type Line = { role: 'seller' | 'buyer'; words: string[] };

const evidence: Record<Stage, RegExp> = {
  DISCUSSION: /размер|наличи|состоян|замер|купить|актуал/,
  PRICE: /цен|скид|торг|уступ|дешевле|сколько/,
  AGREED: /принимаю|подтверждаю|договорились|соглас|принят/,
  DELIVERY: /достав|почт|сдэк|самовывоз|встре|адрес|отделение|забрать|отправлю/,
  SENT: /отправил|выслал|отправлен/,
  RECEIVED: /получил|забрал/,
  ISSUE: /возврат|вернуть|проблема|брак|дырка|спор|поврежден/,
  REFUSED: /отклон|продан|передумал|отмен/,
};

export async function inferStage(ai: AiEnsemble, lines: Line[]): Promise<Stage | null> {
  if (!ai.available || !lines.some(l => l.role === 'seller') || !lines.some(l => l.role === 'buyer')) return null;
  const vote = await ai.first({
    feature: 'chat-stage', timeoutMs: 5000, maxTokens: 150, temperature: 0,
    schema: z.object({ stage: z.enum([...stages, 'UNKNOWN']), turn: z.number().int(), certain: z.boolean() }),
    system: 'Определи последнюю тему переписки по заказу. Это отфильтрованные слова. Укажи номер подтверждающей реплики turn с 1. DISCUSSION — товар, PRICE — торг, AGREED — договорились, DELIVERY — обсуждают передачу, SENT — продавец сообщил об отправке, RECEIVED — покупатель сообщил о получении, ISSUE — проблема, REFUSED — отказ. Не путай вопрос и свершившийся факт. При сомнениях UNKNOWN.',
    prompt: JSON.stringify(lines),
  });
  if (!vote?.value.certain) return null;
  const { stage, turn } = vote.value;
  const line = lines[turn - 1];
  if (!line || stage === 'UNKNOWN' || !evidence[stage].test(line.words.join(' '))) return null;
  if (['SENT', 'AGREED', 'RECEIVED', 'REFUSED'].includes(stage) &&
      (line.words.some(w => ['не', 'если', '?', 'возможно'].includes(w)) || turn !== lines.length)) return null;
  if ((stage === 'SENT' && line.role !== 'seller') || (stage === 'RECEIVED' && line.role !== 'buyer')) return null;
  return stage;
}
