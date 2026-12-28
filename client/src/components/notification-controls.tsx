"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { useToast } from "./toast";
import { IconBag, IconBell, IconCheckCircle, IconFlag, IconHanger, IconHeart, IconMessage, IconPencil, IconSparkle, IconTag, IconTruck, IconUsers, IconX } from "./ui";

function category(type: string) {
  if (type.startsWith("review_")) return [Star, "Отзывы", "bg-warn-soft text-warn"] as const;
  if (type.startsWith("dispute_") || /_(declined|cancelled|rejected|failed|blocked|expired)$/.test(type)) return [IconFlag, "Требует внимания", "bg-danger-soft text-danger"] as const;
  if (type.startsWith("brand_") || type.startsWith("catalog_")) return [IconSparkle, "Бренды и каталог", "bg-ok/10 text-ok"] as const;
  if (type.startsWith("journal_")) return [IconPencil, "Журнал", "bg-indigo/10 text-indigo"] as const;
  if (type === "deal_delivery" || type === "deal_in_transit" || type === "deal_handed_over") return [IconTruck, "Доставка и передача", "bg-indigo/10 text-indigo"] as const;
  if (type === "request_accepted" || type === "deal_completed") return [IconCheckCircle, "Подтверждение сделки", "bg-ok/10 text-ok"] as const;
  if (type.startsWith("request_")) return [IconBag, "Заказы", "bg-indigo/10 text-indigo"] as const;
  if (type.startsWith("auction_")) return [Gavel, "Аукционы", "bg-warn-soft text-warn"] as const;
  if (type.startsWith("offer_") || type === "price_drop") return [IconTag, "Цены и предложения", "bg-shu/10 text-shu"] as const;
  if (type.startsWith("item_")) return [IconHeart, "Избранное", "bg-shu/10 text-shu"] as const;
  if (type.startsWith("follow_")) return [IconUsers, "Подписки", "bg-indigo/10 text-indigo"] as const;
  if (type.startsWith("listing_")) return [IconHanger, "Объявления", "bg-indigo/10 text-indigo"] as const;
  if (type === "telegram_linked") return [IconMessage, "Telegram", "bg-indigo/10 text-indigo"] as const;
  return [IconBell, "Уведомление", "bg-ink/5 text-ink-2"] as const;
}

function Star() {
  return <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round"><path d="m12 2 3 6.4 7 1-5 4.9 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5-4.9 7-1Z" /></svg>;
}

function Gavel() {
  return <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d="m5 10 8-8 5 5-8 8zM11.5 8.5 22 19M3 21h11M6 18h5" /></svg>;
}

export function NotificationIcon({ type }: { type: string }) {
  const [Icon, label, tone] = category(type);
  return <span role="img" aria-label={label} title={label} className={"grid size-8 shrink-0 place-items-center rounded-full " + tone}><Icon className="size-[18px]" /></span>;
}

export function DeleteNotification({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const [pending, setPending] = useState(false);
  const toast = useToast();
  return (
    <button
      type="button"
      aria-label="Удалить уведомление"
      title="Удалить уведомление"
      disabled={pending}
      className="grid size-10 shrink-0 place-items-center rounded-full text-muted transition hover:bg-danger/10 hover:text-danger disabled:opacity-50"
      onClick={async () => {
        setPending(true);
        try {
          await api(`/notifications/${id}`, { method: "DELETE" });
          onDeleted();
        } catch {
          setPending(false);
          toast("Не удалось удалить уведомление. Попробуйте ещё раз.", { tone: "error" });
        }
      }}
    >
      <IconX className="size-4" />
    </button>
  );
}
