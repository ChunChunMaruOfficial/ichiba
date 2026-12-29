"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Modal, Spinner } from "./ui";

/**
 * The profile photo's crop, in a popup: the photo under a round window (the avatar is round everywhere on the
 * site), dragged to frame the face and zoomed with the slider or the wheel. «Сохранить» renders the window at
 * 640 × 640 into a JPEG and hands it back as a File for a normal upload. Nothing else: no turns, no drawing.
 */

const AVATAR_SIZE = 640;
const MAX_ZOOM = 3;

export function AvatarCropper({ src, open, onClose, onSave, onOriginal, cover = false }: { onOriginal?: () => void; cover?: boolean; src: string; open: boolean; onClose: () => void; onSave: (file: File) => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [cropToCard, setCropToCard] = useState(false);
  const [zoom, setZoom] = useState(1);
  /** The photo's shift from the centre, in window pixels. */
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  /** The window's side on screen, measured: the popup's whole width, less on a narrow phone. */
  const [side, setSide] = useState(336);

  useEffect(() => {
    if (!open) return;
    const el = new Image();
    // Stored photos come from the media host (CORS on): without this the canvas could not be exported.
    if (!src.startsWith("blob:") && !src.startsWith("data:")) el.crossOrigin = "anonymous";
    el.onload = () => setImg(el);
    el.onerror = () => setFailed("Не получилось открыть фото. Попробуйте выбрать его заново.");
    el.src = src;
    return () => {
      el.onload = null;
      el.onerror = null;
    };
  }, [src, open]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { if (el.clientWidth) setSide(el.clientWidth); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [img, open]);

  if (!open) return null;

  // Use the photo's own frame unless the author explicitly chooses a 3:2 crop.
  const ratio = cover && img ? (cropToCard ? 1.5 : img.naturalWidth / img.naturalHeight) : 1;
  const height = side / ratio;
  const base = img ? Math.max(side / img.naturalWidth, height / img.naturalHeight) : 1;
  const scale = base * zoom;
  const shown = img ? { w: img.naturalWidth * scale, h: img.naturalHeight * scale } : { w: side, h: side };
  const clampOffset = (o: { x: number; y: number }, z = zoom) => {
    if (!img) return o;
    const s = base * z;
    const mx = Math.max(0, (img.naturalWidth * s - side) / 2);
    const my = Math.max(0, (img.naturalHeight * s - height) / 2);
    return { x: Math.min(mx, Math.max(-mx, o.x)), y: Math.min(my, Math.max(-my, o.y)) };
  };
  const position = clampOffset(offset);
  const maxZoom = MAX_ZOOM;
  const setZoomAt = (z: number) => {
    const next = Math.min(maxZoom, Math.max(1, z));
    // Zooming keeps the point under the window's centre where it is.
    setOffset((o) => clampOffset({ x: (o.x * next) / zoom, y: (o.y * next) / zoom }, next));
    setZoom(next);
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ox: position.x, oy: position.y };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (e.pointerType === "mouse" && !(e.buttons & 1)) {
      drag.current = null;
      return;
    }
    setOffset(clampOffset({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }));
  };
  const onUp = () => (drag.current = null);

  const save = async () => {
    if (!img) return;
    if (cover && !cropToCard && zoom === 1 && onOriginal) return onOriginal();
    setSaving(true);
    const out = document.createElement("canvas");
    try {
      const sourceWidth = Math.min(img.naturalWidth, side / scale);
      const sourceHeight = Math.min(img.naturalHeight, height / scale);
      const shrink = Math.min(1, 1500 / Math.max(sourceWidth, sourceHeight));
      out.width = cover ? Math.max(1, Math.round(sourceWidth * shrink)) : AVATAR_SIZE;
      out.height = cover ? Math.max(1, Math.round(sourceHeight * shrink)) : AVATAR_SIZE;
      const ctx = out.getContext("2d");
      if (!ctx) throw new Error("Не хватает памяти для обработки фото. Закройте другие вкладки и попробуйте снова");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img,
        (img.naturalWidth - sourceWidth) / 2 - position.x / scale,
        (img.naturalHeight - sourceHeight) / 2 - position.y / scale,
        sourceWidth, sourceHeight, 0, 0, out.width, out.height);
      const blob = await new Promise<Blob>((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.9));
      onSave(new File([blob], cover ? "cover.jpg" : "avatar.jpg", { type: "image/jpeg" }));
    } catch (err) {
      setFailed(err instanceof Error && err.message.startsWith("Не хватает") ? err.message : "Не получилось сохранить фото. Попробуйте ещё раз.");
    } finally {
      out.width = out.height = 0;
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={cover ? "Обложка статьи" : "Фото профиля"} width={cover ? "max-w-xl" : "max-w-sm"}>
      <div className="flex flex-col items-center gap-5">
        {failed ? (
          <p role="alert" className="py-6 text-center text-sm text-ink-2">
            {failed}
          </p>
        ) : (
          <div
            ref={frame}
            style={{ aspectRatio: ratio, maxWidth: cover ? `${ratio * 52}dvh` : undefined }}
            className="relative w-full cursor-grab touch-none select-none overflow-hidden rounded-[22px] bg-skeleton active:cursor-grabbing"
            onPointerDown={img ? onDown : undefined}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onLostPointerCapture={onUp}
            onWheel={(e) => setZoomAt(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
          >
            {!img ? (
              <span className="absolute inset-0 grid place-items-center">
                <Spinner className="text-muted" />
              </span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={src}
                alt=""
                draggable={false}
                className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                style={{ width: shown.w, height: shown.h, transform: `translate(calc(-50% + ${position.x}px), calc(-50% + ${position.y}px))` }}
              />
            )}
            {/* The round window: everything outside it is dimmed and will be cut off. */}
            {!cover && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgb(28_26_23/0.55)] ring-1 ring-inset ring-white/70" />}
          </div>
        )}
        {cover && img && !failed && (
          <div className="flex flex-wrap justify-center gap-3 text-sm text-indigo">
            <button type="button" aria-pressed={!cropToCard && zoom === 1} onClick={() => { setCropToCard(false); setZoomAt(1); }}>Вписать целиком</button>
            <button type="button" aria-pressed={cropToCard} onClick={() => { setCropToCard(true); setZoomAt(1); }}>Обрезать до 3:2</button>
          </div>
        )}
        {!failed && <input type="range" aria-label="Масштаб" min={1} max={maxZoom} step={0.01} value={zoom} disabled={!img} onChange={(e) => setZoomAt(Number(e.target.value))} className="w-full accent-[var(--shu)]" />}
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button loading={saving} disabled={!img || !!failed} onClick={save}>
            Сохранить
          </Button>
        </div>
      </div>
    </Modal>
  );
}
