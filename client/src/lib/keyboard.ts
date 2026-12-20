"use client";

import { useEffect } from "react";

const TEXT = /^(text|search|email|tel|url|password|number|date|datetime-local|time|month|week)$/;

function isTextField(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) return TEXT.test(el.type) && !el.readOnly && !el.disabled && el.inputMode !== "none";
  return el.isContentEditable;
}

interface ViewportSample {
  layoutHeight: number;
  visibleHeight: number;
  offsetTop: number;
  scale: number;
  restingHeight: number;
  focused: boolean;
  wasOpen: boolean;
}

export function keyboardGeometry(sample: ViewportSample) {
  const { layoutHeight, visibleHeight, offsetTop, scale, restingHeight, focused, wasOpen } = sample;
  // Pinch zoom reduces the visual viewport too. The keyboard is only detected around an editable field.
  if (Math.abs(scale - 1) > 0.02 || (!focused && !wasOpen)) return null;
  const visualLoss = layoutHeight - visibleHeight;
  // Some older WebViews still resize the layout viewport. Retain its pre-focus height for that case.
  const layoutLoss = restingHeight - layoutHeight;
  if (visualLoss < (wasOpen ? 12 : 32) && layoutLoss < (wasOpen ? 100 : 140)) return null;
  // offsetTop can be significant on iOS when it pans to a focused field. It is not part of the keyboard height.
  const top = Math.max(0, Math.round(offsetTop));
  const height = Math.max(0, Math.round(visibleHeight));
  return { top, height, bottom: Math.max(0, Math.round(layoutHeight - height - top)) };
}

/** Scroll only the sheet's own content. Element.scrollIntoView() can also move the document and the iOS viewport. */
function keepFieldVisible(field: HTMLElement, top: number, height: number) {
  const scroller = field.closest<HTMLElement>("[data-sheet-scroll]");
  if (!scroller) return;
  const bounds = scroller.getBoundingClientRect();
  const upper = Math.max(bounds.top, top) + 12;
  const lower = Math.min(bounds.bottom, top + height) - 12;
  if (lower <= upper) return;
  const rect = field.getBoundingClientRect();
  if (rect.height > lower - upper || rect.top < upper) scroller.scrollTop += rect.top - upper;
  else if (rect.bottom > lower) scroller.scrollTop += rect.bottom - lower;
}

/** The visual viewport follows the keyboard; the document's layout viewport stays in place (layout.tsx). */
export function useKeyboardInsets() {
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;
    const coarse = window.matchMedia("(pointer: coarse)");
    let restingHeight = window.innerHeight;
    let width = window.innerWidth;
    let geometry: ReturnType<typeof keyboardGeometry> = null;
    let previousField: HTMLElement | null = null;
    let frame = 0;
    let reveal = 0;

    const clear = () => {
      root.removeAttribute("data-keyboard");
      for (const name of ["--kb", "--vvh", "--vv-top"]) root.style.removeProperty(name);
    };

    const measure = () => {
      frame = 0;
      const layoutHeight = window.innerHeight;
      const active = document.activeElement;
      const field = isTextField(active) ? active : null;
      const touchCapable = coarse.matches || navigator.maxTouchPoints > 0;
      const sizeChanged = width !== window.innerWidth;
      width = window.innerWidth;
      if (sizeChanged || (!field && !geometry)) restingHeight = layoutHeight;
      root.toggleAttribute("data-typing", coarse.matches && !!field);

      const next = keyboardGeometry({
        layoutHeight, visibleHeight: vv?.height ?? layoutHeight, offsetTop: vv?.offsetTop ?? 0,
        scale: vv?.scale ?? 1, restingHeight: touchCapable ? restingHeight : layoutHeight, focused: !!field, wasOpen: !!geometry,
      });
      const changed = next?.height !== geometry?.height || next?.top !== geometry?.top || next?.bottom !== geometry?.bottom;
      const focusChanged = previousField !== field;
      previousField = field;
      geometry = next;

      if (!next) {
        cancelAnimationFrame(reveal);
        if (changed) clear();
        if (!field) restingHeight = layoutHeight;
        return;
      }
      if (changed) {
        root.style.setProperty("--kb", `${next.bottom}px`);
        root.style.setProperty("--vvh", `${next.height}px`);
        root.style.setProperty("--vv-top", `${next.top}px`);
        root.setAttribute("data-keyboard", "");
      }
      if (field && (changed || focusChanged)) {
        cancelAnimationFrame(reveal);
        // Read the panel's geometry after its new height has been applied to CSS.
        reveal = requestAnimationFrame(() => {
          if (geometry && document.activeElement === field) keepFieldVisible(field, geometry.top, geometry.height);
        });
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const onFocus = () => {
      // Set the typing flag before the browser's focus-driven scroll event, so it cannot hide the header.
      const field = document.activeElement;
      if (coarse.matches && isTextField(field)) {
        root.setAttribute("data-typing", "");
        // A field at the bottom of a long sheet can make Safari pan the whole viewport before it reports the keys.
        // Bring it into the upper part of its own scroll container first; actual keyboard geometry follows on resize.
        if (!geometry && (vv?.scale ?? 1) <= 1.02) {
          const height = vv?.height ?? window.innerHeight;
          keepFieldVisible(field, vv?.offsetTop ?? 0, Math.min(height, Math.max(220, height * 0.55)));
        }
      }
      schedule();
    };

    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", schedule);
    vv?.addEventListener("resize", schedule);
    vv?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(reveal);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", schedule);
      vv?.removeEventListener("resize", schedule);
      vv?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      root.removeAttribute("data-typing");
      clear();
    };
  }, []);
}
