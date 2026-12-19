import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { advanceChrome, settleChrome, useChromeMotion, type ChromeMotion } from "./chrome-motion";

const start = (progress = 0): ChromeMotion => ({ progress, direction: 0, distance: 0, intent: 0 });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  const root = document.documentElement;
  for (const name of ["data-scroll-locked", "data-typing", "data-keyboard", "data-chrome-tracking", "data-chrome-at-end"]) root.removeAttribute(name);
  for (const name of ["--chrome-shift", "--header-h"]) root.style.removeProperty(name);
});

test("short scroll events accumulate and start a proportional movement", () => {
  let motion = start();
  for (let i = 0; i < 3; i++) motion = advanceChrome(motion, 2, 100);
  expect(motion.progress).toBe(0);
  for (let i = 0; i < 17; i++) motion = advanceChrome(motion, 2, 100);
  expect(motion.progress).toBeCloseTo(0.34);
  expect(settleChrome(motion)).toBe(1);
});

test("a small reversal does not flicker, but a deliberate reversal returns the bars", () => {
  const moving = advanceChrome(start(), 40, 100);
  const jitter = advanceChrome(moving, -3, 100);
  expect(jitter.progress).toBe(moving.progress);
  expect(settleChrome(jitter)).toBe(1);
  const reverse = advanceChrome(jitter, -25, 100);
  expect(reverse.progress).toBeLessThan(moving.progress);
  expect(settleChrome(reverse)).toBe(0);
  expect(settleChrome(advanceChrome(start(1), -23, 100))).toBe(0);
});

test("the shared scroll state survives a keyboard or a dialog and resets on navigation", async () => {
  vi.useFakeTimers();
  const root = document.documentElement;
  let y = 100;
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => y);
  vi.spyOn(root, "clientHeight", "get").mockReturnValue(800);
  vi.spyOn(root, "scrollHeight", "get").mockReturnValue(2800);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(100);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const Header = ({ path }: { path: string }) => {
    const header = useRef<HTMLElement>(null);
    useChromeMotion(header, path);
    return <header ref={header} />;
  };
  const view = render(<Header path="/" />);
  const progress = () => Number(root.style.getPropertyValue("--chrome-shift"));
  const scroll = (to: number) => {
    act(() => {
      y = to;
      window.dispatchEvent(new Event("scroll"));
      vi.advanceTimersByTime(20);
    });
  };

  scroll(103);
  scroll(106);
  scroll(109);
  expect(progress()).toBeGreaterThan(0);
  expect(progress()).toBeLessThan(1);
  scroll(145);
  act(() => vi.advanceTimersByTime(150));
  expect(progress()).toBe(1);

  root.setAttribute("data-scroll-locked", "");
  root.setAttribute("data-keyboard", "");
  await act(async () => { await Promise.resolve(); });
  scroll(800);
  scroll(200);
  expect(progress()).toBe(1);
  root.removeAttribute("data-keyboard");
  root.removeAttribute("data-scroll-locked");
  await act(async () => { await Promise.resolve(); });
  scroll(175);
  expect(progress()).toBeLessThan(1);
  act(() => vi.advanceTimersByTime(150));
  expect(progress()).toBe(0);

  scroll(2000);
  expect(progress()).toBe(1);
  expect(root.hasAttribute("data-chrome-at-end")).toBe(true);
  view.rerender(<Header path="/resale" />);
  expect(progress()).toBe(0);
  expect(root.hasAttribute("data-chrome-at-end")).toBe(false);
});
