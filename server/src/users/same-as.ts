import { z } from 'zod';

/**
 * The author's sameAs links (the «Автор» step in the editor, PATCH /users/me): only social networks from the list,
 * only https. A whitelist, not any https URL, because a profile link is a trust signal (E-E-A-T): it must lead
 * where a reader can actually check the author, not to a random or freshly-made page.
 */
export const SAME_AS_HOSTS = [
  'instagram.com',
  't.me',
  'telegram.me',
  'vk.com',
  'tiktok.com',
  'youtube.com',
  'x.com',
  'twitter.com',
  'facebook.com',
  'threads.net',
  'pinterest.com',
  'ok.ru',
] as const;

/** A link the author card may show: https and a host from the whitelist (subdomains included). */
export const sameAsOk = (raw: string): boolean => {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    return (SAME_AS_HOSTS as readonly string[]).some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
};

/** Up to 5 links, each whitelisted; stored as typed (trimmed). */
export const SameAsDto = z
  .array(z.string().trim().min(1, 'Пустая ссылка').max(200, 'Слишком длинная ссылка'))
  .max(5, 'Не больше 5 ссылок')
  .refine((urls) => urls.every(sameAsOk), 'Ссылки — только на разрешённые соцсети (Instagram, Telegram, VK и др.) и только по https')
  .nullish();

/**
 * The author's display name: required before an article is submitted, 2–80 characters, one line, just the name —
 * no positions («Автор:»), no «admin», no email instead of a name (the obvious fake-identity marks).
 */
export const AuthorNameDto = z
  .string()
  .transform((s) => s.replace(/\s+/g, ' ').trim())
  .pipe(
    z
      .string()
      .min(2, 'Имя автора — от 2 символов')
      .max(80, 'Имя автора — до 80 символов')
      .refine((s) => !/^(admin|админ|модератор|author)$/i.test(s), 'Такое имя нельзя — укажите настоящее имя или название')
      .refine((s) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), 'Укажите имя, а не email'),
  )
  .nullish();
