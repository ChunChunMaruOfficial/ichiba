import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { collapseMessages, useTimeline } from "./timeline";
import type { ChatMessage } from "@/lib/types";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup() {
  let resize = () => {};
  vi.stubGlobal("ResizeObserver", class {
    constructor(onResize: () => void) { resize = onResize; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const el = document.createElement("div");
  el.innerHTML = '<ol><li><div data-mid="a"></div></li></ol>';
  const box = { height: 660, width: 390, content: 1500 };
  Object.defineProperties(el, {
    scrollHeight: { get: () => box.content },
    clientHeight: { get: () => box.height },
    clientWidth: { get: () => box.width },
  });
  el.scrollTo = vi.fn(({ top }) => { el.scrollTop = Math.max(0, top - box.height); }) as typeof el.scrollTo;
  const list = { current: el };
  const messages: ChatMessage[] = [{ id: "a", body: "Привет", createdAt: "2026-01-01", mine: false }];
  const hook = renderHook((items: ChatMessage[]) => useTimeline(list, true, items), { initialProps: messages });
  return { el, box, messages, hook, scroll: () => hook.result.current(el), resize: () => act(resize) };
}

test("a viewport scroll before resize on WebKit does not detach the last message", () => {
  const { el, box, scroll, resize } = setup();
  expect(el.scrollTop).toBe(840);
  box.height = 320;
  box.width = 350;
  box.content += 80;
  expect(scroll()).toBe(true);
  resize();
  expect(el.scrollTop).toBe(1260);
  box.content += 32;
  resize();
  expect(el.scrollTop).toBe(1292);
});

test("reading older messages survives resize and incoming messages, sending resumes following", () => {
  const { el, box, scroll, resize, hook, messages } = setup();
  el.scrollTop = 200;
  expect(scroll()).toBe(false);
  box.height = 310;
  resize();
  const next = [...messages, { ...messages[0], id: "b" }];
  hook.rerender(next);
  expect(el.scrollTop).toBe(200);
  hook.rerender([...next, { ...messages[0], mine: true, id: "tmp", pending: true }]);
  expect(el.scrollTop).toBe(1190);
});

test("reduced motion skips deletion animation", async () => {
  const { el } = setup();
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const row = el.querySelector("li")!;
  row.animate = vi.fn();
  await collapseMessages(el, new Set(["a"]));
  expect(row.animate).not.toHaveBeenCalled();
});
