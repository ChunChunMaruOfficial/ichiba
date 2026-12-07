"use client";
import { useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { Button } from "@/components/ui";
import { ReviewThread } from "@/components/review-thread";

type Flagged = {
  reviews: { id: string; text: string; reply: string; moderation: string; replyModeration: string }[];
  messages: { id: string; reviewId: string; text: string }[];
};
function Decision({ id, target, text, messageId, onDone }: { id: string; target: string; text: string; messageId?: string; onDone: () => void }) {
  const [ground,setGround]=useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function decide(action: string) {
    setBusy(true);
    setError("");
    try {
      await api("/admin/product-reviews/" + id + "/moderate", { body: { target, messageId, action, reason, ground:action==="hide"?ground:undefined } });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="grid gap-2 rounded-xl border p-3">
      <p className="whitespace-pre-wrap">{text}</p>
      <label>
        Причина решения
        <input className="ml-2 border" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <label>Основание для скрытия <select value={ground} onChange={e=>setGround(e.target.value)}><option value="">Выберите нарушение</option>{["Мат","Оскорбление","Спам"].map(g=><option key={g}>{g}</option>)}</select></label>
      <div className="flex gap-2">
        <Button disabled={busy || !reason.trim()} onClick={() => decide("publish")}>
          Опубликовать
        </Button>
        <Button disabled={busy || !reason.trim() || !ground} onClick={() => decide("hide")}>
          Скрыть
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
    </article>
  );
}
export default function Page() {
  const [page, setPage] = useState(1);
  const queue = useSWR<Flagged>("/admin/product-reviews/flagged");
  const disputes = useSWR<{ reviewId: string; status: string }[]>("/admin/product-reviews/disputes?page=" + page);
  const [active, setActive] = useState("");
  return (
    <main className="grid gap-4">
      <h1 className="text-2xl font-semibold">Отзывы и споры</h1>
      {(queue.error || disputes.error) && <p role="alert">Не удалось загрузить данные</p>}
      <h2 className="font-semibold">Открытые споры</h2>
      {disputes.data?.map((d) => (
        <button className="text-left underline" key={d.reviewId} onClick={() => setActive(d.reviewId)}>
          {d.reviewId} · {d.status === "open" ? "Открыт" : "В работе"}
        </button>
      ))}
      {disputes.data?.length === 0 && <p>Открытых споров нет</p>}
      <div>
        <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
          Назад
        </Button>{" "}
        <Button disabled={disputes.data?.length !== 50} onClick={() => setPage(page + 1)}>
          Далее
        </Button>
      </div>
      {active && <ReviewThread key={active} id={active} buyer={false} reply admin />}
      <h2 className="font-semibold">На проверке</h2>
      {queue.data?.reviews.map((r) => (
        <div key={r.id}>
          {r.moderation === "flagged" && <Decision target="review" id={r.id} text={r.text} onDone={() => void queue.mutate()} />}
          {r.replyModeration === "flagged" && <Decision target="reply" id={r.id} text={r.reply} onDone={() => void queue.mutate()} />}
        </div>
      ))}
      {queue.data?.messages.map((m) => (
        <Decision key={m.id} target="message" id={m.reviewId} messageId={m.id} text={m.text} onDone={() => void queue.mutate()} />
      ))}
      {queue.data && !queue.data.reviews.length && !queue.data.messages.length && <p>Очередь пуста</p>}
    </main>
  );
}
