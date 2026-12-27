import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import type { ChatMessage } from "@/lib/types";

export const allowMotion = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useTimeline(list: RefObject<HTMLDivElement | null>, loaded: boolean, messages: ChatMessage[]) {
  const following = useRef(true);
  const measured = useRef({ width: 0, height: 0, content: 0 });
  const previous = useRef<ChatMessage[] | null>(null);

  // Observe both sides: the available space (keyboard, reply, multiline input)
  // and content (reactions, late media, edits). Never follow while reading history.
  useLayoutEffect(() => {
    const el = list.current;
    if (!loaded || !el) return;
    const pin = () => {
      measured.current = { width: el.clientWidth, height: el.clientHeight, content: el.scrollHeight };
      if (following.current && el.scrollHeight - el.scrollTop - el.clientHeight > 1) {
        el.scrollTo({ top: el.scrollHeight, behavior: "instant" });
      }
    };
    pin();
    const observer = new ResizeObserver(pin);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [list, loaded]);

  useLayoutEffect(() => {
    const el = list.current;
    if (!loaded || !el) return;
    const prev = previous.current;
    previous.current = messages;
    const last = messages.at(-1);
    if (!prev || !last || prev.at(-1)?.id === last.id || prev.some(m => m.id === last.id)) return;
    // An acknowledgement replaces a local preview. Don't play it a second time.
    if (last.mine && !last.pending && prev.some(m => m.pending)) return;
    if (last.mine) following.current = true;
    if (!following.current) return;
    const distance = el.scrollHeight - el.clientHeight - el.scrollTop;
    el.scrollTo({ top: el.scrollHeight, behavior: "instant" });
    if (!allowMotion()) return;
    // The scroll position is final immediately. Ease the previous rows into place
    // without starting a competing smooth scroll while the keyboard is moving.
    if (distance > 1 && distance < el.clientHeight * .75) {
      el.firstElementChild?.animate?.(
        [{ transform: "translateY(" + distance + "px)" }, { transform: "none" }],
        { duration: 180, easing: "cubic-bezier(.2,.75,.3,1)" },
      );
    }
    el.querySelector<HTMLElement>("ol > li:last-child [data-mid]")?.animate?.(
      [{ opacity: 0, transform: "translateY(9px)" }, { opacity: 1, transform: "none" }],
      { duration: 190, easing: "cubic-bezier(.2,.75,.3,1)" },
    );
  }, [list, loaded, messages]);
  return useCallback((el: HTMLElement) => {
    const { width, height, content } = measured.current;
    // WebKit can report scroll before ResizeObserver on rotation or keyboard resize.
    // Only a scroll in a stable layout should break the user's follow preference.
    const resizing = width !== el.clientWidth || height !== el.clientHeight || content !== el.scrollHeight;
    const nearEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
    if (!resizing || nearEnd) following.current = nearEnd;
    return following.current;
  }, []);
}

// Collapse only visible rows. Bulk deletes shouldn't animate hundreds of offscreen nodes.
export async function collapseMessages(list: HTMLElement | null, ids: Set<string>) {
  if (!list || !allowMotion()) return;
  const bounds = list.getBoundingClientRect();
  const rows = Array.from(list.querySelectorAll<HTMLElement>("[data-mid]"))
    .filter(el => ids.has(el.dataset.mid!))
    .map(el => el.closest("li"))
    .filter((row): row is HTMLLIElement => !!row && !!row.animate)
    .map(row => ({ row, rect: row.getBoundingClientRect() }))
    .filter(({ rect }) => rect.bottom > bounds.top && rect.top < bounds.bottom);
  await Promise.allSettled(rows.map(({ row, rect }) => {
    row.style.overflow = "hidden";
    row.style.pointerEvents = "none";
    const animation = row.animate([
      { height: rect.height + "px", opacity: 1, transform: "none" },
      { height: rect.height + "px", opacity: 0, transform: "translateY(-3px)", offset: .48 },
      { height: "0px", opacity: 0 },
    ], { duration: 230, easing: "ease-in-out", fill: "forwards" });
    return animation.finished;
  }));
}
