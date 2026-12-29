"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import useSWRInfinite from "swr/infinite";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { api } from "./api";
import type { Card } from "./types";

/**
 * A value that settles `ms` after its last change. Search boxes key their requests on it, so typing «куртка» sends one
 * request, not six (useDeferredValue only defers rendering: every keystroke still became an SWR key and a request).
 */
export function useDebounced<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

/** ♡ toggle with optimistic UI, undo toast and auth gate (frames 06/08/11). */
export function useFavorite(card: Pick<Card, "id" | "title" | "isFavorite" | "favoritesCount">, source: "feed" | "product" | "search" | "wardrobe" | "swipe" = "feed") {
  const { requireAuth } = useSession();
  const toast = useToast();
  const router = useRouter();
  // Local optimistic value that resets whenever fresh data arrives from the server.
  const [state, setState] = useState({ base: card.isFavorite, value: card.isFavorite });
  if (state.base !== card.isFavorite) setState({ base: card.isFavorite, value: card.isFavorite });
  const isFavorite = state.value;
  const setIsFavorite = useCallback((value: boolean) => setState((s) => ({ ...s, value })), []);

  const set = useCallback(
    async (next: boolean) => {
      setIsFavorite(next);
      try {
        await api(`/favorites/${card.id}`, { method: next ? "POST" : "DELETE", body: next ? { source } : undefined });
        return true;
      } catch {
        setIsFavorite(!next);
        toast("Не удалось сохранить", { tone: "error" });
        return false;
      }
    },
    [card.id, source, toast, setIsFavorite],
  );

  const toggle = useCallback(() => {
    requireAuth(
      async () => {
        const next = !isFavorite;
        if (!(await set(next))) return;
        if (next) toast("Сохранено · сообщим о снижении цены и резерве", { action: { label: "Избранное", onClick: () => router.push("/favorites") } });
        else toast("Удалено из избранного", { action: { label: "Отменить", onClick: () => void set(true) } });
      },
    );
  }, [requireAuth, isFavorite, set, toast, router]);

  const count = Math.max(0, (card.favoritesCount ?? 0) + Number(isFavorite) - Number(card.isFavorite));
  return { isFavorite, toggle, count };
}

interface Page {
  items: Card[];
  total: number;
}

/** Paged list with "load more on scroll" (pages of 24, frames 06/07). */
export function useInfiniteCards<P extends Page>(keyFor: (offset: number) => string | null, pageSize = 24) {
  const swr = useSWRInfinite<P>((index, prev) => {
    if (prev && prev.items.length < pageSize) return null;
    return keyFor(index * pageSize);
  });
  const pages = swr.data ?? [];
  const items = pages.flatMap((p) => p.items);
  const total = pages[0]?.total ?? 0;
  const done = pages.length > 0 && (pages[pages.length - 1].items.length < pageSize || items.length >= total);
  const loadingMore = swr.isValidating && swr.size > pages.length;
  return { ...swr, pages, items, total, done, loadingMore, loadMore: () => !done && !swr.isValidating && swr.setSize(swr.size + 1) };
}

/**
 * A list whose first page comes from SWR and whose further pages are fetched on demand («Показать ещё»): for lists
 * that are filtered by a query string and were never meant to scroll forever (deals). `path` already carries its
 * query; `offset` is appended. Extra pages are dropped whenever the first page's key changes.
 */
export function useMorePages<T>(path: string | null, first: { items: T[]; hasMore?: boolean } | undefined) {
  const [extra, setExtra] = useState<{ path: string | null; items: T[]; hasMore: boolean | null }>({ path, items: [], hasMore: null });
  const [busy, setBusy] = useState(false);
  const fresh = extra.path === path ? extra : { path, items: [], hasMore: null };
  const items = useMemo(() => [...(first?.items ?? []), ...fresh.items], [first?.items, fresh.items]);
  const hasMore = fresh.hasMore ?? first?.hasMore ?? false;
  const loadMore = async () => {
    if (!path || busy || !hasMore) return;
    setBusy(true);
    try {
      const page = await api<{ items: T[]; hasMore?: boolean }>(`${path}${path.includes("?") ? "&" : "?"}offset=${items.length}`);
      setExtra({ path, items: [...fresh.items, ...page.items], hasMore: page.hasMore ?? false });
    } catch {
      // The button stays; the next tap tries again.
    } finally {
      setBusy(false);
    }
  };
  return { items, hasMore, loadMore, busy };
}

/**
 * Calls `onHit` while the sentinel is near the viewport. A callback ref, so the observer attaches whenever the
 * sentinel mounts (lists render it only after their first page), and it keeps asking after every render while the
 * sentinel stays in view — a short page or a hit during revalidation never leaves the list stuck.
 */
export function useSentinel<T extends HTMLElement = HTMLDivElement>(onHit: () => void, enabled = true) {
  const [node, setNode] = useState<T | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!node) return;
    const io = new IntersectionObserver((entries) => setVisible(entries[0].isIntersecting), { rootMargin: "800px 0px" });
    io.observe(node);
    return () => io.disconnect();
  }, [node]);
  // No deps on purpose: after each load the list re-renders, and if the end is still in view the next page is asked
  // for (onHit itself ignores calls while a page is loading or when the list is done).
  useEffect(() => {
    if (visible && enabled) onHit();
  });
  return setNode;
}
