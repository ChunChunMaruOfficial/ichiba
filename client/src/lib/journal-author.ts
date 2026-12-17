/**
 * The «Автор» step of the editor (/journal/write): what the author card requires and what it may contain. The
 * whitelist mirrors the server's (server/src/users/same-as.ts) so the form says «нет» before the request does.
 */

export const SAME_AS_HOSTS = [
  "instagram.com",
  "t.me",
  "telegram.me",
  "vk.com",
  "tiktok.com",
  "youtube.com",
  "x.com",
  "twitter.com",
  "facebook.com",
  "threads.net",
  "pinterest.com",
  "ok.ru",
] as const;

/** The shortest bio a journal author may have: enough to say who writes, not a template line. */
export const AUTHOR_BIO_MIN = 50;
export const AUTHOR_BIO_MAX = 160;
export const SAME_AS_MAX = 5;
/** The display name's bounds: a name a reader can hold onto, not a nick or a job title. */
export const AUTHOR_NAME_MIN = 2;
export const AUTHOR_NAME_MAX = 80;

/** The name the author card requires: one line, 2–80, not a role mark, not "admin", not an email. */
export const authorNameError = (raw: string): string => {
  const s = raw.replace(/\s+/g, " ").trim();
  if (s.length < AUTHOR_NAME_MIN) return "Имя автора — от 2 символов";
  if (s.length > AUTHOR_NAME_MAX) return "Имя автора — до 80 символов";
  if (/^(admin|админ|модератор|author)$/i.test(s)) return "Такое имя нельзя — укажите настоящее имя или название";
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return "Укажите имя, а не email";
  return "";
};

/** https and a whitelisted social host (subdomains included) — the only links the author card shows. */
export const sameAsOk = (raw: string): boolean => {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    return (SAME_AS_HOSTS as readonly string[]).some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
};

/** Why a link is rejected, for the form's error line. */
export const sameAsError = (raw: string): string => {
  const s = raw.trim();
  if (!s) return "Пустая ссылка";
  if (!/^https:\/\//i.test(s)) return "Ссылка должна начинаться с https://";
  if (!sameAsOk(s)) return "Такую соцсеть нельзя — выберите из списка: Instagram, Telegram, VK, TikTok, YouTube, X, Facebook, Threads, Pinterest, Одноклассники";
  return "";
};

/** The label under a sameAs link: the host without www. */
export const sameAsLabel = (href: string) => {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
};
