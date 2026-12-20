import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import type { Card } from "@/lib/types";
import { Masonry } from "./masonry";

vi.mock("@/lib/prefs", () => ({ usePrefs: () => ({ prefs: { cardStyle: "minimal" } }) }));
vi.mock("./item-card", () => ({ ItemCard: ({ card }: { card: Card }) => <article>{card.title}</article> }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const items: Card[] = Array.from({ length: 16 }, (_, i) => ({
  id: String(i), title: `Товар ${i}`, price: 100, previousPrice: null, size: null, condition: null, brand: null,
  category: null, status: "PUBLISHED", cover: null, seller: { id: "seller", username: "brand" },
  isFavorite: false, publishedAt: null,
}));

test("the brand grid keeps four independent columns after hydration and a data refresh", () => {
  let resize: ResizeObserverCallback;
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: ResizeObserverCallback) { resize = callback; }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 1100 } as DOMRect);

  const container = document.body.appendChild(document.createElement("div"));
  const page = (cards: Card[]) => <Masonry items={cards} source="wardrobe" />;
  container.innerHTML = renderToString(page(items));
  const view = render(page(items), { container, hydrate: true });
  const grid = () => container.querySelector<HTMLElement>("[aria-busy]")!;
  const columnTitles = () => Array.from(grid().children, column => Array.from(column.querySelectorAll("article"), card => card.textContent));

  expect(grid().style.gridTemplateColumns).toBe("repeat(4, minmax(0, 1fr))");
  expect(columnTitles()).toEqual([
    ["Товар 0", "Товар 4", "Товар 8", "Товар 12"],
    ["Товар 1", "Товар 5", "Товар 9", "Товар 13"],
    ["Товар 2", "Товар 6", "Товар 10", "Товар 14"],
    ["Товар 3", "Товар 7", "Товар 11", "Товар 15"],
  ]);
  const first = screen.getByText("Товар 0");
  view.rerender(page(items.map(item => ({ ...item, price: 90 }))));
  expect(screen.getByText("Товар 0")).toBe(first);
  expect(screen.getAllByRole("article")).toHaveLength(16);

  const changeWidth = (width: number) => act(() => resize([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver));
  changeWidth(0);
  expect(grid().children).toHaveLength(4);
  changeWidth(500);
  expect(grid().children).toHaveLength(2);
  expect(screen.getAllByRole("article")).toHaveLength(16);
  changeWidth(1100);
  expect(grid().children).toHaveLength(4);
  expect(screen.getAllByRole("article")).toHaveLength(16);
  container.remove();
});
