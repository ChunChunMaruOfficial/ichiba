"use client";

import type { Card } from "@/lib/types";
import { Button, Modal } from "./ui";
import { SizeLabel } from "./size-chart";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { guestCart } from "@/lib/guest-cart";
import { useSession } from "./session";
import { useToast } from "./toast";

function useAddCart() {
  const { me, loading, refresh } = useSession();
  const router = useRouter();
  const toast = useToast();
  const [adding, setAdding] = useState(false);

  async function add(items: { id: string; size?: string }[]) {
    if (loading || adding || !items.length) return;
    setAdding(true);
    try {
      const results = await Promise.allSettled(items.map(async ({ id, size }) => {
        if (me) return api("/cart/" + id, { body: { size } });
        if (!guestCart.has(id) && guestCart.items().length >= 50) throw new Error("Корзина заполнена");
        guestCart.add(id, size);
      }));
      const failed = results.filter(r => r.status === "rejected");
      const count = items.length - failed.length;
      if (me && count) void refresh();
      const reason = failed[0]?.reason;
      const message = reason instanceof ApiError || (!me && reason instanceof Error) ? reason.message : "Не удалось добавить в корзину";
      toast(!count ? message : items.length === 1 ? "В корзине" : "В корзине " + count + " из " + items.length + (failed.length ? ". " + message : ""), {
        tone: failed.length ? "error" : "default",
        action: count ? { label: "Открыть корзину", onClick: () => router.push("/cart") } : undefined,
      });
    } finally {
      setAdding(false);
    }
  }

  return { add, busy: adding || loading };
}

export function cartItems(cards: Card[], userId?: string) {
  return cards.filter(c => c.status === "PUBLISHED" && c.seller.id !== userId && !c.priceNegotiable && c.saleType !== "AUCTION" && !c.auction && c.price != null);
}

export function CartButton({ items, className, label = "В корзину" }: { items: Card[]; className?: string; label?: string }) {
  const { add, busy } = useAddCart();
  const [open, setOpen] = useState(false);
  const [sizes, setSizes] = useState<Record<string, string>>({});
  const choices = items.filter(c => c.multiSize);
  const submit = () => {
    setOpen(false);
    void add(items.map(c => ({ id: c.id, size: c.multiSize ? sizes[c.id] : undefined })));
  };
  return (
    <>
      <button type="button" disabled={busy || !items.length} onClick={() => choices.length ? setOpen(true) : submit()} className={className}>
        {label}
      </button>
      {open && (
        <Modal open onClose={() => setOpen(false)} title={choices.length > 1 ? "Выберите размеры" : "Выберите размер"}>
          {choices.map(c => (
            <fieldset key={c.id} className="mb-5">
              <legend className="mb-2 font-medium">{c.title}</legend>
              <div className="flex flex-wrap gap-2">
                {c.stockSizes?.map(size => (
                  <button key={size} type="button" aria-pressed={sizes[c.id] === size}
                    className="chip min-h-11 min-w-12 px-2" onClick={() => setSizes({ ...sizes, [c.id]: size })}>
                    <SizeLabel system={c.sizeSystem ?? null} value={size} />
                  </button>
                ))}
              </div>
            </fieldset>
          ))}
          <Button block disabled={busy || choices.some(c => !c.stockSizes?.includes(sizes[c.id]))} onClick={submit}>{label}</Button>
        </Modal>
      )}
    </>
  );
}
