/**
 * A return path after sign-in: only a path on this site. Absolute URLs, protocol-relative «//host», backslashes and
 * control characters are refused so a link can't carry the visitor to another site (open redirect).
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || typeof next !== "string") return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\") || /[\u0000-\u001f\u007f]/.test(next)) return null;
  if (/\s/.test(next)) return null;
  try {
    const url = new URL(next, "https://ichiba.local");
    if (url.origin !== "https://ichiba.local") return null;
    if (url.pathname.startsWith("//") || /%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}
