import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Card } from "@/lib/types";
import { api } from "@/lib/api";
import { guestCart } from "@/lib/guest-cart";
import { itemHref, itemIdFrom } from "@/lib/item-path";
import { CartButton, cartItems } from "./cart-button";

const session = vi.hoisted(() => ({ me: null as null | { id: string }, refresh: vi.fn() }));
vi.mock("./session", () => ({ useSession: () => session }));
vi.mock("./toast", () => ({ useToast: () => vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/api", () => ({ api: vi.fn(async () => ({})), ApiError: Error }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); guestCart.clear(); session.me = null; vi.clearAllMocks(); });

const card = { id: "100000001", status: "PUBLISHED", price: 70, seller: { id: "seller" } } as Card;
test("article URLs accept legacy UUIDs and numeric slugs", () => {
  const id = "12345678-abcd-4321-abcd-123456789012";
  expect(itemHref({ id: "100000001", slug: "shirt" })).toBe("/item/100000001-shirt");
  expect(itemIdFrom("100000001-shirt")).toBe("100000001");
  expect(itemIdFrom(id + "-shirt")).toBe(id);
  expect(itemIdFrom("99999999999")).toBeNull();
});
test("a legacy guest cart keeps the picked size after switching to articles", async () => {
  const legacy = "12345678-abcd-4321-abcd-123456789012";
  guestCart.add(legacy, "M");
  vi.mocked(api).mockResolvedValueOnce({ [legacy]: "100000001" });
  expect(await guestCart.resolveArticles()).toEqual([{ listingId: "100000001", size: "M" }]);
  expect(guestCart.has(legacy)).toBe(false);
});
test("only available, priced items from other sellers enter the look total", () => {
  expect(cartItems([card, { ...card, status: "SOLD" }, { ...card, priceNegotiable: true }, { ...card, saleType: "AUCTION" }])).toEqual([card]);
  expect(cartItems([card], "seller")).toEqual([]);
});
test("guest can add an entire look after picking a size", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  render(<CartButton items={[card, { ...card, id: "100000002", title: "Куртка", multiSize: true, sizeSystem: "ALPHA", stockSizes: ["XS", "M"] }]} />);
  fireEvent.click(screen.getByRole("button", { name: "В корзину" }));
  const modal = within(await screen.findByRole("dialog"));
  const submit = modal.getByRole("button", { name: "В корзину" }) as HTMLButtonElement;
  expect(submit.disabled).toBe(true);
  fireEvent.click(modal.getByRole("button", { name: "M 44" }));
  fireEvent.click(submit);
  await waitFor(() => expect(guestCart.items()).toEqual([{ listingId: "100000002", size: "M" }, { listingId: "100000001", size: null }]));
});
test("signed-in cart uses articles for all pieces", async () => {
  session.me = { id: "buyer" };
  render(<CartButton items={[card, { ...card, id: "100000002" }]} />);
  fireEvent.click(screen.getByRole("button", { name: "В корзину" }));
  await waitFor(() => expect(session.refresh).toHaveBeenCalledOnce());
  expect(vi.mocked(api).mock.calls.map(([url]) => url)).toEqual(["/cart/100000001", "/cart/100000002"]);
});
