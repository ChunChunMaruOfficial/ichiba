"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { Deal } from "@/lib/types";
import { useToast } from "@/components/toast";

type Proposal = { token: string; action: "ACCEPT" | "DECLINE"; delay: number };

export function DealDecision({ requestId, threadId, messageId, onChange }: {
  requestId: string;
  threadId: string;
  messageId: string;
  onChange: (updated?: Deal) => void;
}) {
  const toast = useToast();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [seconds, setSeconds] = useState(15);
  const [applying, setApplying] = useState(false);
  const stop = useRef<() => void>(() => {});
  const changed = useEffectEvent((updated?: Deal) => onChange(updated));
  const notify = useEffectEvent((message: string) => toast(message));
  const path = "/requests/" + requestId + "/chat-decision";

  useEffect(() => {
    if (document.hidden) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setInterval> | undefined;
    let pending: Proposal | null = null;
    let submitted = false;
    const cancel = () => {
      if (submitted || signal.aborted) return;
      controller.abort();
      clearInterval(timer);
      if (pending) void api(path + "/cancel", { body: { token: pending.token } }).catch(() => {});
      setProposal(null);
    };
    stop.current = cancel;
    const hide = () => { if (document.hidden) cancel(); };
    const input = document.getElementById("chat-input");
    input?.addEventListener("input", cancel);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", cancel);
    const blocked = () => document.hidden || !!document.querySelector('[role="dialog"], [role="menu"]') ||
      !!(input as HTMLTextAreaElement | null)?.value.trim();
    // Only an actively viewed seller conversation drives the timer. No background job
    // can apply a decision after leaving the page, closing the tab or typing a correction.
    const start = setTimeout(async () => {
      if (blocked()) return;
      const result = await api<{ decision: Proposal | null }>(path, { body: { threadId, messageId }, signal }).catch(() => null);
      if (signal.aborted || !result?.decision) return;
      pending = result.decision;
      if (blocked()) return cancel();
      const { token, action, delay } = pending;
      setProposal(pending);
      const end = Date.now() + delay;
      timer = setInterval(async () => {
        if (blocked() || Date.now() > end + 1500) return cancel();
        const left = Math.ceil((end - Date.now()) / 1000);
        if (left > 0) return setSeconds(left);
        clearInterval(timer);
        submitted = true;
        setApplying(true);
        try {
          const updated = await api<Deal>(path + "/apply", { body: { token } });
          changed(updated);
          notify(action === "ACCEPT" ? "Заказ принят по вашему ответу" : "Запрос отклонён по вашему ответу");
        } catch {
          changed();
          notify("Проверьте статус заказа в деталях сделки");
        } finally {
          setProposal(null);
        }
      }, 250);
    }, 450);
    return () => {
      clearTimeout(start);
      cancel();
      input?.removeEventListener("input", cancel);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", cancel);
    };
  }, [messageId, path, threadId]);

  if (!proposal) return null;
  const accept = proposal.action === "ACCEPT";
  return (
    <div className="flex shrink-0 items-center gap-2 border-t border-line bg-surface px-3 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <p role="status" className="font-semibold">
          {applying ? "Обновляем сделку…" : accept ? "ИИ примет заказ и поставит бронь" : "ИИ отклонит запрос"}
        </p>
        {!applying && <p className="text-xs text-ink-2">
          Через <span className="tabular-nums">{seconds}</span> с · <Link href="/settings#chat-decisions" className="underline">Настроить</Link>
        </p>}
      </div>
      {!applying && <button type="button" onClick={() => stop.current()} className="min-h-11 rounded-full border border-line-strong px-4 font-semibold text-indigo">Отменить</button>}
    </div>
  );
}
