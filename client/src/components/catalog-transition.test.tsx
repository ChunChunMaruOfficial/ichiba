import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { beginCatalogChange, CatalogTransition } from "./catalog-transition";

let path = "/";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("./feed-shell", () => ({ FeedShell: () => <div data-testid="waiting" /> }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  path = "/";
});

test.each([false, true])("catalog waits for decoding and dissolves once, slow=%s", async (slow) => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const page = (item: string) => (
    <>
      <CatalogTransition />
      <main id="main"><div data-grid-item={item}><img alt="" loading="eager" /></div></main>
    </>
  );
  const view = render(page("old"));
  const layer = view.container.querySelector<HTMLElement>(".catalog-transition")!;
  const fade = { onfinish: () => {} };
  const animate = vi.fn(() => fade);
  Object.assign(layer, { animate, getAnimations: () => [] });
  act(() => {
    beginCatalogChange();
    beginCatalogChange();
  });
  const photo = view.container.querySelector<HTMLImageElement>("#main img")!;
  let resolve!: () => void;
  photo.decode = () => new Promise<void>((done) => { resolve = done; });
  path = "/resale";
  view.rerender(page("new"));
  act(() => vi.advanceTimersByTime(slow ? 300 : 60));
  expect(!!view.queryByTestId("waiting")).toBe(slow);
  expect(layer.querySelector('[data-grid-item="old"]')).toBeTruthy();
  expect(animate).not.toHaveBeenCalled();
  await act(async () => resolve());
  expect(animate).toHaveBeenCalledTimes(1);
  act(() => fade.onfinish());
  expect(layer.hidden).toBe(true);
  expect(layer.querySelector("[data-grid-item]")).toBeNull();
});
