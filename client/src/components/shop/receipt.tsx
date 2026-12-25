import clsx from "clsx";
import { useMemo } from "react";

/** Geometry of the torn edges: W×H cap, teeth T of depth A (unit space, stretched by preserveAspectRatio). */
const TW = 160;
const TH = 12;
const TOOTH = 4;
const TEETH = 24;
/** Top cap: straight top seam, fine zigzag bottom edge. The bottom cap is the same path flipped. */
const CAP = (() => {
  const p = TW / TEETH;
  let d = `M0 0 H${TW} V${TH - TOOTH}`;
  for (let k = 0; k < TEETH; k++) d += ` L${TW - p * k - p / 2} ${TH} L${TW - p * (k + 1)} ${TH - TOOTH}`;
  return d + " Z";
})();

/** The receipt's paper: a hair of grey, cooler than the page's warm cream — the thermal-print look. */
const PAPER = "#ececea";
const INK = "#3a3a38";
const FAINT = "rgb(58 58 56 / 0.34)";
const EDGE = "rgb(0 0 0 / 0.10)";

/**
 * A cash-register receipt (レシート): pale grey thermal paper, ribbed torn edges, printed items and a barcode.
 * One paper runs from the shop's header through the item lines to the total and the barcode; the whole footer —
 * from the header to the tear — is the «Купить всё» button, the lines above stay readable text.
 */
export function Receipt({
  lines,
  footerLines,
  sum,
  note,
  buyLabel = "Купить всё",
  onBuy,
  busy,
  /** Bare minimum: no header, no positions, no barcode — a floating bar on a phone. */
  compact,
  className,
}: {
  /**
   * Position lines. A seller line carries only `name` (no `price`); the following `indent` lines are their items —
   * stepped right, with the price strictly opposite the item.
   */
  lines: Array<{ name: React.ReactNode; price?: React.ReactNode; indent?: boolean }>;
  /** Lines of the totals block (POSITIONS, DISCOUNT…); rendered above the sum line. */
  footerLines?: Array<{ name: React.ReactNode; price: React.ReactNode }>;
  /** The big sum under the totals: «4 500 BYN», «от 3 200 BYN» или «Цена по запросу». */
  sum: string;
  /** Small caps line under the sum (thing count); doubles as the barcode row's label. */
  note?: string;
  /** When set, the whole bottom block (totals + sum + note + barcode) is the buy button. */
  buyLabel?: string;
  onBuy?: () => void;
  busy?: boolean;
  compact?: boolean;
  className?: string;
}) {
  /** One timestamp for the whole check: the register line, the footer year — stable through a single print. */
  const now = useMemo(() => new Date(), []);
  const year = now.getFullYear();
  const totals = (
    <>
      {footerLines?.map((f, i) => (
        <span key={i} className="relative flex items-baseline justify-between gap-3 px-5 pb-0.5 text-[12px] opacity-75">
          <span className="uppercase tracking-[0.08em]">{f.name}</span>
          <span className="tabular shrink-0 font-semibold">{f.price}</span>
        </span>
      ))}
      <span className="relative flex items-baseline justify-between gap-3 px-5 pb-2 pt-1.5">
        <span className="text-[15px] font-semibold tracking-tight">{busy ? "Отправляем…" : buyLabel}</span>
        <span className="tabular text-right text-[21px] font-bold leading-tight">{sum}</span>
      </span>
      {note && !compact && (
        <>
          <span aria-hidden className="mx-5 block border-t border-dashed" style={{ borderColor: FAINT }} />
          {/* Footer line: the payment term, and a fake order number like real receipts stamp. */}
          <span className="relative flex items-center justify-between gap-3 px-5 pb-1.5 pt-1.5 text-[10px] font-medium uppercase tracking-[0.16em] opacity-70">
            <span>{note}</span>
            <span aria-hidden className="tabular">ЗАКАЗ №{String(year * 1000 + (now.getMonth() + 1) * 40 + now.getDate()).slice(-6)}</span>
          </span>
        </>
      )}
      {/* Barcode: random-looking but deterministic strokes, printed a bit lightly; below it the thank-you line. */}
      {!compact && (
        <>
          <span aria-hidden className="relative mx-auto mb-1.5 flex h-5 items-stretch justify-center gap-[2px] opacity-55">
            {[3, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3, 2, 2, 1, 1].map((w, i) => (
              <span key={i} style={{ width: w, background: i % 2 ? "transparent" : INK }} />
            ))}
          </span>
          <p aria-hidden className="relative pb-3 text-center text-[9px] uppercase tracking-[0.2em] opacity-50">ichiba.by · 買物籠</p>
        </>
      )}
    </>
  );

  return (
    <div className={clsx("relative", className)}>
      {/* Лёгкий наклон бумаги: чек лежит на столе не по линейке, origin сверху — низ качается, верх на месте. */}
      <div className={clsx("drop-shadow-[0_12px_28px_rgb(28_26_23/0.16)]", compact ? "rotate-[0.6deg]" : "rotate-[1.1deg]")}>
        {/* Top ribbed edge. */}
        <svg viewBox={`0 0 ${TW} ${TH}`} preserveAspectRatio="none" className="block h-[9px] w-full" aria-hidden>
          <path d={CAP} fill={PAPER} />
        </svg>

        {/* The body: everything between the tears. */}
        <div className="relative -mt-px -mb-px overflow-hidden" style={{ background: PAPER, color: INK, boxShadow: `inset 1px 0 0 ${EDGE}, inset -1px 0 0 ${EDGE}` }}>
          {compact ? (
            /* Компакт: строка «к оплате» настоящего чека — подпись с пунктиром-заполнителем и сумма справа.
               Вся бумага — кнопка. */
            <button
              type="button"
              onClick={onBuy}
              disabled={busy}
              aria-label={`${buyLabel} · ${sum}`}
              className="block w-full text-left transition-transform duration-200 motion-reduce:transition-none active:scale-[0.99] disabled:cursor-default"
            >
              <span className="relative flex items-end justify-between gap-3 px-5 pb-3 pt-3">
                <span className="min-w-0 text-left">
                  <span className="block font-display text-[16px] font-bold leading-tight tracking-tight">{busy ? "Отправляем…" : buyLabel}</span>
                  {note && <span className="mt-0.5 block text-[9px] font-medium uppercase tracking-[0.18em] opacity-60">{note}</span>}
                </span>
                <span aria-hidden className="mb-1.5 min-w-4 flex-1 border-b border-dotted" style={{ borderColor: FAINT }} />
                <span className="tabular shrink-0 text-right text-[20px] font-bold leading-none">{sum}</span>
              </span>
            </button>
          ) : (
            <>
              {/* The shop's header: the crest stamped sideways and the trading name in display type. */}
              <div className="relative px-5 pb-2 pt-4 text-center">
                <span aria-hidden className="absolute -left-1 top-2 -rotate-90 font-brush text-4xl leading-none opacity-[0.10]">
                  市場
                </span>
                <p className="font-display text-[15px] font-bold uppercase tracking-[0.3em]">Ichiba</p>
                <p className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.22em] opacity-55">マーケット · минск</p>
                {/* Register line: the date and terminal stamp a real receipt prints under its name. */}
                <p className="mt-1.5 tabular text-[9px] uppercase tracking-[0.18em] opacity-50">
                  {new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" }).format(now)} · {new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" }).format(now)} · КАССА №1
                </p>
                {/* The cashier line receipts love printing. */}
                <p className="mt-1 text-[9px] uppercase tracking-[0.14em] opacity-50">Спасибо, что выбираете нас!</p>
              </div>
              <span aria-hidden className="mx-5 block border-t border-dashed" style={{ borderColor: FAINT }} />

              {/* Positions: a seller's line (bold, no price), then their items stepped right, price against the item. */}
              <div className="py-2">
                {lines.map((l, i) => (
                  <div
                    key={i}
                    className={clsx("flex items-baseline justify-between gap-3 px-5 text-[13px]", l.indent ? "py-0.5 pl-9 pr-5 opacity-90" : "py-1 font-semibold")}
                  >
                    <span className="min-w-0 truncate">{l.name}</span>
                    {l.price != null && <span className="tabular shrink-0 text-[12px] font-normal opacity-80">{l.price}</span>}
                  </div>
                ))}
                {lines.length === 0 && <p className="px-5 py-2 text-[12px] opacity-60">Позиций нет</p>}
              </div>

              {/* Totals and, wrapped in a button, the buy block down to the barcode. */}
              {onBuy ? (
                <button type="button" onClick={onBuy} disabled={busy} aria-label={`${buyLabel} · ${sum}`} className="block w-full text-left transition-transform duration-200 motion-reduce:transition-none hover:opacity-95 active:scale-[0.99] disabled:cursor-default">
                  {totals}
                </button>
              ) : (
                totals
              )}
            </>
          )}
        </div>

        {/* Bottom ribbed edge (the same teeth, flipped). */}
        <svg viewBox={`0 0 ${TW} ${TH}`} preserveAspectRatio="none" className="block h-[9px] w-full rotate-180" aria-hidden>
          <path d={CAP} fill={PAPER} />
        </svg>
      </div>
    </div>
  );
}
