"use client";
import { usePathname } from "next/navigation";
import { useHydrated } from "./countdown";

export function useTelegramShop() {
  const path = usePathname();
  const hydrated = useHydrated();
  const host = globalThis as typeof globalThis & { Telegram?: { WebApp?: { initData?: string } } };
  const embedded = hydrated && Boolean(host.Telegram?.WebApp?.initData);
  return embedded || path === "/telegram" || path.startsWith("/telegram/");
}
