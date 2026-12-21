"use client";
import { usePathname } from "next/navigation";
import { useHydrated } from "./countdown";

let pocket = false;

export function rememberPocket() {
  pocket = true;
  try {
    sessionStorage.setItem("ichiba:pocket-path",location.pathname);
    if (location.hash.includes("tgWebAppData") || (window as Window & {Telegram?:{WebApp?:{initData?:string}}}).Telegram?.WebApp?.initData)
      sessionStorage.setItem("ichiba:pocket","1");
  } catch {}
}

export function pocketHome() {
  if (typeof window === "undefined") return "/";
  if (pocket || location.pathname.startsWith("/telegram")) return "/telegram";
  try { if (sessionStorage.getItem("ichiba:pocket") || (sessionStorage.getItem("ichiba:pocket-path")===location.pathname && (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming)?.type==="reload")) return "/telegram"; } catch {}
  return "/";
}

export function useTelegramShop() {
  const path = usePathname();
  const hydrated = useHydrated();
  const host = globalThis as typeof globalThis & { Telegram?: { WebApp?: { initData?: string } } };
  const embedded = hydrated && Boolean(host.Telegram?.WebApp?.initData);
  return embedded || (hydrated && pocketHome()==="/telegram") || path === "/telegram" || path.startsWith("/telegram/");
}
