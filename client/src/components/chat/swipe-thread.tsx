"use client";

import { useRef, useState, type ReactNode } from "react";
import { IconTrash } from "./icons";

const width = 88;

export function SwipeThread({ open, onOpen, onDelete, children }: {
  open: boolean;
  onOpen: (value: boolean) => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  const start = useRef<{ id: number; x: number; y: number; time: number; dragging: boolean } | null>(null);
  const blockClick = useRef(false);
  const [drag, setDrag] = useState<number | null>(null);
  const offset = drag ?? (open ? width : 0);
  const transition = drag === null ? "motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out" : "";

  return (
    <div className="relative overflow-hidden rounded-2xl" onKeyDown={e => { if (e.key === "Escape") onOpen(false); }}>
      <button type="button" disabled={!open} onClick={onDelete}
        className={`absolute inset-y-1 right-0 flex flex-col items-center justify-center gap-1 rounded-2xl bg-danger text-xs font-medium text-white ${transition}`}
        style={{ width, transform: `translateX(${width - offset}px)` }}>
        <IconTrash /> Удалить
      </button>
      <div className={`touch-pan-y touch-pinch-zoom ${transition}`}
        style={{ transform: offset ? `translateX(-${offset}px)` : undefined }}
        onPointerDown={e => {
          blockClick.current = false;
          if (e.pointerType === "mouse" || !e.isPrimary) return;
          start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, dragging: false };
        }}
        onPointerMove={e => {
          const g = start.current;
          if (!g || g.id !== e.pointerId) return;
          const dx = g.x - e.clientX;
          if (!g.dragging) {
            const dy = Math.abs(g.y - e.clientY);
            if (Math.max(Math.abs(dx), dy) < 8) return;
            if (Math.abs(dx) < dy * 1.25 || (!open && dx < 0)) {
              start.current = null;
              return;
            }
            g.dragging = true;
            blockClick.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          setDrag(Math.min(width, Math.max(0, (open ? width : 0) + dx)));
        }}
        onPointerUp={e => {
          const g = start.current;
          if (!g || g.id !== e.pointerId) return;
          if (g.dragging) {
            const dx = g.x - e.clientX;
            const flick = Math.abs(dx) > 18 && Math.abs(dx) / Math.max(1, e.timeStamp - g.time) > 0.45;
            onOpen(flick ? dx > 0 : (open ? width : 0) + dx > width / 2);
          }
          start.current = null;
          setDrag(null);
        }}
        onPointerCancel={() => { start.current = null; setDrag(null); }}
        onClickCapture={e => {
          if (!open && !(blockClick.current && e.detail)) return;
          e.preventDefault();
          e.stopPropagation();
          if (!blockClick.current) onOpen(false);
          blockClick.current = false;
        }}>
        {children}
      </div>
    </div>
  );
}
