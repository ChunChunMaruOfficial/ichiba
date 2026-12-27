"use client";

import { useEffect } from "react";
import { api } from "./api";
import { useTelegramShop } from "./telegram-shop";

// No timer or per-page request. Background tabs and SWR polling never count.
export function useBrandVisit(brandId?: string) {
  const pocket = useTelegramShop();
  useEffect(() => {
    if (!brandId) return;
    let next = 0;
    function touch() {
      const now = Date.now();
      if (now < next || document.visibilityState !== "visible") return;
      next = now + 60_000;
      void api("/stats/visit", { body: { channel: pocket ? "bot" : "web" } }).catch(() => {
        next = Date.now() + 15_000;
      });
    }
    touch();
    document.addEventListener("visibilitychange", touch);
    window.addEventListener("pageshow", touch);
    window.addEventListener("pointerdown", touch, { passive: true, capture: true });
    window.addEventListener("keydown", touch, true);
    window.addEventListener("wheel", touch, { passive: true });
    return () => {
      document.removeEventListener("visibilitychange", touch);
      window.removeEventListener("pageshow", touch);
      window.removeEventListener("pointerdown", touch, true);
      window.removeEventListener("keydown", touch, true);
      window.removeEventListener("wheel", touch);
    };
  }, [brandId, pocket]);
}
