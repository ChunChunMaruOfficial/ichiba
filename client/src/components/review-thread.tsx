"use client";

import { Select } from "@/components/select";
import { useState } from "react";
import useSWR from "swr";
import { api } from "@/lib/api";
import { Button, IconMessage, Modal, Textarea } from "./ui";

export interface ThreadData {
  buyerId?: string;
  sellerId?: string;
  review?: { text: string | null; rating: number; authorId: string; sellerId: string };
  thread: { kind: string; status: string; resolutionText: string | null; resolutionType: string | null; closedAt: string | null } | null;
  messages: { id: string; text: string; authorId: string; moderation: string; createdAt: string }[];
}

export function ReviewThread({ id, buyer, reply, admin = false, icon = false }: { icon?: boolean; id: string; buyer: boolean; reply: boolean; admin?: boolean }) {
  const [open, setOpen] = useState(admin);
  const base = admin ? "/admin/product-reviews/" : "/reviews/";
  const { data, error, mutate } = useSWR<ThreadData>(open ? base + id + "/thread" : null, { refreshInterval: open ? 15000 : 0 });
  const [text, setText] = useState("");
  const [result, setResult] = useState("resolved_by_admin");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  async function act(action: string) {
    setBusy(true);
    setFailure("");
    try {
      await api(base + id + "/" + action, {
        body: action === "close" ? { resolutionType: result, resolutionText: text } : action === "messages" ? { text } : {},
      });
      setText("");
      await mutate();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const trigger = (
    <button type="button" aria-label="Переписка и спор" title="Переписка и спор" aria-haspopup="dialog"
      className="grid size-10 shrink-0 place-items-center rounded-full text-indigo hover:bg-indigo/10"
      onClick={() => setOpen(true)}>
      <IconMessage className="size-5" />
    </button>
  );
  if (!open && icon) return trigger;
  if (!open)
    return (
      <button className="text-left text-sm underline" onClick={() => setOpen(true)}>
        Переписка и спор
      </button>
    );
  const dispute = data?.thread?.kind === "dispute";
  const content = (
    <section className="grid gap-2 rounded-xl border border-line p-3">
      <strong>
        {dispute ? "Спор" : "Переписка"} {data?.thread && { open: "· открыта", in_progress: "· в работе", closed: "· закрыта" }[data.thread.status]}
      </strong>
      {admin && data?.review && (
        <p>
          Отзыв · {data.review.rating}/5 · {data.review.text}
        </p>
      )}
      {error && <p role="alert">{error.message}</p>}
      {data?.messages.map((m) => (
        <p key={m.id} className="whitespace-pre-wrap">
          <small>
            {m.authorId === (data.buyerId ?? data.review?.authorId)
              ? "Покупатель"
              : m.authorId === (data.sellerId ?? data.review?.sellerId)
                ? "Продавец"
                : "Администратор"}{" "}
            · {new Date(m.createdAt).toLocaleString("ru")} · {m.moderation === "flagged" ? "На проверке" : "Сообщение"}
          </small>
          <br />
          {m.text}
        </p>
      ))}
      {data?.thread?.status === "closed" ? (
        <p>Итог · {data.thread.resolutionText}</p>
      ) : (
        data && (
          <>
            {(data.thread || (buyer && reply)) && (
              <>
                <Textarea caption="Сообщение" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
                <Button disabled={busy || !text.trim()} onClick={() => act("messages")}>
                  Отправить сообщение
                </Button>
              </>
            )}
            {buyer && !dispute && (
              <Button variant="ghost" disabled={busy} onClick={() => act("dispute")}>
                Открыть спор
              </Button>
            )}
            {admin && dispute && (
              <>
                <Select aria-label="Тип итога" value={result} onChange={setResult}
                  options={[
                    { value: "resolved_by_admin", label: "Решено администратором" },
                    { value: "resolved_by_parties", label: "Стороны договорились" },
                    { value: "closed_no_response", label: "Ответ не поступил" },
                  ]} />
                <Button disabled={busy || !text.trim()} onClick={() => act("close")}>
                  Закрыть с указанным итогом
                </Button>
              </>
            )}
          </>
        )
      )}
      {failure && <p role="alert">{failure}</p>}
    </section>
  );
  if (!icon || admin) return content;
  return (
    <>
      {trigger}
      <Modal open={open} title="Переписка и спор" onClose={() => setOpen(false)}>{content}</Modal>
    </>
  );
}
