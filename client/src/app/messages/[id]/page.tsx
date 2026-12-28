"use client";
import { ThreadCover, threadTitle } from "@/components/chat/thread-cover";
import { BlockedNotice, ThreadMenu } from "@/components/chat/thread-menu";
import { dealTimeline } from "@/components/chat/deal-timeline";
import { EripCard } from "@/components/erip";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { LocationPicker, LocationViewer } from "@/components/chat-location";
import { Composer, previewMedia, previewOf, type Attachment, useAttachments } from "@/components/chat/composer";
import { IconArrowDown, IconCopy, IconEdit, IconPushpin, IconReply, IconSelect, IconTrash, IconUnpin } from "@/components/chat/icons";
import { MediaViewer } from "@/components/chat/media-viewer";
import { type MenuAction, type MenuAnchor, MessageMenu } from "@/components/chat/message-menu";
import { allowMotion, collapseMessages, useTimeline } from "@/components/chat/timeline";
import { MessageBubble } from "@/components/chat/message-bubble";
import { PinnedBar } from "@/components/chat/pinned-bar";
import { SellerRating } from "@/components/chat/seller-rating";
import { DealPanel } from "@/components/deal-panel";
import { RequireAuth } from "@/components/require-auth";
import {
  LIVE_DELETE_EVENT,
  LIVE_MESSAGE_EVENT,
  LIVE_PINS_EVENT,
  LIVE_READ_EVENT,
  LIVE_RISK_EVENT,
  LIVE_TYPING_EVENT,
  LIVE_UPDATE_EVENT,
  type LiveMessage,
  type LiveMessageDelete,
  type LiveMessageUpdate,
  type LiveRisk,
  useSession,
} from "@/components/session";
import { useToast } from "@/components/toast";
import { Button, EmptyState, ErrorState, IconChevronLeft, IconX, Modal, Skeleton, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import type { ChatLocation, ChatMedia, ChatMessage, ChatPin, ChatQuote, ChatReaction, Deal, ThreadSummary } from "@/lib/types";

/** Deal states in which contacts in chat go through (the same list as the server's). */
const CONTACTS_OPEN = ["WAITING_HANDOVER", "HANDED_OVER", "IN_TRANSIT", "RECEIVED", "DISPUTED"];

type ThreadData = { thread: ThreadSummary; messages: ChatMessage[]; hasMore: boolean; pins?: ChatPin[] };

const EDIT_WINDOW_MS = 48 * 3600_000;

export default function ThreadPage() {
  const { id } = useParams<{ id: string }>();
  // The shell and the conversation list live in messages/layout.tsx; this is the chat column only.
  return <RequireAuth reason="чтобы открыть переписку">{() => <Thread key={id} id={id} />}</RequireAuth>;
}

const CHAT_COLUMN = "chat-column relative flex min-w-0 min-h-0 flex-col lg:overflow-hidden lg:rounded-[28px] lg:border lg:border-line";

/** Placeholder for the chat column while a conversation loads: header, a few bubbles, the composer. */
function ChatSkeleton() {
  const bubbles: Array<[boolean, string]> = [
    [false, "w-2/5"],
    [true, "w-1/3"],
    [false, "w-3/5"],
    [true, "w-1/2"],
    [false, "w-1/4"],
    [true, "w-2/5"],
  ];
  return (
    <div className={CHAT_COLUMN} aria-busy="true" aria-label="Загружаем переписку">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Skeleton className="h-[55px] w-11 shrink-0 rounded-lg" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-32 rounded-full" />
          <Skeleton className="h-3.5 w-48 rounded-full" />
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-end gap-3 overflow-hidden px-3 py-4 sm:px-5">
        {bubbles.map(([mine, w], i) => (
          <Skeleton key={i} className={`h-10 rounded-2xl ${w} ${mine ? "self-end" : "self-start"}`} />
        ))}
      </div>
      <div className="border-t border-line px-3 py-3">
        <Skeleton className="h-11 rounded-full" />
      </div>
    </div>
  );
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400_000);
  if (d.toDateString() === today.toDateString()) return "Сегодня";
  if (d.toDateString() === yesterday.toDateString()) return "Вчера";
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

const byTime = (a: ChatMessage, b: ChatMessage) => a.createdAt.localeCompare(b.createdAt);

const quoteOf = (m: ChatMessage): ChatQuote => {
  const first = m.media?.[0];
  return { id: m.id, mine: m.mine, deleted: false, text: previewOf(m), kind: m.kind ?? "TEXT", thumb: first ? (first.type === "photo" ? first.urls.s : first.poster || null) : null };
};

/** One reaction per person: the same emoji again takes it back, another one replaces it. */
function toggleReaction(list: ChatReaction[] = [], emoji: string): ChatReaction[] {
  const had = list.find((r) => r.mine);
  let next = list.map((r) => (r.mine ? { ...r, mine: false, count: r.count - 1 } : r)).filter((r) => r.count > 0);
  if (had?.emoji === emoji) return next;
  const same = next.find((r) => r.emoji === emoji);
  next = same ? next.map((r) => (r.emoji === emoji ? { ...r, mine: true, count: r.count + 1 } : r)) : [...next, { emoji, count: 1, mine: true }];
  return next;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

const copyable = (m: ChatMessage) => (m.location ? `${m.location.lat.toFixed(6)}, ${m.location.lng.toFixed(6)}` : m.body);

/** A message waiting in the outbox: its text, attachments and what is already uploaded. */
interface Job {
  body: string;
  replyToId?: string;
  attachments: Attachment[];
  uploaded: (ChatMedia | null)[];
  attempt: number;
}

function Thread({ id }: { id: string }) {
  const money = useMoney();
  const { refresh, realtime } = useSession();
  // Without a live channel (e.g. no Pusher keys on Vercel) the open thread polls every 5 s.
  const { data, error, mutate } = useSWR<ThreadData>(`/threads/${encodeURIComponent(id)}`, { refreshInterval: realtime === "live" ? 0 : 5000 });
  const toast = useToast();
  const { mutate: globalMutate } = useSWRConfig();
  // The conversation list (left column) shows my last message too.
  const refreshList = useCallback(() => void globalMutate("/threads"), [globalMutate]);
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [olderMore, setOlderMore] = useState<boolean | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [outbox, setOutbox] = useState<ChatMessage[]>([]);
  const jobs = useRef(new Map<string, Job>());
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [menu, setMenu] = useState<{ m: ChatMessage; anchor: MenuAnchor; selection: string; at: number } | null>(null);
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const [pinAsk, setPinAsk] = useState<ChatMessage | null>(null);
  const [pinForAll, setPinForAll] = useState(true);
  const [deleteAsk, setDeleteAsk] = useState<string[] | null>(null);
  const [viewer, setViewer] = useState<{ media: ChatMedia[]; start: number; title: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [viewing, setViewing] = useState<{ location: ChatLocation; mine: boolean } | null>(null);
  const [typingUntil, setTypingUntil] = useState(0);
  const [atBottom, setAtBottom] = useState(true);
  const [unseen, setUnseen] = useState(0);
  const [dragging, setDragging] = useState(false);
  const lastTypingSent = useRef(0);
  const list = useRef<HTMLDivElement>(null);
  const restore = useRef<{ height: number; top: number } | null>(null);
  const attachments = useAttachments(useCallback((msg: string) => toast(msg, { tone: "error" }), [toast]));

  const thread = data?.thread;
  // The deal tied to this conversation: its status, next step and buttons live in a panel under the header.
  // Deal changes arrive as notifications, which revalidate every /requests key (session.tsx).
  const deal = useSWR<Deal>(thread?.request ? `/requests/${thread.request.id}` : null, { refreshInterval: d => d?.erip && d.status === "WAITING_HANDOVER" ? 10000 : realtime === "live" ? 0 : 15000 });
  const revalidateDeal = deal.mutate;
  useEffect(() => {
    if (thread?.request && deal.data?.status && thread.request.status !== deal.data.status) void revalidateDeal();
  }, [thread?.request, deal.data?.status, revalidateDeal]);
  const counterpart = thread?.counterpart.username ?? "";
  const pins = useMemo(() => data?.pins ?? [], [data?.pins]);
  const pinned = useMemo(() => new Set(pins.map((p) => p.messageId)), [pins]);

  /** Everything loaded from the server (older pages + latest page), oldest first. */
  const serverMessages = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const m of older) map.set(m.id, m);
    for (const m of data?.messages ?? []) map.set(m.id, m);
    return [...map.values()].sort(byTime);
  }, [older, data?.messages]);
  const messages = useMemo(() => [...serverMessages, ...outbox], [serverMessages, outbox]);

  // Screen readers: only a message that has just arrived from the other side is announced (role="log" below), not
  // the whole list on every reaction, edit, older page or own message as aria-live on the list used to do.
  const lastIncoming = useMemo(() => {
    for (let i = serverMessages.length - 1; i >= 0; i--) if (!serverMessages[i].mine) return serverMessages[i];
    return null;
  }, [serverMessages]);
  const [heard, setHeard] = useState<{ id: string | null; at: number; text: string } | null>(null);
  if (data && !heard) {
    // First load: what is already in the thread is not news.
    setHeard({ id: lastIncoming?.id ?? null, at: lastIncoming ? new Date(lastIncoming.createdAt).getTime() : 0, text: "" });
  } else if (heard && lastIncoming && lastIncoming.id !== heard.id && new Date(lastIncoming.createdAt).getTime() >= heard.at) {
    setHeard({ id: lastIncoming.id, at: new Date(lastIncoming.createdAt).getTime(), text: `@${counterpart}: ${lastIncoming.body || "вложение"}` });
  }
  const hasMore = older.length ? !!olderMore : !!data?.hasMore;
  const timeline = useMemo(() => dealTimeline(messages, deal.data, hasMore, money.format), [messages, deal.data, hasMore, money.format]);

  /** Applies a change to a message wherever it is loaded; returning null removes it. */
  const patch = useCallback(
    (fn: (m: ChatMessage) => ChatMessage | null) => {
      const apply = (arr: ChatMessage[]) => arr.map(fn).filter((m): m is ChatMessage => !!m);
      setOlder(apply);
      void mutate((d) => d && { ...d, messages: apply(d.messages) }, { revalidate: false });
    },
    [mutate],
  );
  const replaceMessage = useCallback((next: ChatMessage) => patch((m) => (m.id === next.id ? { ...m, ...next, pending: false } : m)), [patch]);
  const removeMessages = useCallback(
    async (ids: string[]) => {
      const gone = new Set(ids);
      await collapseMessages(list.current, gone);
      setMenu(current => current && gone.has(current.m.id) ? null : current);
      setSelected(current => {
        if (!current) return null;
        const remaining = new Set([...current].filter(mid => !gone.has(mid)));
        return remaining.size ? remaining : null;
      });
      patch((m) => (gone.has(m.id) ? null : m.replyTo && gone.has(m.replyTo.id) ? { ...m, replyTo: { ...m.replyTo, deleted: true, text: "Сообщение удалено", thumb: null } } : m));
      void mutate((d) => d && { ...d, pins: d.pins?.filter((p) => !gone.has(p.messageId)) }, { revalidate: false });
      setReplyTo((r) => (r && gone.has(r.id) ? null : r));
      setEditing((e) => (e && gone.has(e.id) ? null : e));
    },
    [patch, mutate],
  );

  // Opening the thread marks it read on the server; refresh the header counter.
  useEffect(() => {
    if (data) void refresh();
  }, [data?.thread.id, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live messages, edits, deletions, reactions, pins, antifraud verdicts, read receipts and "печатает…".
  useEffect(() => {
    const onMessage = (e: Event) => {
      const { threadId, message } = (e as CustomEvent<LiveMessage>).detail;
      if (threadId !== id) return;
      setTypingUntil(0);
      void mutate((d) => d && { ...d, messages: d.messages.some((x) => x.id === message.id) ? d.messages : [...d.messages, message] }, { revalidate: false });
      if (document.visibilityState === "visible") void api(`/threads/${encodeURIComponent(id)}/read`, { method: "POST" }).then(() => refresh());
    };
    const onUpdate = (e: Event) => {
      const r = (e as CustomEvent<LiveMessageUpdate>).detail;
      if (r.threadId === id) replaceMessage(r.message);
    };
    const onDelete = (e: Event) => {
      const r = (e as CustomEvent<LiveMessageDelete>).detail;
      if (r.threadId === id) void removeMessages(r.ids);
    };
    const onPins = (e: Event) => {
      if ((e as CustomEvent<{ threadId: string }>).detail.threadId === id) void mutate();
    };
    // Antifraud verdicts arrive a few seconds after the message itself.
    const onRisk = (e: Event) => {
      const r = (e as CustomEvent<LiveRisk>).detail;
      if (r.threadId === id) patch((x) => (x.id === r.messageId ? { ...x, risk: r.risk } : x));
    };
    const onRead = (e: Event) => {
      const r = (e as CustomEvent<{ threadId: string; at: string }>).detail;
      if (r.threadId === id) void mutate((d) => d && { ...d, thread: { ...d.thread, counterpartReadAt: r.at } }, { revalidate: false });
    };
    const onTyping = (e: Event) => {
      if ((e as CustomEvent<{ threadId: string }>).detail.threadId === id) setTypingUntil(Date.now() + 5000);
    };
    // Back to the tab: whatever arrived meanwhile is read now.
    const onVisible = () => document.visibilityState === "visible" && void mutate();
    const events: [string, (e: Event) => void][] = [
      [LIVE_MESSAGE_EVENT, onMessage],
      [LIVE_UPDATE_EVENT, onUpdate],
      [LIVE_DELETE_EVENT, onDelete],
      [LIVE_PINS_EVENT, onPins],
      [LIVE_RISK_EVENT, onRisk],
      [LIVE_READ_EVENT, onRead],
      [LIVE_TYPING_EVENT, onTyping],
    ];
    for (const [name, fn] of events) window.addEventListener(name, fn);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      for (const [name, fn] of events) window.removeEventListener(name, fn);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [id, mutate, refresh, patch, replaceMessage, removeMessages]);

  // Hide "печатает…" when the other side stops.
  useEffect(() => {
    if (!typingUntil) return;
    const t = setTimeout(() => setTypingUntil(0), Math.max(0, typingUntil - Date.now()));
    return () => clearTimeout(t);
  }, [typingUntil]);

  const notifyTyping = useCallback(() => {
    if (realtime !== "live" || Date.now() - lastTypingSent.current < 3000) return;
    lastTypingSent.current = Date.now();
    void api(`/threads/${encodeURIComponent(id)}/typing`, { method: "POST" }).catch(() => undefined);
  }, [realtime, id]);

  // ---------- scrolling ----------

  const scrollToBottom = useCallback((smooth = true) => {
    const el = list.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth && allowMotion() ? "smooth" : "auto" });
  }, []);

  const completed = deal.data?.status === "COMPLETED" && deal.data.role === "buyer";
  const trackScroll = useTimeline(list, !!data && !error, messages);
  // Count only actual incoming messages, never a new last id caused by deletion.
  const [latest, setLatest] = useState(lastIncoming);
  if (lastIncoming?.id !== latest?.id) {
    setLatest(lastIncoming);
    if (lastIncoming && !atBottom && (!latest || lastIncoming.createdAt >= latest.createdAt)) setUnseen(n => n + 1);
  }

  // Older page prepended: keep the view where it was.
  useLayoutEffect(() => {
    const el = list.current;
    const r = restore.current;
    if (!el || !r) return;
    restore.current = null;
    el.scrollTop = r.top + (el.scrollHeight - r.height);
  }, [older]);

  const loadOlder = useCallback(async () => {
    const first = serverMessages[0];
    if (!first || loadingOlder) return false;
    setLoadingOlder(true);
    try {
      const page = await api<ThreadData>(`/threads/${encodeURIComponent(id)}?before=${encodeURIComponent(first.createdAt)}`);
      const el = list.current;
      if (el) restore.current = { height: el.scrollHeight, top: el.scrollTop };
      setOlder((prev) => [...page.messages, ...prev]);
      setOlderMore(page.hasMore);
      return page.messages.length > 0;
    } catch {
      toast("Не удалось загрузить старые сообщения", { tone: "error" });
      return false;
    } finally {
      setLoadingOlder(false);
    }
  }, [serverMessages, loadingOlder, id, toast]);

  const onScroll = () => {
    const el = list.current;
    if (!el) return;
    const bottom = trackScroll(el);
    if (bottom !== atBottom) setAtBottom(bottom);
    if (bottom && unseen) setUnseen(0);
    if (el.scrollTop < 400 && hasMore && !loadingOlder) void loadOlder();
  };

  /** Scrolls to a message (reply quote, pinned bar), loading older pages until it's there, and flashes it. */
  const jumping = useRef(false);
  const jumpTo = useCallback(
    async (mid: string) => {
      if (jumping.current) return;
      jumping.current = true;
      try {
        const find = () => list.current?.querySelector<HTMLElement>(`[data-mid="${CSS.escape(mid)}"]`);
        let el = find();
        for (let i = 0; !el && i < 40; i++) {
          // Wait for the new page to render before looking again.
          if (!(await loadOlderRef.current())) break;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          el = find();
        }
        if (!el) return toast("Сообщение не найдено — возможно, оно удалено");
        const scroller = list.current;
        if (!scroller) return;
        const box = el.getBoundingClientRect();
        scroller.scrollTo({
          top: scroller.scrollTop + box.top - scroller.getBoundingClientRect().top - Math.max(0, (scroller.clientHeight - box.height) / 2),
          behavior: allowMotion() ? "smooth" : "auto",
        });
        el.classList.remove("msg-flash");
        void el.offsetWidth;
        el.classList.add("msg-flash");
      } finally {
        jumping.current = false;
      }
    },
    [toast],
  );
  const loadOlderRef = useRef(loadOlder);
  useEffect(() => {
    loadOlderRef.current = loadOlder;
  }, [loadOlder]);

  // ---------- sending ----------

  const run = useCallback(
    async (tempId: string) => {
      const job = jobs.current.get(tempId);
      if (!job) return;
      setOutbox((o) => o.map((m) => (m.id === tempId ? { ...m, failed: false, pending: true } : m)));
      try {
        // Uploads started when the files were attached; a retry re-uploads only what failed.
        const media = await Promise.all(
          job.attachments.map(async (a, i) => {
            if (job.uploaded[i]) return job.uploaded[i]!;
            const done = job.attempt === 0 ? a.done : a.retry();
            const res = await done;
            job.uploaded[i] = res;
            return res;
          }),
        );
        // Server thumbnails replace local previews the browser may not draw (HEIC).
        if (media.length) setOutbox((o) => o.map((x) => (x.id === tempId ? { ...x, media } : x)));
        const m = await api<ChatMessage>(`/threads/${encodeURIComponent(id)}/messages`, {
          body: {
            body: job.body,
            replyToId: job.replyToId,
            photoIds: media.filter((x) => x.type === "photo").map((x) => x.id),
            videoIds: media.filter((x) => x.type === "video").map((x) => x.id),
          },
        });
        jobs.current.delete(tempId);
        job.attachments.forEach((a) => URL.revokeObjectURL(a.preview));
        // Server copy first, then drop the outbox one: no flicker.
        await mutate((d) => d && { ...d, messages: d.messages.some((x) => x.id === m.id) ? d.messages : [...d.messages, m] }, { revalidate: false });
        setOutbox((o) => o.filter((x) => x.id !== tempId));
        refreshList();
        if (m.notice) toast(m.notice, { tone: "error" });
      } catch (e) {
        job.attempt++;
        setOutbox((o) => o.map((m) => (m.id === tempId ? { ...m, failed: true, pending: false } : m)));
        toast(e instanceof Error && e.message ? e.message : "Сообщение не отправлено — проверьте соединение", { tone: "error" });
      }
    },
    [id, mutate, toast, refreshList],
  );

  // Stable, so the memoised bubbles don't all re-render on every keystroke in the composer.
  const retry = useCallback((x: ChatMessage) => void run(x.id), [run]);

  const send = useCallback(
    (body: string, files: Attachment[]) => {
      const tempId = `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const reply = replyTo;
      jobs.current.set(tempId, { body, replyToId: reply?.id, attachments: files, uploaded: files.map(() => null), attempt: 0 });
      setOutbox((o) => [
        ...o,
        {
          id: tempId,
          kind: files.length ? "MEDIA" : "TEXT",
          body,
          mine: true,
          createdAt: new Date().toISOString(),
          pending: true,
          media: files.map(previewMedia),
          replyTo: reply ? quoteOf(reply) : null,
          progress: files.length ? 0 : undefined,
        },
      ]);
      // Upload progress of the whole album.
      if (files.length) {
        const update = () => {
          const share = files.reduce((s, a) => s + a.progressOf(), 0) / files.length;
          setOutbox((o) => o.map((m) => (m.id === tempId ? { ...m, progress: share } : m)));
        };
        files.forEach((a) => a.listen(update));
        update();
      }
      setReplyTo(null);
      void run(tempId);
    },
    [replyTo, run],
  );

  const sendLocation = async (location: ChatLocation) => {
    setPicking(false);
    const reply = replyTo;
    setReplyTo(null);
    const tempId = `tmp-${Date.now()}`;
    setOutbox((o) => [...o, { id: tempId, kind: "LOCATION", body: "📍 Местоположение", mine: true, createdAt: new Date().toISOString(), pending: true, location, replyTo: reply ? quoteOf(reply) : null }]);
    try {
      const m = await api<ChatMessage>(`/threads/${encodeURIComponent(id)}/location`, { body: { ...location, replyToId: reply?.id } });
      await mutate((d) => d && { ...d, messages: d.messages.some((x) => x.id === m.id) ? d.messages : [...d.messages, m] }, { revalidate: false });
      refreshList();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Местоположение не отправлено — проверьте соединение", { tone: "error" });
    } finally {
      setOutbox((o) => o.filter((x) => x.id !== tempId));
    }
  };

  const discard = useCallback((m: ChatMessage) => {
    jobs.current.get(m.id)?.attachments.forEach((a) => {
      a.abort();
      URL.revokeObjectURL(a.preview);
    });
    jobs.current.delete(m.id);
    setOutbox((o) => o.filter((x) => x.id !== m.id));
  }, []);

  // ---------- message actions ----------

  const edit = async (m: ChatMessage, body: string) => {
    setEditing(null);
    if (body === m.body) return;
    const before = m;
    replaceMessage({ ...m, body, editedAt: new Date().toISOString() });
    try {
      const next = await api<ChatMessage>(`/threads/${encodeURIComponent(id)}/messages/${m.id}`, { method: "PUT", body: { body } });
      replaceMessage(next);
      if (next.notice) toast(next.notice, { tone: "error" });
      refreshList();
    } catch (e) {
      replaceMessage(before);
      toast(e instanceof ApiError ? e.message : "Не удалось изменить сообщение", { tone: "error" });
    }
  };

  const canEdit = (m: ChatMessage, now: number) => m.mine && !m.assistantReply && !m.location && !m.pending && !m.failed && now - new Date(m.createdAt).getTime() < EDIT_WINDOW_MS;

  const startEdit = useCallback((m: ChatMessage) => {
    setReplyTo(null);
    setEditing(m);
  }, []);

  const editLast = () => {
    const now = Date.now();
    const m = [...serverMessages].reverse().find((x) => canEdit(x, now));
    if (m) startEdit(m);
  };

  const reply = useCallback((m: ChatMessage) => {
    if (m.pending || m.failed || thread?.messagingDisabled) return;
    setEditing(null);
    setReplyTo(m);
  }, [thread?.messagingDisabled]);

  const reacting = useRef(new Set<string>());
  const react = useCallback(
    async (m: ChatMessage, emoji: string) => {
      if (thread?.messagingDisabled || m.pending || m.failed || reacting.current.has(m.id)) return;
      reacting.current.add(m.id);
      patch((x) => (x.id === m.id ? { ...x, reactions: toggleReaction(x.reactions, emoji) } : x));
      try {
        replaceMessage(await api<ChatMessage>(`/threads/${encodeURIComponent(id)}/messages/${m.id}/reaction`, { method: "PUT", body: { emoji } }));
      } catch (e) {
        patch(x => x.id === m.id ? { ...x, reactions: m.reactions } : x);
        void mutate();
        toast(e instanceof ApiError ? e.message : "Не удалось поставить реакцию", { tone: "error" });
      } finally {
        reacting.current.delete(m.id);
      }
    },
    [id, patch, replaceMessage, mutate, toast, thread?.messagingDisabled],
  );

  const pin = async (m: ChatMessage, forAll: boolean) => {
    setPinAsk(null);
    try {
      const r = await api<{ pins: ChatPin[] }>(`/threads/${encodeURIComponent(id)}/messages/${m.id}/pin`, { body: { forAll } });
      void mutate((d) => d && { ...d, pins: r.pins }, { revalidate: false });
      toast(forAll ? "Сообщение закреплено у вас обоих" : "Сообщение закреплено у вас");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Не удалось закрепить", { tone: "error" });
    }
  };

  const unpin = async (messageId: string) => {
    void mutate((d) => d && { ...d, pins: d.pins?.filter((p) => p.messageId !== messageId) }, { revalidate: false });
    try {
      const r = await api<{ pins: ChatPin[] }>(`/threads/${encodeURIComponent(id)}/messages/${messageId}/pin`, { method: "DELETE" });
      void mutate((d) => d && { ...d, pins: r.pins }, { revalidate: false });
      toast("Сообщение откреплено");
    } catch (e) {
      void mutate();
      toast(e instanceof ApiError ? e.message : "Не удалось открепить", { tone: "error" });
    }
  };


  const remove = async (ids: string[], forAll: boolean) => {
    setDeleteAsk(null);
    setSelected(null);
    try {
      await api(`/threads/${encodeURIComponent(id)}/messages/delete`, { body: { ids, forAll } });
      await removeMessages(ids);
      void mutate();
      refreshList();
    } catch (e) {
      void mutate();
      toast(e instanceof ApiError ? e.message : "Не удалось удалить", { tone: "error" });
    }
  };

  const copy = async (text: string) => {
    await copyText(text);
    toast("Скопировано");
  };

  const openMenu = useCallback((m: ChatMessage, anchor: MenuAnchor) => {
    if (m.pending || m.failed) return;
    // Right click on selected text copies just that, as in Telegram Desktop.
    const sel = window.getSelection();
    const el = list.current?.querySelector(`[data-mid="${CSS.escape(m.id)}"]`);
    const selection = !anchor.touch && sel && !sel.isCollapsed && el?.contains(sel.anchorNode) ? sel.toString() : "";
    setMenu({ m, anchor, selection, at: Date.now() });
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);

  const toggleSelect = useCallback((m: ChatMessage) => {
    setSelected((s) => {
      if (!s) return s;
      const next = new Set(s);
      if (next.has(m.id)) next.delete(m.id);
      else next.add(m.id);
      return next.size ? next : null;
    });
  }, []);

  const openMedia = useCallback((m: ChatMessage, index: number) => setViewer({ media: m.media ?? [], start: index, title: m.mine ? "Вы" : `@${counterpart}` }), [counterpart]);
  const openLocation = useCallback((m: ChatMessage) => m.location && setViewing({ location: m.location, mine: m.mine }), []);

  const menuActions = (m: ChatMessage, selection: string, now: number): MenuAction[] => {
    const a: MenuAction[] = [{ key: "reply", label: "Ответить", icon: <IconReply />, onSelect: () => reply(m) }];
    const text = selection || copyable(m);
    if (text) a.push({ key: "copy", label: selection ? "Копировать выделенное" : m.location ? "Копировать координаты" : "Копировать текст", icon: <IconCopy />, onSelect: () => void copy(text) });
    if (canEdit(m, now)) a.push({ key: "edit", label: "Изменить", icon: <IconEdit />, onSelect: () => startEdit(m) });
    if (pinned.has(m.id)) a.push({ key: "unpin", label: "Открепить", icon: <IconUnpin />, onSelect: () => void unpin(m.id) });
    else
      a.push({
        key: "pin",
        label: "Закрепить",
        icon: <IconPushpin />,
        onSelect: () => {
          setPinForAll(true);
          setPinAsk(m);
        },
      });
    a.push({ key: "select", label: "Выделить", icon: <IconSelect />, onSelect: () => setSelected(new Set([m.id])) });
    a.push({ key: "delete", label: "Удалить", icon: <IconTrash />, danger: true, onSelect: () => setDeleteAsk([m.id]) });
    return thread?.messagingDisabled ? a.filter((item) => !["edit", "reply", "pin"].includes(item.key)) : a;
  };

  // Esc leaves selection mode.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selected]);

  if (error) {
    return (
      <div className={`${CHAT_COLUMN} justify-center`}>
        {error instanceof ApiError && (error.status === 404 || error.status === 403) ? (
          <EmptyState title="Диалог не найден" />
        ) : (
          <ErrorState message="Не удалось загрузить переписку" onRetry={() => mutate()} />
        )}
      </div>
    );
  }
  if (!data || !thread) return <ChatSkeleton />;

  const t = thread;
  const readAt = t.counterpartReadAt ? new Date(t.counterpartReadAt).getTime() : 0;
  const selectedList = selected ? messages.filter((m) => selected.has(m.id)) : [];
  const deleting = deleteAsk ? messages.filter((m) => deleteAsk.includes(m.id)) : [];
  const deletingMine = deleting.length > 0 && deleting.length === deleteAsk?.length && deleting.every((m) => m.mine);

  return (
    <div
      className={CHAT_COLUMN}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files") || editing) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        attachments.add(e.dataTransfer.files);
      }}
    >
      {/* Item / deal context on top (frame 15); in selection mode, what to do with the selected messages. */}
      {selected ? (
        <div className="flex items-center gap-2 border-b border-line px-3 py-3">
          <button type="button" onClick={() => setSelected(null)} aria-label="Отменить выделение" className="grid size-10 place-items-center rounded-full hover:bg-ink/5">
            <IconX />
          </button>
          <p className="flex-1 font-semibold tabular" aria-live="polite">
            Выбрано: {selected.size}
          </p>
          <button
            type="button"
            onClick={() => {
              void copy(selectedList.map(copyable).filter(Boolean).join("\n\n"));
              setSelected(null);
            }}
            className="flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold hover:bg-ink/5"
          >
            <IconCopy /> <span className="max-sm:sr-only">Копировать</span>
          </button>
          <button type="button" onClick={() => setDeleteAsk([...selected])} className="flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-danger hover:bg-danger-soft">
            <IconTrash /> <span className="max-sm:sr-only">Удалить</span>
          </button>
        </div>
      ) : (
        <div className="chat-header flex shrink-0 items-center gap-1 sm:gap-3 border-b border-line px-3 py-2 sm:px-4 sm:py-3">
          <Link href="/messages" aria-label="Все сообщения" className="-ml-2 grid size-10 place-items-center rounded-full hover:bg-ink/5 lg:hidden">
            <IconChevronLeft />
          </Link>
          <Link href={`/item/${t.listing.id}`} aria-label={threadTitle(t)} className="chat-cover shrink-0 [&>span]:max-w-full">
            <ThreadCover thread={t} small />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">
              <Link href={`/u/${t.counterpart.username}`} className="hover:underline">
                {t.title || `${t.counterpart.displayName ? t.counterpart.displayName + " · " : ""}@${t.counterpart.username}`}
              </Link>
            </p>
            <p className="flex flex-wrap items-baseline gap-x-1 text-sm text-ink-2">
              {typingUntil > 0 ? (
                <span className="text-shu">печатает…</span>
              ) : (
                <>
                  <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]" title={threadTitle(t)}>{threadTitle(t)}</span>
                  <span className="shrink-0 whitespace-nowrap tabular">{(t.request?.items?.length ?? 0) > 1 ? "Итого " : "· "}{money.format(deal.data?.priceTotal ?? t.request?.priceTotal ?? t.listing.price)}</span>
                </>
              )}
            </p>
          </div>
          {/* No live deal: the buyer can start one from here. */}
          {t.role === "buyer" && t.listing.status === "PUBLISHED" && (!t.request || ["DECLINED", "CANCELLED"].includes(deal.data?.status ?? t.request.status)) && (
            <Link href={`/buy/${t.listing.id}`} className="shrink-0 btn-wa btn-wa-ink rounded-lg px-3 py-1.5 text-sm font-semibold">
              Купить
            </Link>
          )}
          <ThreadMenu thread={t} />
        </div>
      )}

      <PinnedBar pins={pins} onJump={(mid) => void jumpTo(mid)} onUnpin={(p) => void unpin(p.messageId)} />

      <div role="log" aria-live="polite" className="sr-only">
        {heard?.text}
      </div>
      <div className="relative flex min-h-0 flex-1">
      <div ref={list} onScroll={onScroll} className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-2 py-3 sm:px-4" aria-busy={loadingOlder}>
        <div className="flex min-h-full flex-col [&>*]:shrink-0">
        {hasMore && (
          <div className="flex justify-center py-2 text-muted">
            {loadingOlder ? (
              <Spinner />
            ) : (
              <button type="button" onClick={() => void loadOlder()} className="rounded-full px-3 py-1 text-sm hover:bg-ink/5">
                Показать раньше
              </button>
            )}
          </div>
        )}
        {/* Until the seller accepts a deal, the server hides contacts in messages: say so before anyone tries. */}
        {deal.data?.status !== "COMPLETED" && !(deal.data && CONTACTS_OPEN.includes(deal.data.status)) && (
          <p className="mx-auto mb-2 max-w-sm rounded-xl bg-ink/5 px-3 py-2 text-center text-xs leading-snug text-muted">
            До сделки телефоны, ники и ссылки в чате не видны собеседнику.{" "}
            {t.role === "seller" ? "Когда покупатель оформит покупку и вы её подтвердите, контакты откроются." : "Когда продавец подтвердит покупку, контакты откроются, а у сделки будут спор через ichiba и отзыв."}
          </p>
        )}
        <ol className="flex flex-col">
          {timeline.map((m, i) => {
            const day = dayLabel(m.createdAt);
            const showDay = i === 0 || day !== dayLabel(timeline[i - 1].createdAt);
            return (
              <li key={m.id} className="flex flex-col">
                {showDay && <span className="my-3 self-center rounded-full bg-ink/5 px-3 py-0.5 text-xs text-muted">{day}</span>}
                {"dealNotice" in m || m.orderEvent ? (
                  <p data-mid={m.id} className="mx-auto my-2 max-w-[92%] select-text text-center text-xs leading-5 text-ink-2 [overflow-wrap:anywhere]">
                    <span className="sr-only">Событие заказа. </span>{"dealNotice" in m ? m.dealNotice : m.body}
                    <time dateTime={m.createdAt} className="ml-2 tabular text-muted">
                      {new Date(m.createdAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}
                    </time>
                  </p>
                ) : <MessageBubble
                  m={m}
                  read={m.mine && readAt >= new Date(m.createdAt).getTime()}
                  counterpart={counterpart}
                  selecting={!!selected}
                  selected={!!selected?.has(m.id)}
                  menuOpen={menu?.m.id === m.id}
                  onMenu={openMenu}
                  onReply={reply}
                  onReact={react}
                  onToggleSelect={toggleSelect}
                  onJump={jumpTo}
                  onOpenMedia={openMedia}
                  onOpenLocation={openLocation}
                  onRetry={retry}
                  onDiscard={discard}
                />}
              </li>
            );
          })}
        </ol>
        {deal.data?.erip && <EripCard key={deal.data.id} deal={deal.data} threadId={id} update={d => {
          if (d) void deal.mutate(d, false);
          else void deal.mutate();
          void mutate();
          void globalMutate("/threads");
        }} />}
        {completed && deal.data && (
          <div className="mt-auto"><SellerRating key={deal.data.id} deal={deal.data} onSaved={() => void deal.mutate()} /></div>
        )}
        </div>
      </div>

      {!atBottom && (
        <button
          type="button"
          onClick={() => {
            scrollToBottom();
            setUnseen(0);
          }}
          aria-label={unseen ? `Вниз, новых сообщений: ${unseen}` : "Вниз"}
          className="pop absolute bottom-3 right-4 z-10 grid size-11 place-items-center rounded-full bg-surface text-ink shadow-[var(--shadow-paper)] ring-1 ring-line hover:bg-paper"
        >
          <IconArrowDown />
          {unseen > 0 && <span className="absolute -top-1.5 left-1/2 min-w-5 -translate-x-1/2 rounded-full bg-shu px-1.5 text-center text-[11px] font-semibold leading-5 text-on-shu tabular">{unseen}</span>}
        </button>
      )}

      </div>

      {deal.data && (
        <DealPanel strip key={deal.data.id} deal={deal.data} onChange={(d) => {
          if (d) void deal.mutate(d, { revalidate: true });
          else void deal.mutate();
          void mutate();
          refreshList();
        }} />
      )}
      {t.messagingDisabled ? <BlockedNotice thread={t} /> : <Composer
        counterpart={counterpart}
        replyTo={replyTo}
        editing={editing}
        attachments={attachments}
        onCancel={() => {
          setReplyTo(null);
          setEditing(null);
        }}
        onSend={send}
        onEdit={(m, body) => void edit(m, body)}
        onEditLast={editLast}
        onTyping={notifyTyping}
        onLocation={() => setPicking(true)}
        draftKey={id}
      />}

      {dragging && (
        <div className="fade-in pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-[24px] border-2 border-dashed border-ink/40 bg-paper/90 text-center">
          <p className="text-lg font-semibold">
            Отпустите, чтобы прикрепить
            <span className="block text-sm font-normal text-muted">фото или видео</span>
          </p>
        </div>
      )}

      <MessageMenu
        anchor={menu?.anchor ?? null}
        actions={menu ? menuActions(menu.m, menu.selection, menu.at) : []}
        reactions={menu?.m.reactions}
        onReact={menu && !t.messagingDisabled ? (emoji) => void react(menu.m, emoji) : undefined}
        onClose={closeMenu}
      />

      <Modal open={!!pinAsk} onClose={() => setPinAsk(null)} title="Закрепить сообщение?">
        <label className="flex cursor-pointer items-center gap-3 py-2 text-[15px]">
          <input type="checkbox" role="switch" className="wa-switch" checked={pinForAll} onChange={(e) => setPinForAll(e.target.checked)} />
          Также закрепить у @{counterpart}
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setPinAsk(null)}>
            Отмена
          </Button>
          <Button onClick={() => pinAsk && void pin(pinAsk, pinForAll)}>Закрепить</Button>
        </div>
      </Modal>

      <Modal open={!!deleteAsk} onClose={() => setDeleteAsk(null)} title={deleting.length > 1 ? `Удалить ${deleting.length} сообщ.?` : "Удалить сообщение?"}>
        <div className="grid gap-3">
          {deletingMine && (
            <Button variant="danger" onClick={() => deleteAsk && void remove(deleteAsk, true)}>
              Удалить везде
            </Button>
          )}
          <Button variant="secondary" onClick={() => deleteAsk && void remove(deleteAsk, false)}>
            Удалить у себя
          </Button>
        </div>
      </Modal>

      {viewer && <MediaViewer media={viewer.media} start={viewer.start} title={viewer.title} onClose={() => setViewer(null)} />}
      <LocationPicker open={picking} onClose={() => setPicking(false)} onSend={(p) => void sendLocation(p)} />
      <LocationViewer location={viewing?.location ?? null} title={viewing?.mine ? "Ваше местоположение" : `Местоположение @${counterpart}`} onClose={() => setViewing(null)} />
    </div>
  );
}
