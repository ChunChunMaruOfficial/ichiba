import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { Deal } from "@/lib/types";
import { api } from "@/lib/api";
import { DealPanel } from "@/components/deal-panel";
import { PastOrders } from "./cart-rows";

vi.mock("@/lib/api", () => ({ api: vi.fn(async () => ({})), ApiError: Error }));
vi.mock("@/lib/money", () => ({ useMoney: () => ({ format: String }) }));
vi.mock("@/components/session", () => ({ useSession: () => ({}) }));
vi.mock("@/components/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/components/drag-row", () => ({ DragRow: ({ children }: { children: ReactNode }) => children }));
vi.mock("swr", () => ({ default: () => ({}) }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL() { return "blob:photo"; }
    static revokeObjectURL() {}
  });
});
afterEach(() => { window.history.replaceState(null, "", "/"); cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const order = {
  id: "order", number: 42, role: "buyer", status: "COMPLETED", deliveryMethod: "IN_PERSON",
  counterpart: { username: "shop" }, priceTotal: 100, listPriceTotal: 100,
  items: ["S", "M"].map(size => ({ id: "shirt", title: "Рубашка", size, orderItemId: size, canReview: true, dealPrice: 50 })),
} as unknown as Deal;

test("the receipt icon opens order details without review fields", () => {
  render(<DealPanel deal={order} onChange={vi.fn()} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Детали заказа" }));
  const modal = within(screen.getByRole("dialog"));
  expect(modal.getByText("Рубашка · S")).toBeTruthy();
  expect(modal.queryByRole("radiogroup")).toBeNull();
});

test("chat strip opens a seller decision and respects payment review", () => {
  const pending = { ...order, role: "seller", status: "PENDING_SELLER" } as Deal;
  const view = render(<DealPanel strip deal={pending} onChange={vi.fn()} />);
  expect(screen.getByText("Ждёт вашего ответа")).toBeTruthy();
  fireEvent.click(screen.getByText("Ответить →"));
  expect(screen.getByRole("button", { name: "Принять" })).toBeTruthy();
  view.unmount();
  render(<DealPanel strip deal={{ ...pending, status: "WAITING_HANDOVER", deliveryMethod: "DELIVERY",
    erip: { status: "review", url: null, receiptId: "id" } }} onChange={vi.fn()} />);
  expect(screen.getByText("Проверьте чек")).toBeTruthy();
  expect(screen.queryByText("Указать трек →")).toBeNull();
});

test("a seller can respond to a pending order", () => {
  render(<DealPanel deal={{ ...order, role: "seller", status: "PENDING_SELLER" }} onChange={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Детали заказа" }));
  expect(screen.getByRole("button", { name: "Принять" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Отклонить" })).toBeTruthy();
});

test("cart reviews target the chosen order line, with removable previews", async () => {
  const update = vi.fn();
  render(<PastOrders orders={[order]} onChange={update} />);
  fireEvent.click(screen.getAllByRole("button", { name: "Отзыв" })[1]);
  const modal = within(screen.getByRole("dialog"));
  expect(modal.getByText("Рубашка · M")).toBeTruthy();
  fireEvent.click(modal.getByRole("radio", { name: "5 из 5" }));
  fireEvent.click(modal.getByText("По размеру"));
  fireEvent.change(modal.getByRole("textbox"), { target: { value: "Хорошо сидит" } });
  fireEvent.change(modal.getByLabelText("Добавить фото"), { target: { files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] } });
  fireEvent.click(modal.getByRole("button", { name: "Удалить x.jpg" }));
  fireEvent.click(modal.getByText("Оставить отзыв"));
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  const body = vi.mocked(api).mock.calls[0][1]?.body as FormData;
  expect(body.get("orderItemId")).toBe("M");
  expect(body.getAll("photos")).toHaveLength(0);
});

function fillReview(text: string) {
  fireEvent.click(screen.getByRole("radio", { name: "5 из 5" }));
  fireEvent.click(screen.getByText("По размеру"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
}

test("deal reviews show one line, retain drafts on back and submit only on the final step", async () => {
  window.history.replaceState(null, "", "/#review");
  const update = vi.fn();
  render(<DealPanel deal={order} onChange={update} />);
  expect(screen.getByText("1 из 2")).toBeTruthy();
  expect(screen.queryByText("Рубашка · M")).toBeNull();
  fireEvent.click(screen.getByText("Далее"));
  expect(screen.getByRole("alert").textContent).toBe("Поставьте оценку");
  fillReview("Первая");
  fireEvent.change(screen.getByLabelText("Добавить фото"), { target: { files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] } });
  fireEvent.click(screen.getByText("Далее"));
  expect(screen.queryByText("Рубашка · S")).toBeNull();
  expect(screen.getByText("2 из 2")).toBeTruthy();
  fillReview("Вторая");
  fireEvent.click(screen.getByText("Назад"));
  expect(screen.getByDisplayValue("Первая")).toBeTruthy();
  expect(screen.getByLabelText("Удалить x.jpg")).toBeTruthy();
  fireEvent.click(screen.getByText("Далее"));
  expect(screen.getByDisplayValue("Вторая")).toBeTruthy();
  expect(api).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Оставить отзыв"));
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  expect(vi.mocked(api).mock.calls.map(([, options]) => {
    const data = options?.body as FormData;
    return [data.get("orderItemId"), data.get("text"), data.getAll("photos").length];
  })).toEqual([["S", "Первая", 1], ["M", "Вторая", 0]]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("retry skips reviews already sent", async () => {
  window.history.replaceState(null, "", "/#review");
  vi.mocked(api).mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("offline"));
  render(<DealPanel deal={order} onChange={vi.fn()} />);
  fillReview("Первая");
  fireEvent.click(screen.getByText("Далее"));
  fillReview("Вторая");
  fireEvent.click(screen.getByText("Оставить отзыв"));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("Оставить отзыв"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(vi.mocked(api).mock.calls.map(([, options]) => (options?.body as FormData).get("orderItemId"))).toEqual(["S", "M", "M"]);
});

test("the review button next to a price opens only that variant and returns to the receipt", async () => {
  const update = vi.fn();
  render(<DealPanel deal={order} onChange={update} />);
  fireEvent.click(screen.getByRole("button", { name: "Детали заказа" }));
  fireEvent.click(screen.getByRole("button", { name: "Оставить отзыв — Рубашка · M" }));
  expect(screen.queryByText("Рубашка · S")).toBeNull();
  expect(screen.queryByText("Далее")).toBeNull();
  fillReview("Только размер M");
  fireEvent.click(screen.getByRole("button", { name: "Оставить отзыв" }));
  await waitFor(() => expect(update).toHaveBeenCalledOnce());
  expect(api).toHaveBeenCalledOnce();
  expect((vi.mocked(api).mock.calls[0][1]?.body as FormData).get("orderItemId")).toBe("M");
  expect(screen.getByText("Итого")).toBeTruthy();
});
