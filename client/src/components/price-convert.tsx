"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { usePrefs } from "@/lib/prefs";
import { CURRENCIES, isCurrency } from "@/lib/money-catalog";
import { convertFormat, formatByn, useRates } from "@/lib/money";
import type { CurrencyCode } from "@/lib/types";

/**
 * The price tag with a currency peek: hover (desktop) or tap (phones) and the tag swings on its thread while
 * small tags with the price in other currencies fan out beside it. The main tag is already in the visitor's chosen
 * currency (lib/money.ts); the fan shows the rest — базовая BYN всегда первая, курс — НБ РБ (/rates).
 */
export function PriceConvert({ byn, children, className }: { byn: number | null; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [swing, setSwing] = useState(0);
  const box = useRef<HTMLSpanElement>(null);
  const { prefs } = usePrefs();
  const rates = useRates();
  const currency: CurrencyCode = isCurrency(prefs.currency) ? prefs.currency : "BYN";
  // Which extra currencies the peek shows: dollars and roubles by default (what most visitors think in besides BYN),
  // every currency for the curious, nothing for the minimalists (the peek then does not open at all).
  const peek = prefs.pricePeek ?? "dollars_rubles";
  const show = (v: boolean) => {
    if (v && !open) setSwing((n) => n + 1);
    setOpen(v);
  };

  // A tap elsewhere closes it on phones.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (!byn || peek === "none") return <span className={className}>{children}</span>;
  // Валюты веера: доллар и российский рубль (порядок фиксирован), либо все, — кроме выбранной основной.
  const wanted: CurrencyCode[] =
    peek === "all"
      ? ["BYN", ...CURRENCIES.map((c) => c.code)]
      : ["BYN", "USD", "RUB"];
  const others: CurrencyCode[] = wanted.filter((c) => c !== currency);
  const rows = others
    .map((code) =>
      code === "BYN"
        ? formatByn(byn)
        : (() => {
            const info = CURRENCIES.find((c) => c.code === code)!;
            const rate = rates?.perByn[code];
            return Number.isFinite(rate as number) ? convertFormat(byn, rate, info) : null;
          })(),
    )
    .filter((v): v is string => v != null);
  if (!rows.length) return <span className={className}>{children}</span>;

  return (
    <span ref={box} className={clsx("relative inline-flex items-center", className)} onMouseEnter={() => matchMedia("(hover: hover)").matches && show(true)} onMouseLeave={() => matchMedia("(hover: hover)").matches && setOpen(false)}>
      <button type="button" aria-expanded={open} aria-label="Цена в других валютах" onClick={() => show(!open)} className="cursor-pointer text-left">
        <span key={swing} className={clsx("inline-block origin-left", swing > 0 && "tag-swing")}>
          {children}
        </span>
      </button>
      <span role="status" aria-live="polite" className={clsx(
          // Always beside the tag, never over the text under it. Up to tablets (a phone, or the narrow price column of a
          // tablet) there is little room to the right, so the tags stack two over one, about as tall as the price
          // itself; only wide screens fan them out in a row. A row there once ran past the screen edge at 768px.
          // On paper, so a struck-out old price beside the tag doesn't show through the gaps.
          "bg-washi pointer-events-none absolute left-full top-1/2 z-10 ml-1.5 grid -translate-y-1/2 grid-cols-[auto_auto] items-center gap-1 rounded-lg p-1 transition-opacity duration-200 sm:ml-2 lg:flex lg:gap-1.5",
          !open && "invisible opacity-0",
        )}>
        {rows.map((r, i) => (
          <span
            key={r}
            className={clsx(
              "whitespace-nowrap rounded-md bg-kraft px-1.5 py-0.5 text-center text-[12px] font-semibold tabular text-kraft-ink shadow-[0_2px_6px_-2px_rgb(0_0_0/0.25)] transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.34,1.4,0.64,1)] sm:px-2 sm:py-1 sm:text-[13px]",
              // Rubles are the longest: stacked, they take the whole second row.
              i === rows.length - 1 && rows.length === 3 && "col-span-2 lg:col-span-1",
              open ? "translate-x-0 rotate-0 opacity-100" : "-translate-x-3 -rotate-6 opacity-0",
            )}
            style={{ transitionDelay: open ? `${i * 60}ms` : "0ms" }}
          >
            {r}
          </span>
        ))}
      </span>
    </span>
  );
}
