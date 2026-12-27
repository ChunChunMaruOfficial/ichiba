"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Deal } from "@/lib/types";
import { Button } from "../ui";
import { IconClip } from "./icons";

function Thumbnail({ file, remove, busy }: { file: File; remove: () => void; busy: boolean }) {
  const image = useRef<HTMLImageElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (image.current) image.current.src = url;
    if (video.current) video.current.src = url + "#t=0.1";
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-skeleton">
      {file.type === "video/mp4"
        ? <video ref={video} muted playsInline preload="metadata" className="size-full object-cover" />
        // eslint-disable-next-line @next/next/no-img-element
        : <img ref={image} alt="" className="size-full object-cover" />}
      {file.type === "video/mp4" && <span aria-hidden className="absolute bottom-1 left-2 text-xs text-white drop-shadow">▶</span>}
      <button type="button" disabled={busy} aria-label={"Убрать " + file.name} onClick={remove}
        className="absolute right-0 top-0 grid size-9 place-items-center">
        <span className="grid size-6 place-items-center rounded-full bg-black/60 text-base leading-none text-white">×</span>
      </button>
    </div>
  );
}

export function SellerRating({ deal, onSaved }: { deal: Deal; onSaved: () => void }) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(0);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const score = deal.sellerRating || saved;
  if (score) return <p className="my-5 text-center text-sm text-muted" role="status">Ваша оценка продавцу · {score} из 5</p>;

  async function submit() {
    if (!rating || busy) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.set("rating", String(rating));
      body.set("text", text.trim());
      for (const file of files) body.append("photos", file);
      await api(`/requests/${deal.id}/seller-rating`, { body });
      setFiles([]);
      setSaved(rating);
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) onSaved();
      setError(e instanceof ApiError ? e.message : "Не удалось отправить оценку");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto mt-6 mb-2 w-full max-w-sm rounded-3xl border border-line bg-surface px-4 py-4 text-center">
      <h3 className="font-semibold">Как вам продавец?</h3>
      <div className="mt-1 flex justify-center" role="group" aria-label="Оценка продавца">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" disabled={busy} aria-label={`${n} из 5`} aria-pressed={rating === n}
            className="grid size-11 place-items-center" onClick={(e) => { setRating(n); const panel = e.currentTarget.closest("section"); requestAnimationFrame(() => panel?.scrollIntoView({ block: "nearest" })); }}>
            <svg aria-hidden viewBox="0 0 24 24" className={n <= rating ? "size-7 fill-amber text-amber" : "size-7 fill-none text-muted"}>
              <path d="M12 2 15 8.6 22 9.4 16.8 14.4 18.2 21.5 12 18 5.8 21.5 7.2 14.4 2 9.4 9 8.6Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </button>
        ))}
      </div>
      {!!rating && <div className="mt-2 grid grid-cols-1 gap-3">
        {!!files.length && <div className="flex min-w-0 gap-2 overflow-x-auto">
          {files.map((file, i) => <Thumbnail key={file.name + file.lastModified + i} file={file} busy={busy}
            remove={() => { setFiles(files.filter((_, j) => j !== i)); setError(""); }} />)}
        </div>}
        <div className="flex items-center gap-1">
          <input hidden ref={picker} type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4"
            onChange={e => {
              const next = [...files, ...Array.from(e.target.files ?? [])];
              e.target.value = "";
              if (next.length > 5 || next.some(f => f.size > 5 * 1024 * 1024)) return setError("До пяти файлов по 5 МБ");
              if (next.some(f => !["image/jpeg","image/png","image/webp","video/mp4"].includes(f.type))) return setError("Выберите JPG, PNG, WebP или MP4");
              setError("");
              setFiles(next);
              const panel = e.target.closest("section");
              requestAnimationFrame(() => panel?.scrollIntoView({ block: "nearest" }));
            }} />
          <button type="button" aria-label="Прикрепить фото или видео к отзыву" disabled={busy || files.length >= 5}
            className="-ml-2 grid size-11 shrink-0 place-items-center text-ink-2 disabled:opacity-40" onClick={() => picker.current?.click()}>
            <IconClip className="size-6" />
          </button>
          <textarea rows={2} aria-label="Отзыв о продавце" maxLength={300} value={text} disabled={busy}
          onChange={(e) => setText(e.target.value)}
          className="min-w-0 flex-1 resize-none rounded-xl border border-line-strong bg-transparent px-3 py-2 text-base" />
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button loading={busy} onClick={submit}>Отправить оценку</Button>
      </div>}
    </section>
  );
}
