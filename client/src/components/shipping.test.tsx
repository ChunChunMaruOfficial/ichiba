import { act, render, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useCheckoutShipping } from "./shipping";

vi.mock("swr", () => ({
  default: (key: string[] | null) => !key ? {} : ({
    data:
      key[0] === "/shipping/profile"
        ? {
            addresses: [
              {
                carrier: "EUROPOST",
                kind: "POINT",
                name: "Иван Иванов",
                address: "Пункт 7",
                city: "Минск",
                phone: "+375291234567",
              },
            ],
          }
        : {
            privateSeller: { carriers: ["EUROPOST"], payer: "SELLER" },
            brand: { carriers: ["EUROPOST"], payer: "BUYER" },
            other: { carriers: ["CDEK"], payer: "CHOICE" },
          },
  }),
}));

const sellers = ["privateSeller", "brand", "other"];

test("copying an address respects the destination seller's payer and carrier", () => {
  const { result } = renderHook(() => useCheckoutShipping("buyer", sellers, ""));
  expect(result.current.complete("privateSeller")).toBe(true);
  expect(result.current.compatible("privateSeller", "other")).toBe(false);
  expect(result.current.compatible("privateSeller", "brand")).toBe(true);
  act(() => result.current.copy("privateSeller", ["brand"]));
  expect(result.current.recipient("privateSeller").payer).toBe("SELLER");
  expect(result.current.recipient("brand")).toMatchObject({ address: "Пункт 7", payer: "BUYER" });
  expect(result.current.complete("other")).toBe(false);
});

test("reaching a brand's free shipping threshold changes only its own order", () => {
  const { result, rerender } = renderHook((brand: number) => useCheckoutShipping("buyer", sellers, "", { brand }), {
    initialProps: 10,
  });
  expect(result.current.recipient("brand").payer).toBe("BUYER");
  rerender(0);
  expect(result.current.recipient("brand").payer).toBe("SELLER");
  expect(result.current.recipient("other").payer).toBe("BUYER");
  rerender(1);
  expect(result.current.recipient("brand").payer).toBe("BUYER");
});

test("checkout defaults to the profile phone without replacing a saved recipient", () => {
  const { result, rerender } = renderHook((phone: string) => useCheckoutShipping("buyer", sellers, phone), { initialProps: "" });
  rerender("+375441234567");
  expect(result.current.recipient("other").phone).toBe("+375441234567");
  expect(result.current.recipient("brand").phone).toBe("+375291234567");
  expect(result.current.newPhone("brand")).toBe("");
  act(() => result.current.copy("brand", ["privateSeller"]));
  expect(result.current.newPhone("privateSeller")).toBe("");
});

test("a fixed delivery payer replaces the checkout switch", () => {
  const { result } = renderHook(() => useCheckoutShipping("buyer", sellers, ""));
  const view = render(result.current.render("privateSeller"));
  expect(view.queryByText("Доставку оплатит")).toBeNull();
  expect(view.getByText("Доставку оплачивает продавец")).toBeTruthy();
  view.rerender(result.current.render("brand"));
  expect(view.queryByText("Доставку оплатит")).toBeNull();
  expect(view.getByText("Доставку оплачиваете вы")).toBeTruthy();
  view.unmount();
});
