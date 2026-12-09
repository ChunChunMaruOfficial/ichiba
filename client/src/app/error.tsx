"use client";

import { useEffect, useRef } from "react";
import { Button, ButtonLink, EmptyState } from "@/components/ui";

/**
 * Any exception while rendering a page lands here instead of Next's English «Application error». The header and
 * footer (root layout) stay, so the reader can go elsewhere; «Повторить» re-fetches and re-renders the page.
 *
 * Two quiet heals before giving up: a stale-chunk reload (after a deploy this page's JS file is gone — a full
 * reload picks up the new code), then one automatic retry — transient render faults usually pass on the second
 * run. Only then does the manual «Повторить» screen appear.
 */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  // One shot per incident: retry gets a new identity on the next error, the ref guards against loops.
  const retried = useRef(false);
  useEffect(() => {
    // Still visible in the browser console and to error monitoring that hooks console.error.
    console.error(error);
    const message = String((error as Error | null)?.message ?? error ?? "");
    if (/ChunkLoadError|dynamically imported|Failed to fetch dynamically|Loading initial page/i.test(message)) {
      // sessionStorage, not localStorage: the flag dies with the tab, a genuinely broken chunk may still reload again later.
      if (!sessionStorage.getItem("ichiba-chunk-reload")) {
        sessionStorage.setItem("ichiba-chunk-reload", "1");
        window.location.reload();
      }
      return;
    }
    if (!retried.current) {
      retried.current = true;
      const t = setTimeout(retry, 600);
      return () => clearTimeout(t);
    }
  }, [error, retry]);
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-10 md:px-6 md:py-16">
      <EmptyState kanji="市場" title="Что-то пошло не так" hint="Страница не загрузилась из-за ошибки. Повторите — обычно этого достаточно.">
        <Button onClick={() => retry()}>Повторить</Button>
        <ButtonLink href="/" variant="secondary">
          На главную
        </ButtonLink>
      </EmptyState>
    </div>
  );
}
