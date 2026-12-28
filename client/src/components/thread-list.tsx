"use client";

import { ThreadCover, threadTitle } from "@/components/chat/thread-cover";
import clsx from "clsx";
import Link from "next/link";
import useSWR, { useSWRConfig } from "swr";
import { useState } from "react";
import { api } from "@/lib/api";
import { useToast } from "./toast";
import { SwipeThread } from "./chat/swipe-thread";
import { chatOrderLabel, timeAgo } from "@/lib/labels";
import { usePrefs } from "@/lib/prefs";
import type { AssistantSummary, ThreadSummary } from "@/lib/types";
import { IconPushpin } from "./chat/icons";
import { useSession } from "./session";
import { Button, Modal, IconCheckCircle, IconTruck, IconWallet, IconX, EmptyState, ErrorState, Skeleton } from "./ui";

/** Conversations (frame 15): one per item, newest first, unread in bold. `activeId` highlights the open one. */
export function ThreadList({ activeId, compact }: { activeId?: string; compact?: boolean }) {
  const { realtime, refresh } = useSession();
  const { mutate: invalidate } = useSWRConfig();
  const toast = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [target, setTarget] = useState<ThreadSummary | null>(null);
  const [showBlocked, setShowBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  // Without a live channel the list polls for new messages.
  const { data, error, mutate } = useSWR<{ items: ThreadSummary[]; blockedUsers?: { id: string; username: string }[] }>("/threads", { refreshInterval: realtime === "live" ? 60_000 : 15_000 });
  const assistant = useSWR<AssistantSummary>("/assistant/summary", { refreshInterval: 0 });
  const { prefs } = usePrefs();
  if (error) return <ErrorState message="Не удалось загрузить сообщения" onRetry={() => mutate()} />;
  if (!data)
    return (
      <div className="flex flex-col gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 rounded-2xl" />
        ))}
      </div>
    );
  async function remove() {
    if (!target || busy) return;
    setBusy(true);
    try {
      await api(`/threads/${target.id}`, { method: "DELETE" });
      setTarget(null);
      void invalidate(`/threads/${target.id}`, undefined, { revalidate: false });
      void mutate(prev => prev && { ...prev, items: prev.items.filter(t => t.id !== target.id) });
      void refresh();
    } catch {
      toast("Не удалось удалить чат. Попробуйте ещё раз", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }
  // The assistant's chat is one of the rows: on top while pinned, by the time of its last message otherwise.
  const at = assistant.data ? new Date(assistant.data.lastMessageAt).getTime() : 0;
  const before = prefs.assistantPinned ? 0 : data.items.filter((t) => t.pinned || new Date(t.lastMessageAt).getTime() > at).length;
  const row = (
    <li key="ichiba">
      <AssistantRow summary={assistant.data} active={activeId === ASSISTANT_ID} pinned={prefs.assistantPinned} />
    </li>
  );
  return (
    <>
    <ul className="flex flex-col divide-y divide-line" onTouchStart={e => {
      if (open && (e.target as HTMLElement).closest("li")?.dataset.thread !== open) setOpen(null);
    }}>
      {before === 0 && row}
      {data.items.length === 0 && !compact && (
        <li>
          <EmptyState title="Переписок пока нет" hint="Нажмите «Задать вопрос» на странице вещи" />
        </li>
      )}
      {data.items.flatMap((t, i) => [
        <li key={t.id} data-thread={t.id} className="rise" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
          <SwipeThread open={open === t.id} onOpen={v => setOpen(v ? t.id : null)} onDelete={() => { setOpen(null); setTarget(t); }}>
          <Link
            href={`/messages/${t.id}`}
            aria-current={t.id === activeId ? "page" : undefined}
            className={clsx("flex gap-3.5 rounded-2xl px-3 py-3.5 transition-colors", t.id === activeId ? "bg-surface" : "hover:bg-surface/70")}
          >
            <ThreadCover thread={t} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className={clsx("truncate", t.unread && "font-semibold")}>
                  {t.request && <DealStatus thread={t} />}
                  {t.pinned && <IconPushpin className="mr-1 inline size-4 text-indigo" />}
                  {t.title || `${t.counterpart.displayName ? t.counterpart.displayName + " · " : ""}@${t.counterpart.username}`}
                  {!compact && <span className="ml-2 text-sm font-normal text-muted">{t.role === "buyer" ? "продавец" : "покупатель"}</span>}
                </p>
                <span className="shrink-0 text-xs text-muted">{timeAgo(t.lastMessageAt)}</span>
              </div>
              <p className="line-clamp-2 text-sm text-ink-2 [overflow-wrap:anywhere]" title={threadTitle(t)}>{threadTitle(t)}</p>
              {t.lastMessage && !t.lastMessage.orderEvent && (
                <p className={clsx("truncate text-sm", t.unread ? "font-medium text-ink" : "text-muted")}>
                  {t.lastMessage.mine && "Вы: "}{t.lastMessage.body}
                </p>
              )}
            </div>
            {/* aria-label on a bare span is ignored by screen readers: the word goes in as visually hidden text. */}
            {t.unread && (
              <span className="mt-2 size-2.5 shrink-0 rounded-full bg-danger">
                <span className="sr-only">Непрочитано</span>
              </span>
            )}
          </Link>
          </SwipeThread>
        </li>,
        before === i + 1 ? row : null,
      ])}
    </ul>
    {!!data.blockedUsers?.length && <>
      <button type="button" className="mt-4 px-3 py-2 text-sm text-muted hover:text-ink" onClick={() => setShowBlocked(true)}>
        Заблокированные собеседники · {data.blockedUsers.length}
      </button>
      <Modal open={showBlocked} onClose={() => setShowBlocked(false)} title="Заблокированные">
        {data.blockedUsers.map((u) => (
          <div key={u.id} className="flex items-center justify-between gap-3 py-2">
            <span className="truncate">@{u.username}</span>
            <Button variant="secondary" size="sm" disabled={busy} onClick={async () => {
              setBusy(true);
              try {
                await api("/threads/blocks/" + u.id, { method: "DELETE" });
                if (data.blockedUsers?.length === 1) setShowBlocked(false);
                void mutate();
                void invalidate((key) => typeof key === "string" && key.startsWith("/threads/"));
              } catch { toast("Не удалось разблокировать", { tone: "error" }); }
              finally { setBusy(false); }
            }}>Разблокировать</Button>
          </div>
        ))}
      </Modal>
    </>}
    <Modal open={!!target} onClose={() => { if (!busy) setTarget(null); }} title="Удалить чат?">
      <p className="break-words text-sm text-ink-2">Переписка с @{target?.counterpart.username} исчезнет только у вас. У собеседника она останется.</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={() => setTarget(null)}>Отмена</Button>
        <Button variant="danger" loading={busy} onClick={remove}>Удалить у себя</Button>
      </div>
    </Modal>
    </>
  );
}

/** The segment of /messages/ichiba, as the layout passes it for the open chat. */
export const ASSISTANT_ID = "ichiba";

/** The assistant's seal: 市 of 市場, «ichiba». */
export function AssistantSeal({ className }: { className?: string }) {
  return (
    <span aria-hidden className={clsx("grid shrink-0 place-items-center rounded-xl bg-shu font-brush leading-none text-on-shu", className)}>
      市
    </span>
  );
}

function AssistantRow({ summary, active, pinned }: { summary?: AssistantSummary; active: boolean; pinned: boolean }) {
  const unread = !!summary?.unread && !active;
  return (
    <Link href="/messages/ichiba" aria-current={active ? "page" : undefined} className={clsx("flex gap-3.5 rounded-2xl px-3 py-3.5 transition-colors", active ? "bg-surface" : "hover:bg-surface/70")}>
      <AssistantSeal className="aspect-[4/5] w-14 text-3xl" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className={clsx("flex min-w-0 items-center gap-1.5", unread && "font-semibold")}>
            <span className="truncate">Ichiba</span>
            {pinned && <IconPushpin className="size-3.5 shrink-0 text-muted" />}
            {pinned && <span className="sr-only">Закреплён</span>}
          </p>
          {summary && <span className="shrink-0 text-xs text-muted">{timeAgo(summary.lastMessageAt)}</span>}
        </div>
        <p className="truncate text-sm text-ink-2">Помощник площадки</p>
        <p className={clsx("truncate text-sm", unread ? "font-medium text-ink" : "text-muted")}>
          {summary && !summary.fromBot && "Вы: "}
          {summary?.lastMessage ?? "Напишите, что сделать"}
        </p>
      </div>
      {unread && (
        <span className="mt-2 size-2.5 shrink-0 rounded-full bg-danger">
          <span className="sr-only">Непрочитано</span>
        </span>
      )}
    </Link>
  );
}

function DealStatus({ thread }: { thread: ThreadSummary }) {
  const status = thread.request!.status;
  const label = chatOrderLabel(status, thread.role, thread.request?.eripStatus);
  const done = ["COMPLETED", "RECEIVED", "ACCEPTED"].includes(status);
  const cancelled = ["DECLINED", "CANCELLED"].includes(status);
  return (
    <span role="img" title={label} aria-label={label} className={clsx("mr-1.5 inline-flex size-4 items-center justify-center align-[-2px]",
      done ? "text-ok" : status === "DISPUTED" ? "text-danger" : cancelled ? "text-muted" : "text-indigo")}>
      {done ? <IconCheckCircle className="size-4" /> :
        cancelled ? <span className="rounded-full border border-current"><IconX className="size-3.5" /></span> :
        status === "IN_TRANSIT" || status === "HANDED_OVER" ? <IconTruck className="size-4" /> :
        status === "WAITING_PAYMENT" ? <IconWallet className="size-4" /> :
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="9" />
          <path d={status === "DISPUTED" ? "M12 7v6m0 4h.01" : "M12 6v6l4 2"} />
        </svg>}
    </span>
  );
}
