"use client";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { readConsent, subscribeConsent } from "@/lib/analytics";
import { itemIdFrom } from "@/lib/item-path";

type Visit = { id: string; time: number; found?: boolean; opened?: string; results: number };
const recent = new Map<string, Visit>();
const allowed = () => readConsent() === "all";
function send(visit: Visit, term: string, market: string) {
  if (!allowed()) return;
  void fetch("/api/demand/visit", {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: visit.id,
      term,
      market,
      results: visit.results,
      opened: visit.opened,
      found: visit.found,
    }),
  }).catch(() => {});
}
export function DemandResults({
  term,
  market = "brands",
  total,
  children,
}: {
  term: string;
  market?: string;
  total: number;
  children?: ReactNode;
}) {
  const consent = useSyncExternalStore(subscribeConsent, allowed, () => false);
  const key = market + "|" + term.toLowerCase().trim();
  const [answer, setAnswer] = useState<boolean | undefined>(() => recent.get(key)?.found);
  useEffect(() => {
    if (!consent || !term || !crypto.randomUUID) return;
    const now = Date.now();
    for (const [k, v] of recent) if (now - v.time > 1800000) recent.delete(k);
    if (recent.has(key)) return;
    const visit = { id: crypto.randomUUID(), time: now, results: total };
    recent.set(key, visit);
    send(visit, term, market);
  }, [consent, key, term, market, total]);
  function click(target: EventTarget) {
    const path = target instanceof Element ? target.closest("a")?.getAttribute("href") : null;
    const id = path?.match(/^\/item\/([^/?#]+)$/)?.[1];
    const visit = recent.get(key);
    const opened = id && itemIdFrom(id);
    if (visit && opened && !visit.opened && total && allowed()) {
      visit.opened = opened;
      send(visit, term, market);
    }
  }
  return (
    <>
      {consent && term && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-ink-2">
          Нашли то, что искали?
          {[true, false].map((value) => (
            <button
              type="button"
              key={String(value)}
              aria-pressed={answer === value}
              className="rounded-full border border-line px-3 py-1.5 aria-pressed:bg-indigo aria-pressed:text-paper"
              onClick={() => {
                const visit = recent.get(key);
                if (visit) {
                  visit.found = value;
                  setAnswer(value);
                  send(visit, term, market);
                }
              }}
            >
              {value ? "Да" : "Нет"}
            </button>
          ))}
        </div>
      )}
      <div
        className="contents"
        onClickCapture={(e) => click(e.target)}
        onAuxClickCapture={(e) => {
          if (e.button === 1) click(e.target);
        }}
      >
        {children}
      </div>
    </>
  );
}
