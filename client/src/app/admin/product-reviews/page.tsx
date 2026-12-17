"use client";
import { useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { Button, EmptyState, ErrorState, Field, Input, Skeleton } from "@/components/ui";
import { ReviewThread } from "@/components/review-thread";

type Flagged = {
  reviews: { id: string; text: string; reply: string; moderation: string; replyModeration: string }[];
  messages: { id: string; reviewId: string; text: string }[];
};

const GROUNDS = ["Мат", "Оскорбление", "Спам"];

function Decision({ id, target, text, messageId, onDone }: { id: string; target: string; text: string; messageId?: string; onDone: () => void }) {
  const [ground, setGround] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function decide(action: string) {
    setBusy(true);
    setError("");
    try {
      await api("/admin/product-reviews/" + id + "/moderate", { body: { target, messageId, action, reason, ground: action === "hide" ? ground : undefined } });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="flex flex-col gap-4 rounded-2xl bg-surface p-4">
      <p className="whitespace-pre-wrap break-words">{text}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Причина решения">
          <Input maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Field label="Основание для скрытия">
          <select
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm"
            value={ground}
            onChange={(e) => setGround(e.target.value)}
          >
            <option value="">Выберите нарушение</option>
            {GROUNDS.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={busy} disabled={busy || !reason.trim()} onClick={() => decide("publish")}>
          Опубликовать
        </Button>
        <Button size="sm" variant="danger" loading={busy} disabled={busy || !reason.trim() || !ground} onClick={() => decide("hide")}>
          Скрыть
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </article>
  );
}

export default function Page() {
  const [page, setPage] = useState(1);
  const queue = useSWR<Flagged>("/admin/product-reviews/flagged");
  const disputes = useSWR<{ reviewId: string; status: string }[]>("/admin/product-reviews/disputes?page=" + page);
  const [active, setActive] = useState("");
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Отзывы и споры</h1>
      {(queue.error || disputes.error) && <ErrorState message="Не удалось загрузить данные" onRetry={() => (void queue.mutate(), void disputes.mutate())} />}

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Открытые споры</h2>
        {!disputes.data ? (
          !disputes.error && <Skeleton className="h-20 rounded-2xl" />
        ) : disputes.data.length === 0 ? (
          <p className="text-sm text-muted">Открытых споров нет</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl bg-surface">
            {disputes.data.map((d) => (
              <li key={d.reviewId}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm hover:bg-ink/[0.03]"
                  onClick={() => setActive(d.reviewId)}
                >
                  <span className="min-w-0 truncate underline underline-offset-4">{d.reviewId}</span>
                  <span className="shrink-0 text-muted">{d.status === "open" ? "Открыт" : "В работе"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Назад
          </Button>
          <Button size="sm" variant="secondary" disabled={disputes.data?.length !== 50} onClick={() => setPage(page + 1)}>
            Далее
          </Button>
        </div>
        {active && <ReviewThread key={active} id={active} buyer={false} reply admin />}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">На проверке</h2>
        {!queue.data ? (
          !queue.error && <Skeleton className="h-40 rounded-2xl" />
        ) : !queue.data.reviews.length && !queue.data.messages.length ? (
          <EmptyState title="Очередь пуста" hint="Новые отзывы и сообщения появятся здесь." />
        ) : (
          <>
            {queue.data.reviews.map((r) => (
              <div key={r.id} className="flex flex-col gap-3">
                {r.moderation === "flagged" && <Decision target="review" id={r.id} text={r.text} onDone={() => void queue.mutate()} />}
                {r.replyModeration === "flagged" && <Decision target="reply" id={r.id} text={r.reply} onDone={() => void queue.mutate()} />}
              </div>
            ))}
            {queue.data.messages.map((m) => (
              <Decision key={m.id} target="message" id={m.reviewId} messageId={m.id} text={m.text} onDone={() => void queue.mutate()} />
            ))}
          </>
        )}
      </section>
    </div>
  );
}
