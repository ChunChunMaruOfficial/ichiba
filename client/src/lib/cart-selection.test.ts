import { expect, it } from "vitest";
import { selectCart } from "./cart-selection";
import type { CartGroup } from "./types";

const group = {
  seller: { freeShippingFrom: 100 },
  items: [
    { id: "a", price: 55, status: "PUBLISHED", cartSizes: ["S", "M"], deliveryOptions: ["DELIVERY"] },
    { id: "b", price: 25, status: "PUBLISHED", deliveryOptions: ["IN_PERSON"] },
    { id: "c", price: 100, status: "SOLD" },
  ],
  bundleTiers: [{ minItems: 2, percent: 10 }],
} as unknown as CartGroup;

it("counts each size and recalculates delivery for the selection", () => {
  expect(selectCart([group], new Set(["b"]))[0].g).toMatchObject({
    availableCount: 2, subtotal: 110, total: 99, remaining: 1, deliveryOptions: ["DELIVERY"],
  });
  expect(selectCart([group], new Set(["a"]))[0].g).toMatchObject({ total: 25, discount: 0 });
});

it("flags incompatible delivery and skips sellers with no selected live items", () => {
  expect(selectCart([group], new Set())[0].g.deliveryOptions).toEqual([]);
  expect(selectCart([group], new Set(["a", "b"]))).toEqual([]);
});
