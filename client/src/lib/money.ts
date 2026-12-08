"use client";

import useSWR from "swr";
import type { CurrencyCode, UiPrefs } from "@/lib/types";
import { usePrefs } from "@/lib/prefs";
import { BYN_NAME, CURRENCIES, isCurrency, type CurrencyInfo } from "@/lib/money-catalog";

export { BYN_NAME, CURRENCIES, isCurrency };
export type { CurrencyInfo };

/**
 * Показ цен в валюте посетителя. BYN — базовая: цены площадки и сделок назначаются в ней. Остальные —
 * только отображение по курсу НБ РБ (сервер тянет курс сам, /rates). Никогда не показываем «пусто»:
 * не вышло получить курс — цена остаётся в BYN.
 */

const infoOf = (code: CurrencyCode): CurrencyInfo | null => CURRENCIES.find((c) => c.code === code) ?? null;

/** Цена в базовой валюте площадки — как её писал продавец. */
export const formatByn = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("ru-RU")} BYN`);

/** Преобразованная цена: округляем по-человечески (толстые валюты — целые, мелочь — один знак). */
export function convertFormat(byn: number | null | undefined, perByn: number | undefined, info: CurrencyInfo): string {
  if (byn == null) return "—";
  const v = byn * (perByn ?? 1);
  const n = info.code === "RUB" ? Math.round(v / 10) * 10 : v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;
  const num = n.toLocaleString("ru-RU");
  return info.before ? `${info.symbol}${num}` : `${num} ${info.symbol}`;
}

export interface RatesShape {
  perByn: Record<string, number>;
  source: "nbrb" | "open";
  at: string;
}
const RATES_KEY = "/rates";

/** Один общий запрос курса на страницу: SWR делит кэш между всеми ценами. */
export function useRates() {
  const { data } = useSWR<RatesShape | null>(RATES_KEY, {
    revalidateOnFocus: false,
    revalidateIfStale: true,
    dedupingInterval: 3_600_000,
    refreshInterval: 3_600_000,
  });
  return data ?? null;
}

export interface Money {
  /** Код валюты отображения. */
  currency: CurrencyCode;
  /** Валюта отличается от базовой и курс на неё получен. */
  converted: boolean;
  /** Отформатированная цена (с символом валюты; курс не пришёл — в BYN). */
  format: (byn: number | null | undefined) => string;
  /** Эквивалент в BYN мелким текстом — там, где человек вводит сумму сам. */
  hint: (byn: number | null | undefined) => string | null;
  /** Когда курсы выставлены («Курс НБ РБ на 08.12, 18:00»), для подписи в настройках. */
  ratesNote: string | null;
}

/** Хук показа цен: выбор валюты пользователя + курс. */
export function useMoney(overrides?: UiPrefs): Money {
  const { prefs } = usePrefs();
  const rates = useRates();
  const currency = isCurrency(overrides?.currency) ? overrides!.currency! : isCurrency(prefs.currency) ? prefs.currency : "BYN";
  const info = infoOf(currency);
  const rate = info && rates ? rates.perByn[currency] : undefined;
  const converted = currency !== "BYN" && info != null && Number.isFinite(rate as number);
  const format = (byn: number | null | undefined) => {
    if (byn == null) return "—";
    if (!converted || !info) return formatByn(byn);
    return convertFormat(byn, rate, info);
  };
  const hint = (byn: number | null | undefined) => (byn != null && converted ? `≈ ${formatByn(byn)}` : null);
  const ratesNote = rates
    ? `Курс ${rates.source === "nbrb" ? "НБ РБ" : "ЕЦБ"} на ${new Date(rates.at).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
    : null;
  return { currency, converted, format, hint, ratesNote };
}
