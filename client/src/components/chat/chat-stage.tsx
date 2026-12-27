"use client";
import { useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { useToast } from "@/components/toast";

const labels = {
  DISCUSSION: "Обсуждают вещь", PRICE: "Обсуждают цену", AGREED: "Договорились",
  DELIVERY: "Уточняют передачу", SENT: "Продавец сообщил об отправке", RECEIVED: "Покупатель сообщил о получении",
  ISSUE: "Возникла проблема", REFUSED: "В переписке есть отказ",
};
type Hint = { stage: keyof typeof labels | null; source: "ai" | "manual" | null };

export function ChatStage({ requestId }: { requestId: string }) {
  const path = "/requests/" + requestId + "/chat-stage";
  const { data, mutate } = useSWR<Hint>(path, () => api<Hint>(path), { shouldRetryOnError: false });
  const [busy, wait] = useState(false);
  const toast = useToast();
  if (!data?.source || (data.stage && !labels[data.stage])) return null;
  const manual = data.source === "manual";
  async function change(value: string) {
    wait(true);
    try {
      const saved = await api<Hint>(path, { method: "PUT", body: { stage: value || null } });
      await mutate(saved, { revalidate: !value });
    } catch {
      toast("Не удалось изменить пометку", { tone: "error" });
    } finally { wait(false); }
  }
  return (
    <label className="-my-2 flex flex-wrap items-baseline gap-x-1.5 text-xs text-ink-2">
      {manual ? "Ваша пометка" : data.stage ? "По переписке · ИИ" : "По переписке"}
      <span className="relative text-indigo underline decoration-dotted underline-offset-4">
        {data.stage ? labels[data.stage] : "Указать этап"}
        <select aria-label="Изменить пометку без изменения заказа" disabled={busy}
          className="absolute inset-0 size-full cursor-pointer opacity-0" value={data.stage ?? ""}
          onChange={e => void change(e.target.value)}>
          {!data.stage && <option disabled value="">Выберите этап</option>}
          {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          {manual && <option value="">Снова определять по переписке</option>}
        </select>
      </span>
    </label>
  );
}
