import { useCallback, useSyncExternalStore } from "react";

export function useCountdown(until: number) {
  const read = useCallback(() => Math.max(0, Math.ceil((until - Date.now()) / 1000)), [until]);
  const subscribe = useCallback((notify: () => void) => {
    if (!read()) return () => {};
    const id = window.setInterval(() => {
      notify();
      if (!read()) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [read]);
  return useSyncExternalStore(subscribe, read, () => 0);
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
