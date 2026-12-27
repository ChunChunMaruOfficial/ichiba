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
    const keyboard = (navigator as Navigator & {
      virtualKeyboard?: EventTarget & { overlaysContent: boolean; boundingRect: DOMRectReadOnly };
    }).virtualKeyboard;
    const originalOverlay = keyboard?.overlaysContent ?? false;
    let sheet: HTMLElement | null = null;
    let lift = 0;
    const coarse = window.matchMedia("(pointer: coarse)");
    let restingHeight = window.innerHeight;
    let width = window.innerWidth;
    let geometry: ReturnType<typeof keyboardGeometry> = null;
    let previousField: HTMLElement | null = null;
    let frame = 0;
    let reveal = 0;

    const releaseSheet = () => {
      sheet?.removeAttribute("data-keyboard-scroll");
      sheet?.style.removeProperty("--sheet-scroll-height");
      sheet?.style.removeProperty("--sheet-overlap");
      sheet?.closest<HTMLElement>("[data-sheet-viewport]")?.style.removeProperty("--sheet-lift");
      sheet = null;
      lift = 0;
      if (keyboard && keyboard.overlaysContent !== originalOverlay) keyboard.overlaysContent = originalOverlay;
    };

    const clearGeometry = () => {
      root.removeAttribute("data-keyboard");
      for (const name of ["--kb", "--vvh", "--vv-top", "--sheet-layout-height"]) root.style.removeProperty(name);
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
      root.toggleAttribute("data-typing", touchCapable && !!field);
      if (sizeChanged && sheet) {
        sheet.style.removeProperty("--sheet-scroll-height");
        sheet.style.removeProperty("--sheet-overlap");
        sheet.style.setProperty("--sheet-scroll-height", `${sheet.getBoundingClientRect().height}px`);
      }

      const keys = keyboard?.boundingRect;
      const visibleHeight = vv?.height ?? layoutHeight;
      const next = keyboardGeometry({
        layoutHeight, visibleHeight: keys?.height ? Math.min(visibleHeight, keys.top) : visibleHeight, offsetTop: vv?.offsetTop ?? 0,
        scale: vv?.scale ?? 1, restingHeight: touchCapable ? restingHeight : layoutHeight, focused: !!field, wasOpen: !!geometry,
      });
      const changed = sizeChanged || next?.height !== geometry?.height || next?.top !== geometry?.top || next?.bottom !== geometry?.bottom;
      const focusChanged = previousField !== field;
      previousField = field;
      geometry = next;

      if (!next) {
        cancelAnimationFrame(reveal);
        if (!field && sheet) releaseSheet();
        if (changed) {
          clearGeometry();
          sheet?.style.removeProperty("--sheet-overlap");
          sheet?.closest<HTMLElement>("[data-sheet-viewport]")?.style.removeProperty("--sheet-lift");
          lift = 0;
        }
        if (!field) restingHeight = layoutHeight;
        return;
      }
      if (changed) {
        root.style.setProperty("--sheet-layout-height", `${Math.max(restingHeight, layoutHeight)}px`);
        root.style.setProperty("--kb", `${next.bottom}px`);
        root.style.setProperty("--vvh", `${next.height}px`);
        root.style.setProperty("--vv-top", `${next.top}px`);
        root.setAttribute("data-keyboard", "");
      }
      if (field && (changed || focusChanged)) {
        cancelAnimationFrame(reveal);
        // Give the last field enough scroll range without moving the footer.
        reveal = requestAnimationFrame(() => {
          if (!geometry || document.activeElement !== field) return;
          if (sheet) {
            const bounds = sheet.getBoundingClientRect();
            const bottom = geometry.top + geometry.height;
            const minimum = Math.min(bounds.height, 144, geometry.height);
            // A short bottom sheet can be entirely behind the keyboard.
            const originalBottom = bounds.bottom + lift;
            lift = Math.max(0, bounds.top + lift + minimum - bottom);
            const viewport = sheet.closest<HTMLElement>("[data-sheet-viewport]");
            viewport?.style.setProperty("--sheet-lift", `${lift}px`);
            const overlap = Math.max(0, originalBottom - lift - bottom);
            sheet.style.setProperty("--sheet-overlap", `${overlap}px`);
          }
          keepFieldVisible(field, geometry.top, geometry.height);
        });
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const onFocus = () => {
      // Set the typing flag before the browser's focus-driven scroll event, so it cannot hide the header.
      const field = document.activeElement;
      if ((coarse.matches || navigator.maxTouchPoints > 0) && isTextField(field)) {
        root.setAttribute("data-typing", "");
        const scroller = field.closest<HTMLElement>("[data-sheet-scroll]");
        if (scroller !== sheet) {
          releaseSheet();
          sheet = scroller;
          if (sheet) {
            sheet.style.setProperty("--sheet-scroll-height", `${sheet.getBoundingClientRect().height}px`);
            sheet.setAttribute("data-keyboard-scroll", "");
            if (keyboard && window.top === window) keyboard.overlaysContent = true;
          }
        }
      }
      schedule();
    };

    // Safari may finish panning after the last keyboard resize. Re-read the
    // viewport at the end of the gesture and on back/forward cache restores.
    vv?.addEventListener("scrollend", schedule);
    window.addEventListener("pageshow", schedule);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", schedule);
    vv?.addEventListener("resize", schedule);
    vv?.addEventListener("scroll", schedule);
    keyboard?.addEventListener("geometrychange", schedule);
    window.addEventListener("resize", schedule);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(reveal);
      vv?.removeEventListener("scrollend", schedule);
      window.removeEventListener("pageshow", schedule);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", schedule);
      vv?.removeEventListener("resize", schedule);
      vv?.removeEventListener("scroll", schedule);
      keyboard?.removeEventListener("geometrychange", schedule);
      window.removeEventListener("resize", schedule);
      root.removeAttribute("data-typing");
      clearGeometry();
      releaseSheet();
    };
  }, []);
}
