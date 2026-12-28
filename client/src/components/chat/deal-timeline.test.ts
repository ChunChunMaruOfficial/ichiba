import { expect, test } from "vitest";
import type { ChatMessage, Deal } from "@/lib/types";
import { dealTimeline } from "./deal-timeline";

const at = (minute: number) => new Date(Date.UTC(2026, 1, 2, 12, minute)).toISOString();
const deal = {
  id: "order", number: 28, priceTotal: 184, deliveryMethod: "DELIVERY", trackingNumber: "ABC",
  createdAt: at(0), completedAt: at(5),
  events: ["CREATED", "PENDING_SELLER", "ACCEPTED", "WAITING_HANDOVER", "IN_TRANSIT", "COMPLETED"]
    .map((status, index) => ({ status, at: at([0, 0, 1, 1, 3, 5][index]) })),
  deliveryLog: [{ title: "В отделении", at: at(4) }],
} as unknown as Deal;
const messages = [{ id: "msg", createdAt: at(2), body: "Спасибо", notice: null }] as ChatMessage[];

test("order and delivery history interleaves with chat without duplicate status pairs", () => {
  const rows = dealTimeline(messages, deal, false, String);
  expect(rows.map((m) => "dealNotice" in m ? m.dealNotice : m.body)).toEqual([
    "№28 · Заказ создан · 184 · Ожидается ответ продавца",
    "№28 · Заказ подтверждён · Доставка · Оплата при получении",
    "Спасибо", "№28 · Заказ отправлен · Трек ABC", "№28 · В отделении", "№28 · Сделка завершена",
  ]);
});

test("older events wait for the corresponding page, and an order without messages still shows its history", () => {
  expect(dealTimeline(messages, deal, true, String)[0]).toBe(messages[0]);
  expect(dealTimeline([], deal, false, String)).toHaveLength(5);
  expect(dealTimeline(messages, undefined, false, String)).toBe(messages);
});

test("server order notes retain their ids and gain details without duplication", () => {
  const saved = [{ id: "one", createdAt: at(0), orderEvent: true, body: "№28 · Покупатель отправил запрос" }] as ChatMessage[];
  const rows = dealTimeline(saved, deal, false, String);
  expect(rows).toHaveLength(5);
  expect(rows[0]).toMatchObject({ id: "one", body: "№28 · Покупатель отправил запрос · 184" });
});
