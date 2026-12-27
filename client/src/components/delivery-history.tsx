"use client";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Deal } from "@/lib/types";
import { Button, Field, Input } from "./ui";
import { card } from "./shipping";
import { useToast } from "./toast";

export type DeliveryEvent = { code: string; title: string; details: string; at: string };
export function DeliveryHistory({ deal: d, refresh }: { deal: Deal & { deliveryLog?: DeliveryEvent[] }; refresh: () => void }) {
  const entries = d.deliveryLog ?? [];
  const [mode, choose] = useState(""),
    [details, change] = useState(""),
    [busy, wait] = useState(false);
  const seller = d.role === "seller";
  const toast = useToast();
  const actions: Record<string, string> = {};
  const latest = (keys: string[]) => entries.filter((e) => keys.includes(e.code)).at(-1)?.code;
  const pickup = latest(["PICKUP", "CANCEL_PICKUP"]) === "PICKUP";
  if (seller && d.status === "WAITING_HANDOVER") {
    if (pickup) actions.CANCEL_PICKUP = "Подтвердить отмену вызова";
    else actions.PICKUP = "Сообщить о вызове курьера";
  }
  if (seller && d.status === "IN_TRANSIT") {
    Object.assign(actions, { ARRIVED: "В отделении", COURIER: "У курьера", DELAY: "Задержка" });
    delete actions[latest(["ARRIVED", "COURIER", "DELAY"]) ?? ""];
  }
  const returns = ["COMPLETED", "RECEIVED", "DISPUTED"].includes(d.status);
  if (returns) {
    const state = latest(["RETURN", "WITHDRAW", "APPROVE", "DECLINE", "SENT_BACK", "RETURNED"]);
    if (!seller && !state) actions.RETURN = "Запросить возврат";
    if (state === "RETURN") {
      if (seller) Object.assign(actions, { APPROVE: "Согласовать возврат", DECLINE: "Отклонить" });
      else actions.WITHDRAW = "Отозвать запрос";
    }
    if (!seller && state === "APPROVE") actions.SENT_BACK = "Указать трек возврата";
    if (seller && state === "SENT_BACK") actions.RETURNED = "Подтвердить получение возврата";
  }
  const label: Record<string, string> = {
    PICKUP: "Дата и время приезда курьера",
    RETURN: "Причина возврата",
    APPROVE: "Адрес и условия обратной отправки",
    DECLINE: "Причина отказа",
    SENT_BACK: "Трек-номер возврата",
  };
  async function submit() {
    wait(true);
    try {
      await api("/shipping/" + d.id + "/events", { body: { code: mode, details } });
      choose("");
      change("");
      toast("Данные обновлены");
      refresh();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Не удалось обновить доставку", { tone: "error" });
    } finally {
      wait(false);
    }
  }
  if (!entries.length && !Object.keys(actions).length) return null;
  return (
    <section className={card + " grid gap-4 break-words"}>
      <h2 className="text-xl font-bold">{returns ? "Доставка и возврат" : seller && d.status === "WAITING_HANDOVER" ? "Вызов курьера" : "История доставки"}</h2>
      {entries.length > 0 && (
        <ol className="divide-y divide-line">
          {entries
            .slice()
            .reverse()
            .map((e, i) => (
              <li key={i} className="py-3">
                <time className="text-xs text-muted">{new Date(e.at).toLocaleString("ru-RU")}</time>
                <p className="font-medium">{e.title}</p>
                {e.details && <p className="text-sm text-ink-2">{e.details}</p>}
              </li>
            ))}
        </ol>
      )}
      {returns && (
        <p className="text-sm text-ink-2">
          Обратную доставку и возврат денег стороны оформляют самостоятельно.
        </p>
      )}
      {seller && d.status === "WAITING_HANDOVER" && (
        <p className="text-sm text-ink-2">
          Сначала {pickup ? "отмените вызов" : "вызовите курьера"} в службе доставки. Здесь можно сообщить об этом покупателю.
        </p>
      )}
      {seller && d.status === "IN_TRANSIT" && (
        <p className="text-sm text-ink-2">Уточните статус у перевозчика и сообщите покупателю.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {Object.entries(actions).map(([code, title]) => (
          <Button
            key={code}
            size="sm"
            disabled={busy}
            variant={mode === code ? "primary" : "secondary"}
            onClick={() => {
              choose(code);
              change("");
            }}
          >
            {title}
          </Button>
        ))}
      </div>
      {actions[mode] && (
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label={label[mode] ?? "Комментарий (необязательно)"} htmlFor="delivery-detail">
            <Input
              id="delivery-detail"
              value={details}
              required={!!label[mode]}
              maxLength={mode === "SENT_BACK" ? 40 : 240}
              onChange={(e) => change(e.target.value)}
            />
          </Field>
          <p className="text-xs text-muted">Запись появится у обеих сторон сделки.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy}>
              Подтвердить
            </Button>
            <Button type="button" variant="ghost" onClick={() => choose("")}>
              Отмена
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
