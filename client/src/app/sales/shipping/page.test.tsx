import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import Page from "./page";

const desk = vi.hoisted(() => ({ rows: [] as unknown[], next: null }));
vi.mock("swr", () => ({ default: () => ({ data: desk }) }));
vi.mock("@/components/require-auth", () => ({
  RequireAuth: ({ children }: { children: (me: { id: string }) => ReactNode }) => children({ id: "seller" }),
}));
vi.mock("@/components/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/components/shipping", () => ({
  useShippingProfile: () => ({}),
  carriers: { CDEK: "СДЭК" },
  chip: () => "",
  card: "",
}));
afterEach(() => {
  cleanup();
  desk.rows = [];
});

test("empty desk hides shipping filters", () => {
  render(<Page />);
  expect(screen.getByText("Отправлений пока нет")).toBeTruthy();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.queryByText("К отправке")).toBeNull();
});

test("orders in transit keep the tabs and allow resetting the carrier", () => {
  // jsdom has no scrolling implementation.
  HTMLElement.prototype.scrollIntoView = vi.fn();
  desk.rows = [{ id: "1", number: 1, status: "IN_TRANSIT", items: [], deliveryLog: [] }];
  render(<Page />);
  expect(screen.getByText("Нет заказов к отправке")).toBeTruthy();
  const carrier = screen.getByRole("combobox", { name: "Служба" });
  fireEvent.click(carrier);
  fireEvent.click(screen.getByRole("option", { name: "СДЭК" }));
  fireEvent.click(screen.getByText("Сбросить фильтры"));
  expect(carrier.textContent).toContain("Все службы");
});

test("returns show the latest event without dispatch controls", () => {
  desk.rows = [
    {
      id: "2",
      number: 2,
      status: "COMPLETED",
      items: [],
      deliveryLog: [{ code: "RETURN", title: "Запрошен возврат" }],
    },
  ];
  render(<Page />);
  fireEvent.click(screen.getByText("Возвраты"));
  expect(screen.getByText("Запрошен возврат")).toBeTruthy();
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByText("Передать треки")).toBeNull();
});
