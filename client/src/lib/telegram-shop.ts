"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export function useTelegramShop() {
  const path = usePathname();
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    const host = window as Window & { Telegram?: { WebApp?: { initData?: string } } };
    setEmbedded(Boolean(host.Telegram?.WebApp?.initData));
  }, [path]);
  return embedded || path === "/telegram" || path.startsWith("/telegram/");
}
