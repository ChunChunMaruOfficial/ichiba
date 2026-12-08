"use client";

import { useEffect } from "react";
import { glideToHash } from "@/lib/glide";

/**
 * Mounted by server pages that sections link to with a hash (/terms#returns from the footer, the cart, checkout):
 * on arrival the page glides to that section instead of the browser's jump. Server pages cannot run effects
 * themselves (server-only imports), so this one-frame client helper does it.
 */
export function HashGlide() {
  useEffect(() => {
    if (window.location.hash) glideToHash(window.location.hash);
  }, []);
  return null;
}
