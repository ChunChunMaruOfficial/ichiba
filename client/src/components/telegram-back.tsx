"use client";
import { usePathname, useRouter } from "next/navigation";
import { rememberPocket, useTelegramShop } from "@/lib/telegram-shop";
import { useEffect, useLayoutEffect } from "react";

/** The host keeps the document alive across client-side navigation. */
export function TelegramBack() {
  const path = usePathname();
  const router = useRouter();
  const embedded = useTelegramShop();
  useLayoutEffect(() => {
    if (!embedded) return;
    rememberPocket();
    const destination = (url:URL) => {
      if (url.origin !== location.origin || url.search) return;
      if (url.pathname === "/") return "/telegram";
      if (url.pathname === "/resale") return "/telegram?market=resale";
      if (url.pathname === "/search") return "/telegram?market=brands";
    };
    const target = destination(new URL(location.href));
    if (target) router.replace(target);
    function navigate(e:MouseEvent) {
      const a = e.target instanceof Element && e.target.closest("a");
      if (!(a instanceof HTMLAnchorElement) || !a.href || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
      const next = destination(new URL(a.href));
      if (!next) return;
      e.preventDefault();
      e.stopPropagation();
      router.push(next);
    }
    document.addEventListener("click",navigate,true);
    return ()=>document.removeEventListener("click",navigate,true);
  },[embedded,path,router]);
  useEffect(() => {
    const app = (
      window as Window & {
        Telegram?: {
          WebApp?: {
            initData?: string;
            BackButton?: {
              show(): void;
              hide(): void;
              onClick(fn: () => void): void;
              offClick(fn: () => void): void;
            };
          };
        };
      }
    ).Telegram?.WebApp;
    const back = app?.BackButton;
    if (!app?.initData || !back) return;
    if (path === "/telegram") {
      back.hide();
      return;
    }
    const goBack = () => router.back();
    back.show();
    back.onClick(goBack);
    return () => {
      back.offClick(goBack);
      back.hide();
    };
  }, [path, router]);
  return null;
}
