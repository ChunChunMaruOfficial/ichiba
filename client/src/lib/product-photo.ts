import type { PhotoUrls } from "./api";

// Keep the preload and both gallery layouts on the same resource. Fullscreen always uses the original large variant.
export const productSizes = "(min-width: 1440px) 800px, (min-width: 768px) 56vw, 100vw";
export const productSrcSet = (urls: PhotoUrls) => urls.m + " 640w, " + urls.l + " 1280w";
