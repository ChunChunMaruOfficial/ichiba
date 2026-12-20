import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { keyboardGeometry, useKeyboardInsets } from "./keyboard";
import { usePageScrollLock } from "./scroll-lock";

const viewport = { layoutHeight: 800, visibleHeight: 800, offsetTop: 0, scale: 1, restingHeight: 800, focused: true, wasOpen: false };

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("the keyboard uses the visible height even when Safari pans the viewport above it", () => {
  expect(keyboardGeometry({ ...viewport, visibleHeight: 430 })).toEqual({ top: 0, height: 430, bottom: 370 });
  expect(keyboardGeometry({ ...viewport, visibleHeight: 430, offsetTop: 370 })).toEqual({ top: 370, height: 430, bottom: 0 });
  expect(keyboardGeometry({ ...viewport, visibleHeight: 430, focused: false, wasOpen: true })).not.toBeNull();
  expect(keyboardGeometry({ ...viewport, focused: false, wasOpen: true })).toBeNull();
  expect(keyboardGeometry({ ...viewport, visibleHeight: 430, scale: 1.5 })).toBeNull();
  expect(keyboardGeometry({ ...viewport, visibleHeight: 780 })).toBeNull();
});

test("legacy WebViews that resize the layout still supply the remaining sheet height", () => {
  expect(keyboardGeometry({ ...viewport, layoutHeight: 480, visibleHeight: 480 })).toEqual({ top: 0, height: 480, bottom: 0 });
  expect(keyboardGeometry({ ...viewport, layoutHeight: 740, visibleHeight: 740 })).toBeNull();
});

test("resizing a desktop window with a focused field does not look like a keyboard", () => {
  vi.useFakeTimers();
  const vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
  vi.stubGlobal("visualViewport", vv);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const Page = () => { useKeyboardInsets(); return <input aria-label="Поиск" />; };
  render(<Page />);
  act(() => {
    screen.getByRole("textbox").focus();
    vi.advanceTimersByTime(20);
    vi.stubGlobal("innerHeight", 550);
    vv.height = 550;
    window.dispatchEvent(new Event("resize"));
    vi.advanceTimersByTime(30);
  });
  expect(document.documentElement.hasAttribute("data-keyboard")).toBe(false);
});

test("focusing a lower field scrolls the sheet itself and keeps the lock until the last overlay closes", () => {
  vi.useFakeTimers();
  const vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
  vi.stubGlobal("visualViewport", vv);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});

  const Overlay = () => { usePageScrollLock(true); return null; };
  const Page = ({ second }: { second: boolean }) => {
    useKeyboardInsets();
    return <>
      <Overlay />
      {second && <Overlay />}
      <div data-sheet-scroll data-testid="scroller"><input aria-label="Цена" /></div>
    </>;
  };
  const view = render(<Page second />);
  const field = screen.getByRole("textbox", { name: "Цена" });
  const scroller = screen.getByTestId("scroller");
  vi.spyOn(scroller, "getBoundingClientRect").mockReturnValue({ top: 50, bottom: 400, height: 350 } as DOMRect);
  vi.spyOn(field, "getBoundingClientRect").mockReturnValue({ top: 440, bottom: 490, height: 50 } as DOMRect);

  act(() => {
    field.focus();
    vv.height = 450;
    vv.dispatchEvent(new Event("resize"));
    vi.advanceTimersByTime(50);
  });
  const root = document.documentElement;
  expect(root.hasAttribute("data-keyboard")).toBe(true);
  expect(root.style.getPropertyValue("--vvh")).toBe("450px");
  expect(scroller.scrollTop).toBeGreaterThan(0);
  expect(scroll).not.toHaveBeenCalled();

  view.rerender(<Page second={false} />);
  expect(root.hasAttribute("data-scroll-locked")).toBe(true);
  act(() => {
    field.blur();
    vi.advanceTimersByTime(30);
  });
  expect(root.hasAttribute("data-keyboard")).toBe(true);
  act(() => {
    vv.height = 800;
    vv.dispatchEvent(new Event("resize"));
    vi.advanceTimersByTime(30);
  });
  expect(root.hasAttribute("data-keyboard")).toBe(false);
  expect(root.style.getPropertyValue("--vvh")).toBe("");
  view.unmount();
  expect(root.hasAttribute("data-scroll-locked")).toBe(false);
});

test.each(["overlay", "pan", "resize"])("sheet keeps its layout when keys %s", (mode) => {
  vi.useFakeTimers();
  const vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
  const keyboard = Object.assign(new EventTarget(), { overlaysContent: false, boundingRect: { top: 800, height: 0 } });
  vi.stubGlobal("visualViewport", vv);
  vi.stubGlobal("innerHeight", 800);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.stubGlobal("navigator", { virtualKeyboard: mode === "overlay" ? keyboard : undefined });
  function Sheet() {
    useKeyboardInsets();
    return <div data-sheet-viewport><div data-sheet-scroll data-testid="body"><input /></div></div>;
  }
  render(<Sheet />);
  const field = screen.getByRole("textbox");
  const body = screen.getByTestId("body");
  vi.spyOn(body, "getBoundingClientRect").mockImplementation(() =>
    ({ top: 140 + vv.offsetTop, bottom: 720 + vv.offsetTop, height: 580 }) as DOMRect);
  vi.spyOn(field, "getBoundingClientRect").mockImplementation(() =>
    ({ top: 560 + vv.offsetTop, bottom: 610 + vv.offsetTop, height: 50 }) as DOMRect);
  act(() => {
    field.focus();
    if (mode === "overlay") {
      expect(keyboard.overlaysContent).toBe(true);
      keyboard.boundingRect = { top: 450, height: 350 };
      keyboard.dispatchEvent(new Event("geometrychange"));
    } else {
      if (mode === "resize") vi.stubGlobal("innerHeight", 450);
      vv.height = 450;
      vv.offsetTop = mode === "pan" ? 120 : 0;
      vv.dispatchEvent(new Event("resize"));
    }
    vi.advanceTimersByTime(60);
  });
  expect(document.documentElement.style.getPropertyValue("--sheet-layout-height")).toBe("800px");
  expect(body.style.getPropertyValue("--sheet-scroll-height")).toBe("580px");
  expect(body.style.getPropertyValue("--sheet-overlap")).toBe("270px");
  expect(body.scrollTop).toBe(172);
  act(() => {
    field.blur();
    keyboard.boundingRect = { top: 800, height: 0 };
    vi.stubGlobal("innerHeight", 800);
    vv.height = 800;
    vv.offsetTop = 0;
    vv.dispatchEvent(new Event("resize"));
    vi.advanceTimersByTime(60);
  });
  expect(keyboard.overlaysContent).toBe(false);
  expect(body.hasAttribute("data-keyboard-scroll")).toBe(false);
  expect(document.documentElement.style.getPropertyValue("--sheet-layout-height")).toBe("");
});
