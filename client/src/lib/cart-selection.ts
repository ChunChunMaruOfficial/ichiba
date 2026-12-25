import type { Card, CartGroup, DeliveryMethod } from "./types";

export const quantity = (item: Card) => item.cartSizes?.length || 1;
export const selectedSizes = (item: Card) => item.cartSizes?.length ? item.cartSizes : item.multiSize && item.size ? [item.size] : [];

export function selectCart(groups: CartGroup[], excluded: Set<string>) {
  return groups.flatMap((group) => {
    const items = group.items.filter(i => i.status === "PUBLISHED" && !excluded.has(i.id));
    if (!items.length) return [];
    const count = items.reduce((n, item) => n + quantity(item), 0);
    const subtotal = items.reduce((n, item) => n + (item.price ?? 0) * quantity(item), 0);
    const percent = group.bundleTiers.reduce((best, t) => count >= t.minItems ? Math.max(best, t.percent) : best, 0);
    const total = Math.floor(subtotal * (100 - percent) / 100);
    const methods: DeliveryMethod[] = ["IN_PERSON", "DELIVERY"];
    const deliveryOptions = methods.filter(m => items.every(i => (i.deliveryOptions ?? group.deliveryOptions).includes(m)));
    const remaining = group.seller.freeShippingFrom == null ? undefined : Math.max(0, group.seller.freeShippingFrom - total);
    const g = { ...group, remaining, items, deliveryOptions, subtotal, total, discountPercent: percent, discount: subtotal - total, availableCount: count };
    return [{ g, items }];
  });
}
