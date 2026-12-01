"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

/** The host keeps the document alive across client-side navigation. */
export function TelegramBack() {
  const path = usePathname();
  const router = useRouter();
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
