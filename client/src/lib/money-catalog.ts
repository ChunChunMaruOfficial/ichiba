import type { CurrencyCode } from "@/lib/types";

/**
 * Каталог валют отображения цен. Живёт отдельно (без импортов), чтобы его читали и prefs, и форматтер денег:
 * ни одного цикла импортов.
 */

export interface CurrencyInfo {
  code: Exclude<CurrencyCode, "BYN">;
  /** Символ и как его ставить: до числа ($1 200) или после (1 200 ₽). */
  symbol: string;
  before: boolean;
  /** Русское название для селектора настроек. */
  name: string;
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: "USD", symbol: "$", before: true, name: "Доллар США" },
  { code: "EUR", symbol: "€", before: true, name: "Евро" },
  { code: "RUB", symbol: "₽", before: false, name: "Российский рубль" },
  { code: "PLN", symbol: "zł", before: false, name: "Польский злотый" },
  { code: "UAH", symbol: "₴", before: true, name: "Украинская гривна" },
  { code: "GBP", symbol: "£", before: true, name: "Фунт стерлингов" },
  { code: "CNY", symbol: "¥", before: true, name: "Китайский юань" },
  { code: "KZT", symbol: "₸", before: false, name: "Казахстанский тенге" },
];
export const BYN_NAME = "Белорусский рубль (базовая)";

export const isCurrency = (v: unknown): v is CurrencyCode => v === "BYN" || CURRENCIES.some((c) => c.code === v);
