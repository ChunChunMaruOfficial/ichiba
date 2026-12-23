import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Gallery } from "./gallery";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test.each([2, 4])("fullscreen keeps %i slides mounted across rapid reversals", (count) => {
  vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
  class Observer {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(390);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
  vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute("aria-hidden") && this.parentElement ? Array.from(this.parentElement.children).indexOf(this) * 390 : 0;
  });

  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
    const style = computed(el);
    style.marginRight = "0px";
    return style;
  });
  const photos = Array.from({ length: count }, (_, order) => ({
    id: String(order), width: 800, height: 1000, order, isCover: order === 0, isDefect: false,
    urls: { s: "/small", m: "/medium", l: "/large-" + order },
  }));
  const onIndex = vi.fn();
  render(<Gallery title="Test" photos={photos} index={1} onIndex={onIndex} />);
  const cover = screen.getByAltText("Test");
  expect(cover.getAttribute("srcset")).toBe("/medium 640w, /large-0 1280w");
  expect(cover.getAttribute("fetchpriority")).toBe("high");
  fireEvent.click(screen.getByRole("button", { name: /^Открыть во весь экран$/ }));
  const dialog = screen.getByRole("dialog");
  const images = dialog.querySelectorAll("img");
  expect(images[0].getAttribute("loading")).toBe("eager");
  expect(images[0].getAttribute("src")).toBe("/large-0");
  const next = within(dialog).getByRole("button", { name: "Следующее фото" });
  fireEvent.click(next);
  fireEvent.click(next);
  fireEvent.keyDown(document, { key: "ArrowLeft" });
  const selected = 2 % count;
  expect(dialog.textContent).toBe((selected + 1) + " / " + count);
  expect(dialog.querySelectorAll("img")[selected]).toBe(images[selected]);
  const point = (clientX: number) => ({ clientX, clientY: 200 });
  const slide = images[selected];
  fireEvent.touchStart(slide, { touches: [point(350)] });
  fireEvent.touchMove(slide, { touches: [point(70)], cancelable: true });
  fireEvent.touchEnd(slide, { touches: [], changedTouches: [point(70)] });
  const swiped = (selected + 1) % count;
  expect(dialog.textContent).toBe((swiped + 1) + " / " + count);
  expect(onIndex).not.toHaveBeenCalled();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(onIndex).toHaveBeenCalledWith(swiped);
});
