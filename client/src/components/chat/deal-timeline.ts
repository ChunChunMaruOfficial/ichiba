import { DELIVERY_LABEL } from "@/lib/labels";
import type { ChatMessage, Deal, RequestStatus } from "@/lib/types";

const labels: Record<RequestStatus, string> = {
  CREATED: "Заказ создан",
  PENDING_SELLER: "Ожидается ответ продавца",
  ACCEPTED: "Цена согласована",
  DECLINED: "Продавец отклонил заказ",
  COUNTER_OFFERED: "Предложена встречная цена",
  WAITING_PAYMENT: "Ожидается оплата",
  WAITING_HANDOVER: "Заказ подтверждён",
  HANDED_OVER: "Продавец передал товар",
  IN_TRANSIT: "Заказ отправлен",
  RECEIVED: "Заказ получен",
  COMPLETED: "Сделка завершена",
  CANCELLED: "Заказ отменён",
  DISPUTED: "Открыт спор",
};

type Notice = { id: string; createdAt: string; dealNotice: string };

export function dealTimeline(messages: ChatMessage[], deal: Deal | undefined, hasMore: boolean, format: (price: number) => string): (ChatMessage | Notice)[] {
  if (!deal) return messages;
  const from = hasMore && messages.length ? Date.parse(messages[0].createdAt) : -Infinity;
  const notes: Notice[] = [];
  const recorded = messages.filter((m) => m.orderEvent && m.body.startsWith("№" + deal.number + " · "));
  const enriched = new Map<string, string>();
  const add = (at: string, key: string, ...parts: (string | null | undefined)[]) => {
    if (!(Date.parse(at) >= from)) return;
    if (!key.startsWith("delivery-")) {
      const existing = recorded.find((m) => Math.abs(Date.parse(m.createdAt) - Date.parse(at)) < 1000);
      if (existing) {
        const extra = key === "created" ? [format(deal.priceTotal)] : parts.slice(1);
        const detail = extra.filter((part) => part && !existing.body.includes(part));
        if (detail.length) enriched.set(existing.id, [existing.body, ...detail].join(" · "));
        return;
      }
    }
    notes.push({ id: "deal-" + deal.id + "-" + key, createdAt: at, dealNotice: ["№" + deal.number, ...parts].filter(Boolean).join(" · ") });
  };
  const events = deal.events ?? [];
  const created = events.find((e) => e.status === "CREATED");
  add(created?.at ?? deal.createdAt, "created", labels.CREATED, format(deal.priceTotal),
    events.some((e) => e.status === "PENDING_SELLER") ? labels.PENDING_SELLER : null);
  events.forEach((e, i) => {
    if (e.status === "CREATED" || e.status === "PENDING_SELLER") return;
    const handover = e.status === "WAITING_HANDOVER";
    const acceptedTogether = e.status === "ACCEPTED" && events.some((next) =>
      next.status === "WAITING_HANDOVER" && Math.abs(Date.parse(next.at) - Date.parse(e.at)) < 1000);
    if (acceptedTogether && !e.reason) return;
    add(e.at, "status-" + i, acceptedTogether ? "Продавец принял заказ" : labels[e.status],
      handover ? DELIVERY_LABEL[deal.deliveryMethod] : null,
      handover ? (deal.erip ? "ЕРИП" : "Оплата при получении") : null,
      e.status === "IN_TRANSIT" && deal.trackingNumber ? "Трек " + deal.trackingNumber : null,
      e.reason);
  });
  if (deal.completedAt && !events.some((e) => e.status === "COMPLETED")) add(deal.completedAt, "completed", labels.COMPLETED);
  deal.deliveryLog?.forEach((e, i) => add(e.at, "delivery-" + i, e.title, e.details));
  const rows = messages.map((m) => enriched.has(m.id) ? { ...m, body: enriched.get(m.id)! } : m);
  return [...rows, ...notes].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}
