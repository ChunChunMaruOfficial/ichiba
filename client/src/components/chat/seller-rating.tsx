"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Deal } from "@/lib/types";
import { Button } from "../ui";

export function SellerRating({ deal, onSaved }: { deal: Deal; onSaved: () => void }) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(0);
  const [error, setError] = useState("");
  const score = deal.sellerRating || saved;
  if (score) return <p className="my-5 text-center text-sm text-muted" role="status">Ваша оценка продавцу · {score} из 5</p>;

  async function submit() {
    if (!rating || busy) return;
    setBusy(true);
    setError("");
    try {
      await api(`/requests/${deal.id}/seller-rating`, { body: { rating, text: text.trim() } });
      setSaved(rating);
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) onSaved();
      setError(e instanceof ApiError ? e.message : "Не удалось отправить оценку");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto mt-6 mb-2 w-full max-w-sm rounded-3xl border border-line bg-surface px-4 py-4 text-center">
      <h3 className="font-semibold">Как вам продавец?</h3>
      <div className="mt-1 flex justify-center" role="group" aria-label="Оценка продавца">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" disabled={busy} aria-label={`${n} из 5`} aria-pressed={rating === n}
            className="grid size-11 place-items-center" onClick={(e) => { setRating(n); const panel = e.currentTarget.closest("section"); requestAnimationFrame(() => panel?.scrollIntoView({ block: "nearest" })); }}>
            <svg aria-hidden viewBox="0 0 24 24" className={n <= rating ? "size-7 fill-amber text-amber" : "size-7 fill-none text-muted"}>
              <path d="M12 2 15 8.6 22 9.4 16.8 14.4 18.2 21.5 12 18 5.8 21.5 7.2 14.4 2 9.4 9 8.6Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </button>
        ))}
      </div>
      {!!rating && <div className="mt-2 grid gap-3">
        <textarea rows={2} aria-label="Отзыв о продавце" maxLength={300} value={text} disabled={busy}
          onChange={(e) => setText(e.target.value)} placeholder="Пара слов о покупке (необязательно)"
          className="w-full resize-none rounded-xl border border-line-strong bg-transparent px-3 py-2 text-base" />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button loading={busy} onClick={submit}>Отправить оценку</Button>
      </div>}
    </section>
  );
}
