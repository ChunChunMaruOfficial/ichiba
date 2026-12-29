"use client";

import { useState } from "react";
import { ViewSwitch, type WardrobeView } from "./wardrobe-list";

export function usePageView(page: "sales" | "purchases" | "reviews") {
  const key = "ichiba:view:" + page;
  const [view, setView] = useState<WardrobeView>(() => {
    try { const stored = localStorage.getItem(key);
      return stored === "grid" || (!stored && page === "purchases") ? "grid" : "list"; }
    catch { return "list"; }
  });
  function change(next: WardrobeView) {
    setView(next);
    try { localStorage.setItem(key, next); } catch { /* Only keep the session choice. */ }
  }
  return { grid: view === "grid", switcher: <ViewSwitch view={view} onChange={change} /> };
}
