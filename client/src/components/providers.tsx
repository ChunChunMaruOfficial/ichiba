"use client";

import { useEffect } from "react";
import { SWRConfig } from "swr";
import { fetcher } from "@/lib/api";
import { useKeyboardInsets } from "@/lib/keyboard";
import { DialogProvider } from "./dialog";
import { MiniChat } from "./mini-chat";
import { PrefsSync } from "./prefs-sync";
import { SessionProvider } from "./session";
import { ToastProvider } from "./toast";

export function Providers({ children }: { children: React.ReactNode }) {
  useKeyboardInsets();
  useEffect(() => {
    function positionInk(event: PointerEvent) {
      if (!(event.target instanceof Element)) return;
      const choice = event.target.closest<HTMLElement>(".ink-choice, .chip, .cond-card");
      if (!choice) return;
      const rect = choice.getBoundingClientRect();
      choice.style.setProperty("--ink-x", event.clientX - rect.left + "px");
      choice.style.setProperty("--ink-y", event.clientY - rect.top + "px");
    }
    document.addEventListener("pointerdown", positionInk, true);
    return () => document.removeEventListener("pointerdown", positionInk, true);
  }, []);
  return (
    <SWRConfig value={{ fetcher, revalidateOnFocus: false, shouldRetryOnError: false, keepPreviousData: true }}>
      <ToastProvider>
        <DialogProvider>
          <SessionProvider>
            <PrefsSync />
            {children}
            <MiniChat />
          </SessionProvider>
        </DialogProvider>
      </ToastProvider>
    </SWRConfig>
  );
}
