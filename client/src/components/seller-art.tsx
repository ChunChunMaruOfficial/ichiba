import { useId, useState } from "react";
import type { StatsOverview } from "@/lib/types";
import layout from "./seller-layout.module.css";

function MarkFrame({ children }: { children: React.ReactNode }) {
  return (
    <svg aria-hidden viewBox="0 0 76 64" fill="none" stroke="var(--indigo)" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
      <circle cx="50" cy="23" r="19" fill="var(--shu)" stroke="none" opacity=".86" />
      {children}
    </svg>
  );
}

export function MetricMark({ metric }: { metric: "views" | "favorites" | "carts" | "contacts" | "requests" | "sales" }) {
  if (metric === "requests") return <LedgerMark index={0} />;
  if (metric === "sales") return <LedgerMark index={1} />;
  return (
    <MarkFrame>
      <g transform="rotate(-8 36 34)" fill="var(--surface)">
        {metric === "views" ? <>
          <path d="M5 34Q35-4 67 34Q35 72 5 34Z" />
          <circle cx="36" cy="34" r="14" fill="var(--paper)" />
          <circle cx="36" cy="34" r="7" fill="var(--indigo)" />
          <circle cx="39" cy="31" r="2.5" stroke="none" />
          <path d="M36 9V4M21 13l-3-5M51 13l3-5" />
        </> : metric === "favorites" ? <>
          <path d="M36 57C28 51 8 37 8 24C8 9 26 5 36 19C46 5 64 9 64 24C64 37 44 51 36 57Z" />
          <path d="M36 48C29 43 16 32 16 24C16 16 27 13 36 29C45 13 56 16 56 24C56 32 43 43 36 48Z" fill="var(--shu)" stroke="none" />
          <path d="M20 25q0-4 4-4" stroke="var(--surface)" />
        </> : metric === "carts" ? <>
          <path d="M18 21h47l-7 22H24Z" />
          <path d="M6 11h9l10 36h33M31 27l2 10m9-10v10m11-10-2 10M20 32h41" fill="none" />
          <circle cx="30" cy="53" r="4" /><circle cx="53" cy="53" r="4" />
        </> : <>
          <path d="M26 24h39v24H55l3 9-14-9H26Z" fill="var(--paper)" />
          <path d="M8 11h45v30H29L14 51l3-10H8Z" />
          <path d="M17 21h27M17 28h18" />
          <circle cx="44" cy="31" r="4" fill="var(--shu)" stroke="none" />
        </>}
      </g>
    </MarkFrame>
  );
}

export function LedgerMark({ index }: { index: number }) {
  return (
    <MarkFrame>
      {index === 0 ? <g transform="rotate(-10 36 38)">
        <path fill="var(--surface)" d="M10 26 36 9l26 17v28H10Z" />
        <path fill="var(--paper)" d="M17 37V15h38v22L36 47Z" />
        <path d="M24 22h23M24 27h17" />
        <path fill="var(--surface)" d="m10 26 26 17 26-17v28H10Z" />
        <path d="m10 54 21-14m31 14L41 40" />
        <circle cx="36" cy="41" r="5.5" fill="var(--shu)" stroke="var(--surface)" />
      </g> : index === 1 ? <g>
        <path d="m11 23 25-10 26 10v25L36 59 11 48Z" fill="var(--surface)" />
        <path d="m11 23 25 11 26-11M36 34v25M23 18l27 10v25M49 18 23 28v25" />
        <path d="M37 22C17 22 23 5 30 11q5 4 7 11 3-17 10-11c5 5-4 11-10 11Z" fill="var(--surface)" />
        <path d="m15 40 5 2m-5 2 5 2" />
      </g> : <g transform="rotate(-9 36 34)">
        <path fill="var(--paper)" d="m14 32 25-17 19 6 2 19-25 17Z" />
        <path fill="var(--surface)" d="m10 35 27-23 18 2 3 18-27 25Z" />
        <circle cx="46" cy="23" r="3.5" />
        <path d="M46 23C57-3 75 7 62 18L48 23M22 35l10 10m-5-14 10 10" />
      </g>}
    </MarkFrame>
  );
}

export function Merchant({ className }: { className?: string }) {
  return (
    <svg className={className ?? layout.woodcut} aria-hidden viewBox="0 0 200 108" fill="none" preserveAspectRatio="xMidYMax meet">
      <circle cx="106" cy="58" r="46" fill="#ec6555" />
      <path d="M20 63h46m-31-5h19m86-20h48m-33-6h18M13 97h174" stroke="#f5ead4" strokeWidth="1.6" strokeLinecap="round" />
      <g fill="#122642">
        <circle cx="107" cy="19" r="12" />
        <path d="M76 56q-6-36 25-36 31 0 29 35l-10 11H85Z" />
      </g>
      <path d="m85 19 45 6" stroke="#f5ead4" strokeWidth="2" />
      <circle cx="130" cy="25" r="3.5" fill="#e9c384" />
      <path d="M84 41q12-2 20-12 4 11 13 15v8q-1 13-16 15-17-2-17-17Z" fill="#f5ead4" />
      <path d="M89 47q3-3 6 0m8 0q3-3 6 0m-13 9q3 3 6 0" stroke="#152943" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M57 96q5-25 34-33l10 10 11-11q28 5 34 34Z" fill="#7692ae" />
      <path d="m89 64 12 14 13-15m-13 15L85 96" stroke="#f5ead4" strokeWidth="5" />
      <path d="m76 96-2-12m54 12-2-13" stroke="#203654" strokeWidth="2" />
      <g fill="#e9c384" stroke="#203654" strokeWidth="1.8">
        {[30,55,144,167].map((x,i) => <g key={x}>
          {Array.from({ length: [3,5,4,2][i] }, (_,j) =>
            <rect key={j} x={x-12} y={91-j*6} width="25" height="6" rx="2" />)}
        </g>)}
        <circle cx="125" cy="83" r="13" />
        <path d="M121 79h8v8h-8z" fill="#203654" />
      </g>
      <path d="M114 84q-7 1-4 7l9 5q7-4 3-8Z" fill="#f5ead4" />
    </svg>
  );
}

export function ViewsChart({ series, total }: { series: StatsOverview["series"]; total: number }) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...series.map(d => d.views));
  const selected = active === null ? null : series[active];
  const points = series.map((d, i) => ({ x: (i + .5) * 100 / series.length, y: 93 - 84 * d.views / max }));
  const line = points.map(({ x, y }) => `${x},${y}`).join(" ");
  return (
    <div className={layout.chart} onMouseLeave={() => setActive(null)}>
      <p className="flex justify-between text-sm text-ink-2">
        Просмотры{selected && " · " + new Date(selected.day + "T12:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}
        <b className="text-ink">{(selected?.views ?? total).toLocaleString("ru-RU")}</b>
      </p>
      {points.length > 0 && <div className={layout.plot}>
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#c7e0ef" stopOpacity=".45" /><stop offset="1" stopColor="#c7e0ef" stopOpacity="0" />
          </linearGradient></defs>
          <path d="M0 10H100M0 50H100M0 90H100" stroke="currentColor" opacity=".22" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          <polygon fill={`url(#${id})`} points={`${points[0].x},100 ${line} ${points[points.length-1].x},100`} />
          <polyline points={line} stroke="#f4efe6" strokeWidth="2" strokeLinejoin="round" fill="none" vectorEffect="non-scaling-stroke" />
        </svg>
        {series.map((d,i) => {
          const label = new Date(d.day + "T12:00:00").toLocaleDateString("ru-RU", { weekday: "short" });
          return <button key={d.day} type="button" aria-label={`${label}, просмотров ${d.views}`}
            onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
            onClick={() => setActive(i)}>
            <span style={{ top: `${points[i].y}%` }} />
            <small>{label}</small>
          </button>;
        })}
      </div>}
    </div>
  );
}

export function BuyerRating() {
  return (
    <svg aria-hidden viewBox="0 0 164 120" fill="none" className="h-28 w-[46%] max-w-44">
      <circle cx="83" cy="60" r="51" fill="#ec6555" />
      <path d="M4 68h38M14 62h16m86-25h42m-27-6h15M9 108h146" stroke="#f5ead4" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M46 74Q56 62 54 45C51 6 110 1 112 43Q112 65 119 73Q85 87 46 74" fill="#122642" />
      <path d="M34 107Q39 76 71 68h22q31 7 37 39" fill="#86a3bf" />
      <path d="m69 68 13 14 14-14" stroke="#f5ead4" strokeWidth="5" />
      <path d="M62 45q14-3 20-15 5 10 20 15v7q0 17-20 19-20-2-20-19Z" fill="#f5ead4" />
      <path d="M68 50q4-5 8 0m11 0q4-5 8 0m-17 9q4 4 8 0" stroke="#132943" strokeWidth="2" strokeLinecap="round" />
      <path d="m54 36 10-9m-6 13 10-9" stroke="#efc37d" strokeWidth="2.5" strokeLinecap="round" />
      <path d="m82 69 8 15 17 2-12 12 3 16-16-8-16 8 3-16-12-12 17-2Z" fill="#f5ca7e" stroke="#192f50" strokeWidth="2" strokeLinejoin="round" />
      <path d="M48 107q4-12 17-16c8-3 10 6 4 10l-9 6m56 0q-4-12-17-16c-8-3-10 6-4 10l9 6" fill="#f5ead4" />
      <path d="M34 25q1 10 9 11-8 1-9 11-1-10-9-11 8-1 9-11m96 28q1 12 11 13-10 1-11 13-1-12-11-13 10-1 11-13" fill="#f5ca7e" />
    </svg>
  );
}
