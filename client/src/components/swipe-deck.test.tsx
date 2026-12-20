import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Card } from "@/lib/types";
import { SwipeDeck } from "./swipe-deck";

const mocks = vi.hoisted(() => ({ api: vi.fn(async () => ({})), push: vi.fn(), toast: vi.fn(), items: [] as Card[] }));
vi.mock("swr", () => ({ default: () => ({ data: { items: mocks.items }, mutate: vi.fn(), isLoading: false }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("./session", () => ({ useSession: () => ({ me: { id: "viewer" }, requireAuth: vi.fn() }) }));
vi.mock("./toast", () => ({ useToast: () => mocks.toast }));
vi.mock("@/lib/api", () => ({ api: mocks.api }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});

test("a second touch during a committed swipe cannot interrupt the exit or skip another card", () => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  mocks.items = ["first", "second", "third"].map(id => ({
    id, title: id, price: 100, previousPrice: null, size: null, condition: null, brand: null,
    category: null, status: "PUBLISHED", cover: null, seller: { id: "brand", username: "brand" },
    isFavorite: false, publishedAt: null,
  }));
  const onSwipe = vi.fn();
  render(<SwipeDeck context="swipe_mode" onSwipe={onSwipe} />);
  fireEvent.click(screen.getByRole("button", { name: "Нравится" }));
  act(() => vi.advanceTimersByTime(90));
  const card = screen.getByRole("article", { name: /first/ });
  const down = new MouseEvent("pointerdown", { bubbles: true, button: 0, clientX: 100 });
  Object.defineProperties(down, { pointerId: { value: 1 }, isPrimary: { value: true } });
  fireEvent(card, down);
  fireEvent.click(screen.getByRole("button", { name: "Не моё" }));
  act(() => vi.advanceTimersByTime(600));
  expect(screen.getByRole("article", { name: /second/ })).toBeTruthy();
  expect(onSwipe).toHaveBeenCalledTimes(1);
  expect(mocks.api).toHaveBeenCalledTimes(1);

  const next = screen.getByRole("article", { name: /second/ });
  Object.defineProperty(next, "setPointerCapture", { value: vi.fn() });
  const pointer = (type: string, x: number) => {
    const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x });
    Object.defineProperties(event, { pointerId: { value: 2 }, isPrimary: { value: true } });
    fireEvent(next, event);
  };
  pointer("pointerdown", 100);
  pointer("pointermove", 123);
  act(() => vi.advanceTimersByTime(32));
  expect(next.style.transform).toContain("23.0px");
  pointer("pointercancel", 123);
  act(() => vi.advanceTimersByTime(1500));
  expect(next.style.transform).toBe("");
  expect(onSwipe).toHaveBeenCalledTimes(1);
});
