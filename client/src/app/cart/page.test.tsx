import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import type { Card } from "@/lib/types";
import CartPage from "./page";

vi.mock("@/components/session", () => ({ useSession: () => ({ me: { id: "buyer" } }) }));
vi.mock("@/lib/guest-cart", () => ({ useGuestCart: () => [] }));
vi.mock("@/components/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/money", () => ({ useMoney: () => ({ format: (n: number) => n + " BYN" }) }));
vi.mock("@/components/shipping", () => ({ useCheckoutShipping: () => ({}) }));
vi.mock("@/components/avatar", () => ({ Avatar: () => null }));
vi.mock("./cart-rows", () => ({ ActiveOrders: () => null, PastOrders: () => null, Suggestions: () => null }));
vi.mock("@/components/masonry", () => ({
  Masonry: ({ items, overlay }: { items: Card[]; overlay: (item: Card) => ReactNode }) =>
    items.map(item => <div key={item.id}>{overlay(item)}</div>),
}));
vi.mock("@/components/shop/receipt", () => ({
  Receipt: ({ sum, compact }: { sum: string; compact?: boolean }) => compact ? null : <output>{sum}</output>,
}));
vi.mock("swr", () => ({
  default: (key: string) => {
    const seller = { id: "seller", username: "shop", brand: "Shop" };
    const items = ["Куртка", "Шарф"].map((title, index) => ({
      id: String(index), seller, title, status: "PUBLISHED", price: index ? 25 : 55,
    }));
    return key === "/cart" ? { data: { count: 2, groups: [{ seller, items, bundleTiers: [], deliveryOptions: ["IN_PERSON"] }] } } : {};
  },
}));

afterEach(cleanup);

test("cart checkboxes change the receipt and allow reselecting items", () => {
  render(<CartPage />);
  const jacket = screen.getByRole("checkbox", { name: "Выбрать «Куртка»" }) as HTMLInputElement;
  expect(jacket.checked).toBe(true);
  expect(screen.getByText("80 BYN")).toBeTruthy();
  fireEvent.click(jacket);
  expect(jacket.checked).toBe(false);
  expect(screen.getByText("25 BYN")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "Выбрать «Шарф»" }));
  expect(screen.getByText("Выберите вещи для оформления")).toBeTruthy();
  expect(screen.queryByText("Выбрать всё")).toBeNull();
  fireEvent.click(jacket);
  fireEvent.click(screen.getByRole("checkbox", { name: "Выбрать «Шарф»" }));
  expect(jacket.checked).toBe(true);
  expect(screen.getByText("80 BYN")).toBeTruthy();
});
