import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "@/lib/api";
import Page from "./page";

const session = vi.hoisted(() => ({ me: null as null | { id: string; username: string }, openAuth: vi.fn(), loading: false }));
vi.mock("@/components/session", () => ({ useSession: () => session }));
vi.mock("@/components/toast", () => ({ useToast: () => vi.fn() }));
vi.mock("@/lib/api", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/api")>(), api: vi.fn() }));
afterEach(() => { cleanup(); session.me = null; vi.clearAllMocks(); });

test("guests can sign in without requesting private reviews", () => {
  render(<Page />);
  fireEvent.click(screen.getByText("Войти"));
  expect(session.openAuth).toHaveBeenCalledOnce();
  expect(api).not.toHaveBeenCalled();
});

test("seller sees the reviewed item and can filter without a count field", async () => {
  session.me = { id: "seller", username: "shop" };
  const review = {
    id: "review", author: "buyer", rating: 5, text: "Отлично", tags: [], photos: [],
    listing: { id: "item", title: "Синяя рубашка" }, createdAt: new Date().toISOString(), isSeller: true, canReply: true,
  };
  vi.mocked(api).mockResolvedValueOnce({ items: [review], total: 1, avg: 5, metric: null })
    .mockResolvedValueOnce({ items: [], total: 0, avg: 5, metric: null });
  render(<SWRConfig value={{ provider: () => new Map() }}><Page /></SWRConfig>);
  expect(await screen.findByText("Синяя рубашка")).toBeTruthy();
  expect(screen.getByRole("button", {name: "Ответить"})).toBeTruthy();
  fireEvent.click(screen.getByText("1–2 звезды"));
  expect(await screen.findByText("Нет отзывов по этому фильтру")).toBeTruthy();
  expect(api).toHaveBeenCalledWith("/seller/reviews?filter=low&page=1");
  expect(screen.queryByText("Синяя рубашка")).toBeNull();
});
