"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { FeedShell } from "./feed-shell";

export function beginCatalogChange() {
  window.dispatchEvent(new Event("ichiba:catalog-change"));
}

// Long feeds can contain hundreds of photos. Preserve offscreen card heights
// without mounting their contents a second time.
function snapshotFeed(node: HTMLElement): HTMLElement {
  if (node.hasAttribute("data-grid-item")) {
    const rect = node.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      const spacer = node.cloneNode(false) as HTMLElement;
      spacer.style.height = rect.height + "px";
      return spacer;
    }
  }
  if (!node.querySelector("[data-grid-item]")) return node.cloneNode(true) as HTMLElement;
  const copy = node.cloneNode(false) as HTMLElement;
  for (const child of node.childNodes) {
    copy.append(child instanceof HTMLElement ? snapshotFeed(child) : child.cloneNode(true));
  }
  return copy;
}

// Keep the outgoing feed visible until the incoming grid has pixels to show.
// The header and navigation stay live outside this layer.
export function CatalogTransition() {
  const path = usePathname();
  const layer = useRef<HTMLDivElement>(null);
  const snapshot = useRef<HTMLDivElement>(null);
  const [waiting, setWaiting] = useState(false);
  const current = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const host = layer.current!;
    const copy = snapshot.current!;
    const main = document.getElementById("main")!;

    function begin() {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches || !host.animate) return;
      current.current?.abort();
      const controller = new AbortController();
      current.current = controller;
      const { signal } = controller;
      host.hidden = false;
      const top = main.getBoundingClientRect().top;
      const clone = snapshotFeed(main);
      clone.removeAttribute("id");
      clone.removeAttribute("data-chrome");
      clone.style.marginTop = top - host.getBoundingClientRect().top + "px";
      clone.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
      copy.replaceChildren(clone);
      const delay = window.setTimeout(() => setWaiting(true), 260);
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      signal.addEventListener("abort", () => {
        clearTimeout(delay);
        clearTimeout(timeout);
        host.getAnimations().forEach((animation) => animation.cancel());
        host.hidden = true;
        copy.replaceChildren();
        setWaiting(false);
        current.current = null;
      });
      window.addEventListener("wheel", () => controller.abort(), { signal, passive: true });
      window.addEventListener("touchmove", () => controller.abort(), { signal, passive: true });
      signal.addEventListener("ready", () => {
        clearTimeout(delay);
        const fade = host.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 340, easing: "cubic-bezier(.35,0,.2,1)", fill: "forwards",
        });
        fade.onfinish = () => controller.abort();
      }, { once: true });
    }
    window.addEventListener("ichiba:catalog-change", begin);
    return () => {
      window.removeEventListener("ichiba:catalog-change", begin);
      current.current?.abort();
    };
  }, []);

  useLayoutEffect(() => {
    const pending = current.current;
    if (!pending) return;
    const { signal } = pending;
    if (path !== "/" && path !== "/resale") {
      pending.abort();
      return;
    }
    const main = document.getElementById("main")!;
    const observer = new MutationObserver(check);
    let deadline: number | undefined;
    function reveal() {
      window.clearTimeout(deadline);
      if (!signal.aborted) signal.dispatchEvent(new Event("ready"));
    }
    function check() {
      if (main.querySelector("[data-feed-loading]")) return;
      observer.disconnect();
      const images = Array.from(main.querySelectorAll<HTMLImageElement>("[data-grid-item] img[loading=eager]"));
      const visible = images.filter((image) => image.getBoundingClientRect().top < window.innerHeight);
      // Let slow photos finish behind their own placeholders once the grid is ready.
      deadline = window.setTimeout(reveal, 650);
      void Promise.allSettled(visible.map((image) => image.decode?.())).then(reveal);
    }
    observer.observe(main, { childList: true, subtree: true, attributeFilter: ["data-feed-loading"] });
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(deadline);
    };
    signal.addEventListener("abort", stop, { once: true });
    check();
    return stop;
  }, [path]);

  return (
    <div ref={layer} hidden inert aria-hidden className="catalog-transition bg-washi">
      <div ref={snapshot} />
      {waiting && <div className="absolute inset-0 bg-washi fade-in"><FeedShell /></div>}
    </div>
  );
}
