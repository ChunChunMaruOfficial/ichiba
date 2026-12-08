/**
 * The page glides to its top — two thirds of a second, easing in and out, the way a «наверх» button does. Longer for
 * a longer way, within reason. Resolves when the top is reached (at once with reduced motion, or when the page is
 * already there). Used by the footer links and by a second tap on «Главная».
 */
export function glideToTop() {
  return new Promise<void>((resolve) => {
    const from = window.scrollY;
    if (from <= 0) return resolve();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.scrollTo(0, 0);
      return resolve();
    }
    // A short page takes half a second, a long one just under one.
    const duration = Math.min(900, Math.max(500, from / 3));
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const eased = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      window.scrollTo(0, Math.round(from * (1 - eased)));
      if (k < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

/** A second tap on «Главная» while on the home feed: the feed listens and loads itself afresh. */
export const HOME_REFRESH = "ichiba:home-refresh";

/**
 * A smooth glide to a #hash anchor: a link like «/terms#returns» lands on its section with an eased scroll instead
 * of a jump — the browser's instant jump gives no sense of where on the page you ended up. If we are already on the
 * page the hash speaks of, the scroll happens without a navigation; otherwise it runs right after the new page has
 * rendered (call once on mount). Honours prefers-reduced-motion: then it is the instant jump as usual. Falls back
 * to the jump when there is nothing to glide to.
 */
export function glideToHash(hash: string) {
  const id = decodeURIComponent(hash.replace(/^#/, ""));
  if (!id) return;
  let tries = 0;
  const seek = () => {
    // Sections render with the page; a mounted-but-not-yet-laid-out section is retried a couple of frames.
    const el = document.getElementById(id);
    if (!el) {
      if (++tries < 10) requestAnimationFrame(seek);
      return;
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.scrollIntoView();
      return;
    }
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  seek();
}
