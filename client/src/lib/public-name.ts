export const specializations: Record<string, string> = {
  ORIGINALS: "Новые оригиналы", VINTAGE: "Винтаж", SECOND_HAND: "Секонд-хенд",
  RESALE: "Реселл", MIXED: "Смешанный ассортимент",
};

export function shopLabel(code?: string | null) {
  return code && Object.hasOwn(specializations, code) ? specializations[code] : "Магазин";
}

export function profileTitle(s: { username: string; brand?: string | null; displayName?: string | null; isShop?: boolean; shopSpecialization?: string | null; city?: string | null }) {
  const nick = "@" + s.username;
  if (s.brand) return s.brand + " (" + nick + ")";
  if (s.isShop) return [s.displayName || nick, shopLabel(s.shopSpecialization), s.city].filter(Boolean).join(" · ");
  return s.displayName ? s.displayName + " (" + nick + ") — личный гардероб" : "Гардероб " + nick;
}
