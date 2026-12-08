"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { searchHref, useMarketZone } from "@/lib/market";
import { searchByPhoto } from "@/lib/photo-search";
import { useToast } from "./toast";
import { Spinner } from "./ui";

export const IconCameraSearch = ({ className = "size-5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 8h3l2-2.5h6L17 8h3v11H4Z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);

/**
 * Everything a search field needs to search by photo: the picker (the camera button's hidden file input), the
 * submission (seconds long, cancellable when the reader leaves) and `onPaste` — a screenshot copied to the
 * clipboard and pasted into the field searches the same way. Give one instance to both the field's input
 * (`onPaste={photo.onPaste}`) and its camera button (`<PhotoSearchButton search={photo} />`): the button's
 * spinner then covers pastes too.
 */
export function usePhotoSearch() {
  const router = useRouter();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const zone = useMarketZone();
  // The search takes seconds: if the reader leaves meanwhile, the request is cancelled and nothing navigates them
  // back to /search behind their back.
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const submit = useCallback(
    async (file: File) => {
      pending.current?.abort();
      const ctrl = new AbortController();
      pending.current = ctrl;
      setBusy(true);
      try {
        const r = await searchByPhoto(file, zone, ctrl.signal);
        if (!ctrl.signal.aborted) router.push(searchHref(`photo=${r.id}`, zone));
      } catch (err) {
        if (ctrl.signal.aborted) return;
        toast(err instanceof ApiError ? err.message : "Не получилось найти по фото", { tone: "error" });
      } finally {
        if (pending.current === ctrl) {
          pending.current = null;
          if (!ctrl.signal.aborted) setBusy(false);
        }
      }
    },
    [router, toast, zone],
  );

  // Only an image in the clipboard triggers the search, and it swallows the (would-be no-op) paste itself;
  // a text paste reaches the field untouched.
  const onPaste = useCallback(
    (e: React.ClipboardEvent<HTMLInputElement>) => {
      if (busy) return;
      const data = e.clipboardData;
      const file = [...(data?.files ?? [])].find((f) => f.type.startsWith("image/")) ?? [...(data?.items ?? [])].find((i) => i.kind === "file" && i.type.startsWith("image/"))?.getAsFile();
      if (!file) return;
      e.preventDefault();
      void submit(file);
    },
    [busy, submit],
  );

  return { busy, input, submit, onPaste };
}

export type PhotoSearch = ReturnType<typeof usePhotoSearch>;

/** Camera button for search fields: pick or shoot a photo, then open /search with what looks like it. Pass the
    field's usePhotoSearch() instance in `search` to share the busy state with the field's paste handling. */
export function PhotoSearchButton({ className, children, search }: { className?: string; children?: React.ReactNode; search?: PhotoSearch }) {
  const own = usePhotoSearch();
  const photo = search ?? own;
  return (
    <>
      <button
        type="button"
        aria-label="Найти по фото"
        title="Найти по фото (можно вставить скриншот из буфера)"
        disabled={photo.busy}
        onClick={() => photo.input.current?.click()}
        className={clsx("grid shrink-0 place-items-center text-ink-2 hover:text-ink disabled:cursor-wait", className)}
      >
        {photo.busy ? <Spinner /> : (children ?? <IconCameraSearch />)}
      </button>
      <input
        ref={photo.input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) await photo.submit(file);
        }}
      />
    </>
  );
}
