"use client";

import { IconReply, IconEdit } from "./chat/icons";
import { ReviewThread } from "./review-thread";
import { UmeBranch } from "./shop/ume-branch";
import clsx from "clsx";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import { api, ApiError } from "@/lib/api";
import { plural, timeAgo } from "@/lib/labels";
import type { Deal, Review, ReviewsPage } from "@/lib/types";
import { ReportModal } from "./report-modal";
import { useSession } from "./session";
import { useToast } from "./toast";
import { StarInput, Stars } from "./trust";
import { Button, Chip, EmptyState, Field, IconCamera, IconX, Input, IconFlag, Modal, Skeleton, Textarea } from "./ui";

interface TagDef {
  key: string;
  label: string;
  positive: boolean;
}

function ReviewPhoto({ file, remove }: { file: File; remove: () => void }) {
  const preview = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (preview.current) preview.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <div className="relative size-11 sm:size-12">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={preview} alt={file.name} className="size-full rounded-xl object-cover" />
      <button type="button" aria-label={"Удалить " + file.name} onClick={remove}
        className="absolute -right-1 -top-1 grid size-7 place-items-center rounded-full bg-ink text-surface">
        <IconX className="size-4" />
      </button>
    </div>
  );
}

/** A purchased variant can be reviewed from its own deal line. */
function ReviewForm({
  deal,
  item,
  initial,
  step,
  onDone,
}: {
  item: Deal["items"][number];
  deal: Pick<Deal, "id" | "counterpart">;
  step?: {
    draft?: FormData;
    last: boolean;
    back?: (draft: FormData) => void;
    advance: (draft: FormData) => Promise<void>;
    error?: string;
  };
  initial?: { id: string; rating: number; tags: string[]; text: string | null };
  onDone: () => void;
}) {
  const toast = useToast();
  const { data: tags } = useSWR<TagDef[]>("/reviews/tags");
  const draft = step?.draft;
  const [rating, setRating] = useState(initial?.rating ?? Number(draft?.get("rating") ?? 0));
  const [files, setFiles] = useState<File[]>(() => (draft?.getAll("photos") ?? []) as File[]);
  const [fit, setFit] = useState(String(draft?.get("fit") ?? ""));
  const [height, setHeight] = useState(String(draft?.get("height") ?? ""));
  const [weight, setWeight] = useState(String(draft?.get("weight") ?? ""));
  const [picked, setPicked] = useState<string[]>(initial?.tags ?? (draft?.getAll("tags[]") ?? []) as string[]);
  const [text, setText] = useState(initial?.text ?? String(draft?.get("text") ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Positive tags fit good ratings, negative ones low ratings; both are offered at 3★.
  const shown = (tags ?? []).filter((t) => (initial || ["as_described","bad_description","packaging"].includes(t.key)) && (!rating || rating === 3 || (rating > 3 ? t.positive : !t.positive)));

  const formData = () => {
    const form = new FormData();
    form.set("orderItemId", item.orderItemId);
    form.set("rating", String(rating));
    form.set("text", text);
    if (fit) form.set("fit", fit);
    if (height) form.set("height", height);
    if (weight) form.set("weight", weight);
    for (const tag of picked) if (shown.some((t) => t.key === tag)) form.append("tags[]", tag);
    for (const file of files) form.append("photos", file);
    return form;
  };

  const submit = async () => {
    if (!rating) return setError("Поставьте оценку");
    if (!initial && (!fit || !text.trim())) return setError("Опишите товар и выберите посадку");
    setBusy(true);
    setError(null);
    try {
      const body = { rating, tags: picked.filter((p) => shown.some((t) => t.key === p)), text: text.trim() || null };
      if (initial) await api(`/reviews/${initial.id}`, { method: "PATCH", body });
      else {
        const form = formData();
        if (step) return await step.advance(form);
        const submitted=await api<{moderation:string}>(`/requests/${deal.id}/review`, { body: form });
        if(submitted.moderation==="flagged"){ toast("Отзыв отправлен на проверку"); onDone(); return; }
      }
      toast(initial ? "Отзыв обновлён" : "Отзыв отправлен");
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? (e.fields.text ?? e.message) : "Не удалось отправить отзыв");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className={clsx("flex min-w-0 flex-col", initial ? "gap-5" : "review-step gap-3")}
      aria-busy={busy}
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void submit();
      }}
    >
      <div className="flex items-center gap-3" aria-live="polite">
        {item.cover && <Image unoptimized src={item.cover.urls.s} width={48} height={60} alt="" className="h-12 w-10 rounded-lg object-cover" />}
        <div className="min-w-0">
          <h3 className="truncate font-semibold">{item.title}{item.size && " · " + item.size}</h3>
          <p className="truncate text-xs text-muted">{initial ? "Изменить отзыв" : "Отзыв появится на странице вещи"}</p>
        </div>
      </div>
      <StarInput value={rating} onChange={(v) => (setRating(v), setError(null))} />
      {rating > 0 && shown.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {shown.map((t) => (
            <Chip
              key={t.key}
              active={picked.includes(t.key)}
              onClick={() => setPicked((p) => (p.includes(t.key) ? p.filter((x) => x !== t.key) : [...p, t.key]))}
            >
              {t.label}
            </Chip>
          ))}
        </div>
      )}
      <Field label="Комментарий" hint={`${text.length}/1000`}>
        <Textarea
          value={text}
          maxLength={1000}
          onChange={(e) => { setText(e.target.value); setError(null); }}
          placeholder="Что понравилось, что можно улучшить"
          className={initial ? "min-h-24" : undefined}
        />
      </Field>
      {!initial && (
        <>
          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-medium">Как сидит вещь?</legend>
            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-ink/5 p-1">
              {Object.entries({ small: "Маломерит", true: "По размеру", large: "Большемерит" }).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={fit === key}
                  className={clsx("min-h-10 rounded-xl text-xs sm:text-sm", fit === key ? "bg-indigo text-surface" : "text-ink-2 hover:bg-ink/5")}
                  onClick={() => { setFit(key); setError(null); }}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <details open={!!(draft?.has("height") || draft?.has("weight"))}>
            <summary className="cursor-pointer text-sm text-indigo">Рост и вес · необязательно</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="Рост, см"><Input type="number" inputMode="numeric" min={40} max={260} value={height} onChange={e => setHeight(e.target.value)} /></Field>
              <Field label="Вес, кг"><Input type="number" inputMode="numeric" min={10} max={400} value={weight} onChange={e => setWeight(e.target.value)} /></Field>
            </div>
          </details>
          <div>
            <div className="flex items-center gap-2">
              {files.map((file, i) => <ReviewPhoto key={file.name + file.lastModified + i} file={file}
                remove={() => { setFiles(files.filter((_, n) => n !== i)); setError(null); }} />)}
              {files.length < 5 && <label className="relative grid size-11 shrink-0 cursor-pointer sm:size-12 place-items-center rounded-xl border border-dashed border-line-strong text-indigo hover:bg-indigo/5 focus-within:ring-2">
                <IconCamera />
                <input type="file" aria-label="Добавить фото" className="absolute inset-0 size-full cursor-pointer opacity-0"
                  accept="image/jpeg,image/png,image/webp" multiple onChange={e => {
                    const chosen = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    if (files.length + chosen.length > 5) return setError("Можно добавить до пяти фото");
                    if (chosen.some(f => f.size > 5 * 1024 * 1024)) return setError("Каждое фото должно быть до 5 МБ");
                    if (chosen.some(f => !["image/jpeg","image/png","image/webp"].includes(f.type))) return setError("Выберите JPEG, PNG или WebP");
                    setError(null);
                    setFiles([...files, ...chosen]);
                  }} />
              </label>}
              {!files.length && <p className="text-xs text-muted">До 5 фото по 5 МБ · необязательно</p>}
            </div>
          </div>
        </>
      )}
      {(error || step?.error) && <p role="alert" className="text-sm text-danger">{error || step?.error}</p>}
      <div className="flex gap-2">
        {step?.back && <Button type="button" variant="secondary" disabled={busy} onClick={() => step.back?.(formData())}>Назад</Button>}
        <Button type="submit" loading={busy} className="flex-1">
          {initial ? "Сохранить" : step && !step.last ? "Далее" : "Оставить отзыв"}
        </Button>
      </div>
    </form>
  );
}

/** One review with the seller's public answer; the seller can answer, the author can edit, others can report.
    `compact`: the item-page grid — quieter frame, smaller paddings, no «Покупка подтверждена» boilerplate. */
export function ReviewCard({ review: r, onChange, showListing = true, compact = false, inbox = false, tile = false }: { tile?: boolean; inbox?: boolean; review: Review; onChange: () => void; showListing?: boolean; compact?: boolean }) {
  const toast = useToast();
  const { requireAuth } = useSession();
  const thumbnail = inbox && showListing && r.listing?.thumbnail;
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState(r.reply ?? "");
  const [busy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  /** Открытое по тапу фото отзыва: картинка крупно, под ней — отзыв. */
  const [zoom, setZoom] = useState<string | null>(null);

  const sendReply = async () => {
    setBusy(true);
    try {
      const result = await api<{ replyModeration: string }>(`/reviews/${r.id}/reply`, { body: { text: reply } });
      toast(result.replyModeration === "flagged" ? "Ответ отправлен на проверку" : "Ответ опубликован");
      setReplying(false);
      onChange();
    } catch (e) {
      toast(e instanceof ApiError ? (e.fields.text ?? e.message) : "Не удалось отправить", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const replyButton = r.canReply && !replying && (
          <button type="button" title={r.reply ? "Изменить ответ" : "Ответить"} aria-label={r.reply ? "Изменить ответ" : "Ответить"}
            className={clsx("grid size-10 shrink-0 place-items-center rounded-full text-indigo hover:bg-indigo/10", inbox && "size-8!")} onClick={() => setReplying(true)}>
            {r.reply ? <IconEdit className="size-5" /> : <IconReply className="size-5" />}
          </button>
        );
  const reviewControls = (
        <div className={clsx("ml-auto flex items-center gap-1", tile && "mt-auto w-full flex-wrap justify-end border-t border-line pt-2", inbox && !tile && "absolute right-3 top-3 md:right-5 max-md:grid max-md:grid-flow-col max-md:auto-cols-[34px] max-md:justify-items-center max-md:gap-0")}>
          {inbox && replyButton}
          <span className={clsx("text-xs text-muted", tile ? "order-first mr-auto max-sm:w-full" : inbox ? "max-md:row-start-2 max-md:col-start-1 max-md:col-end-4 max-md:w-full max-md:pr-1 max-md:text-right md:order-first" : "order-first")}>{timeAgo(r.createdAt)}</span>
          {(r.mine || r.isSeller) && <ReviewThread icon id={r.id} buyer={r.mine} reply={!!r.reply} />}
        {!r.mine && (
          <button
            aria-label="Пожаловаться на отзыв"
            title="Пожаловаться на отзыв"
            onClick={() => requireAuth(() => setReportOpen(true))}
            className="grid size-7 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-ink/5 hover:text-ink"
          >
            <IconFlag className="size-4" />
          </button>
        )}
        </div>
  );
  return (
    <li className={clsx("flex flex-col rounded-2xl bg-surface ring-1 ring-line/60", !tile && thumbnail && "md:min-h-[132px] md:pl-[116px]", tile ? "relative min-w-0 gap-2 p-3 shadow-[var(--shadow-paper)] md:p-4" : inbox ? "relative gap-1 rounded-3xl p-4 md:pr-6 shadow-[var(--shadow-paper)]" : compact ? "gap-2.5 p-4 shadow-none" : "gap-2 p-4 shadow-[var(--shadow-paper)]")}>
      {thumbnail && r.listing && (
        <Link href={"/item/" + r.listing.id} className={tile ? "grid gap-3 font-semibold leading-tight hover:underline" : "flex items-center text-base font-semibold leading-5 hover:underline max-md:pl-16 max-md:pr-[104px] md:pr-56"}>
          <Image unoptimized src={thumbnail} width={80} height={100} alt="" className={tile ? "aspect-square w-full rounded-xl object-cover" : "absolute left-4 top-4 h-16 w-13 rounded-xl object-cover md:left-5 md:h-[100px] md:w-20"} />
          <span className="max-md:line-clamp-2 max-md:text-sm md:truncate">{r.listing.title}</span>
        </Link>
      )}
      <div className={clsx("flex flex-wrap items-center", tile ? "gap-x-2 gap-y-1" : inbox ? "gap-x-2 gap-y-0 max-md:pr-[104px] max-md:content-start md:pr-56" : "gap-x-3 gap-y-1", inbox && !tile && (thumbnail ? "max-md:pl-16 max-md:min-h-11" : "max-md:min-h-14"))}>
        <Stars value={r.rating} size="sm" />
        {r.authorHasWardrobe ? (
          <Link href={`/u/${r.author}`} className="text-sm font-medium hover:underline">
            {r.authorName || "@"+r.author}
          </Link>
        ) : (
          <span className="text-sm font-medium">{r.authorName || "@"+r.author}</span>
        )}
        {!compact && !inbox && <span className="text-xs text-muted">Покупка подтверждена</span>}
        {r.dispute && <b className="text-sm">Спор</b>}
        {!tile && reviewControls}
      </div>
      {!compact && (
        <p className="text-xs text-ink-2 empty:hidden">
          {[
            r.size,
            r.color,
            r.fit && { small: "Маломерит", true: "По размеру", large: "Большемерит" }[r.fit],
            r.height && r.height + " см",
            r.weight && r.weight + " кг",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      {compact && (
        <p className="text-xs text-muted">
          {[
            r.size,
            r.fit && { small: "маломерит", true: "по размеру", large: "большемерит" }[r.fit],
            r.height && r.height + " см",
            r.weight && r.weight + " кг",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {r.photos?.map((p, i) => p.endsWith(".mp4") ? (
          <video key={p} controls playsInline preload="metadata" className="w-full max-h-80 rounded-lg bg-black" src={"/api/review-photos/" + p} />
        ) : (
          <button key={p} type="button" onClick={() => setZoom(p)} className="size-24 overflow-hidden rounded-lg transition hover:brightness-95" aria-label={"Открыть фото покупателя " + (i + 1)}>
            <Image unoptimized src={"/api/review-photos/" + p} width={96} height={96} className="size-24 rounded-lg object-cover" alt={"Фото покупателя " + (i + 1)} />
          </button>
        ))}
      </div>
      {r.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {r.tags.map((t) => (
            <span key={t.key} className={clsx("rounded-full px-2.5 py-0.5 text-xs", t.positive ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn")}>
              {t.label}
            </span>
          ))}
        </div>
      )}
      <div className="flex items-center gap-1 empty:hidden">
        {r.text && <p className={clsx("min-w-0 whitespace-pre-line text-[15px] [overflow-wrap:anywhere]", inbox ? "leading-5" : "leading-relaxed")}>{r.text}</p>}
        {!inbox && replyButton}
      </div>
      {showListing && !thumbnail && r.listing && (
        <Link href={`/item/${r.listing.id}`} className="w-fit text-xs text-ink-2 underline underline-offset-4">
          {r.listing.title}
        </Link>
      )}
      {r.reply && !replying && (
        <div className={clsx("mt-1 rounded-xl bg-paper px-3 text-sm", inbox ? "py-1.5 leading-5" : "py-2.5")}>
          <p className="text-xs font-semibold text-ink-2">Ответ продавца</p>
          <p className="mt-0.5 whitespace-pre-line">{r.reply}</p>
        </div>
      )}
      {replying && (
        <div className="flex flex-col gap-2">
          {r.rating <= 2 && (
            <>
              <p>Предложите конкретное решение. Детали заказа уточните в переписке.</p>
              <button onClick={() => setReply("Подскажите в переписке, что именно не подошло. Проверим вариант и предложим решение.")}>
                Вставить шаблон для уточнения
              </button>
              <button onClick={() => setReply("Проверим замеры и обновим описание. Напишите в переписке, какой замер отличается.")}>
                Вставить шаблон о замерах
              </button>
            </>
          )}
          <Textarea
            caption="Ответ покупателю"
            value={reply}
            maxLength={1000}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Ответьте покупателю — ответ увидят все"
            className="min-h-20"
            autoFocus
          />
          <div className="flex gap-2">
            <Button size="sm" loading={busy} disabled={reply.trim().length < 2} onClick={sendReply}>
              Опубликовать
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setReplying(false)}>
              Отмена
            </Button>
          </div>
        </div>
      )}
      <ReportModal open={reportOpen} onClose={() => setReportOpen(false)} targetType="REVIEW" targetId={r.id} />
      {zoom && (
        <div className="fade-in fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onMouseDown={() => setZoom(null)}>
          <figure role="dialog" aria-modal="true" aria-label={`Фото от @${r.author}`} onMouseDown={(e) => e.stopPropagation()} className="sheet-up flex max-h-[92svh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] bg-surface shadow-[var(--shadow-float)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={"/api/review-photos/" + zoom} alt={`Фото от @${r.author}`} className="max-h-[52svh] w-full bg-skeleton object-contain" />
            <figcaption className="flex flex-col gap-2 p-5">
              <div className="flex items-center gap-3">
                <Stars value={r.rating} size="sm" />
                {r.authorHasWardrobe ? (
          <Link href={`/u/${r.author}`} className="text-sm font-medium hover:underline">
            {r.authorName || "@"+r.author}
          </Link>
        ) : (
          <span className="text-sm font-medium">{r.authorName || "@"+r.author}</span>
        )}
                <span className="ml-auto text-xs text-muted">{timeAgo(r.createdAt)}</span>
              </div>
              {r.text && <p className="whitespace-pre-line text-[15px] leading-relaxed">{r.text}</p>}
              {r.reply && (
                <p className="mt-1 rounded-xl bg-paper px-3 py-2 text-sm text-ink-2">
                  <b className="font-semibold">Продавец:</b> {r.reply}
                </p>
              )}
              <button type="button" onClick={() => setZoom(null)} className="mt-2 self-start text-sm text-ink-2 underline underline-offset-4 hover:text-ink">
                Закрыть
              </button>
            </figcaption>
          </figure>
        </div>
      )}
      {tile && reviewControls}
    </li>
  );
}

/** Seller's reviews with a summary: average, distribution and top tags (wardrobe page). */
export function ReviewsSection({ username }: { username: string }) {
  const [rating, setRating] = useState<number | null>(null);
  const key = (i: number, prev: ReviewsPage | null) => {
    if (prev && !prev.hasMore) return null;
    const before = prev?.items.at(-1)?.createdAt;
    return `/users/${username}/reviews?${new URLSearchParams({ ...(before ? { before } : {}), ...(rating ? { rating: String(rating) } : {}) })}`;
  };
  const { data, size, setSize, mutate, isLoading } = useSWRInfinite<ReviewsPage>(key);
  const first = data?.[0];
  if (isLoading && !first) return <Skeleton className="h-48 rounded-2xl" />;
  if (!first) return null;
  const s = first.summary;
  if (!s.count)
    return (
      <EmptyState art={<UmeBranch className="mb-2 w-56" />} title="Пока нет отзывов" hint="Отзывы оставляют покупатели после завершённой сделки" />
    );
  const items = data!.flatMap((p) => p.items);

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-4 md:sticky md:top-24 md:self-start">
        <div className="rounded-2xl bg-surface p-5">
          <p className="tabular text-4xl font-semibold">{s.avg.toFixed(1)}</p>
          <Stars value={s.avg} />
          <p className="mt-1 text-sm text-ink-2">
            {s.count} {plural(s.count, "отзыв", "отзыва", "отзывов")}
          </p>
          <ul className="mt-4 flex flex-col gap-1.5">
            {s.distribution.map((d) => (
              <li key={d.stars}>
                <button
                  className={clsx(
                    "grid w-full grid-cols-[1.5rem_minmax(0,1fr)_2rem] items-center gap-2 text-sm",
                    rating === d.stars && "font-semibold",
                  )}
                  onClick={() => setRating((r) => (r === d.stars ? null : d.stars))}
                  aria-pressed={rating === d.stars}
                >
                  <span>{d.stars}★</span>
                  <span className="h-2 overflow-hidden rounded-full bg-ink/5">
                    <span className="block h-full rounded-full bg-amber" style={{ width: `${s.count ? (d.count / s.count) * 100 : 0}%` }} />
                  </span>
                  <span className="tabular text-right text-muted">{d.count}</span>
                </button>
              </li>
            ))}
          </ul>
          {s.topTags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {s.topTags.map((t) => (
                <span key={t.key} className="rounded-full bg-ok-soft px-2.5 py-0.5 text-xs text-ok">
                  {t.label} · {t.count}
                </span>
              ))}
            </div>
          )}
        </div>
      </aside>
      <div>
        {rating && (
          <p className="mb-3 text-sm text-ink-2">
            Показаны отзывы с оценкой {rating}★ ·{" "}
            <button className="underline underline-offset-4" onClick={() => setRating(null)}>
              все отзывы
            </button>
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {items.map((r) => (
            <ReviewCard key={r.id} review={r} onChange={() => mutate()} />
          ))}
        </ul>
        {data!.at(-1)?.hasMore && (
          <Button variant="secondary" className="mt-4" onClick={() => setSize(size + 1)}>
            Показать ещё
          </Button>
        )}
      </div>
    </div>
  );
}

/** Keep each line's files and fields in memory until the buyer confirms the last step. */
export function DealReview({ deal, onChange, onClose }: { deal: Deal; onChange: () => void; onClose: () => void }) {
  const toast = useToast();
  const [items] = useState(() => deal.items.filter((item) => item.canReview));
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState(0);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState("");
  const [drafts, setDrafts] = useState<FormData[]>([]);
  const flagged = useRef(false);
  const viewing = !items.length;
  const lines = viewing ? deal.items.filter((item) => item.review) : items;
  const item = lines[index];
  if (!item) return null;
  const last = index === lines.length - 1;
  const close = () => {
    if (sending) return;
    if (sent) onChange();
    onClose();
  };

  const advance = async (draft: FormData) => {
    const updated = drafts.slice();
    updated[index] = draft;
    setDrafts(updated);
    setFailure("");
    if (!last) {
      setIndex(index + 1);
      return;
    }
    setSending(true);
    // The API accepts one order line at a time. Never send a successful line twice on retry.
    let current = sent;
    try {
      for (; current < items.length; current++) {
        const result = await api<{ moderation: string }>(`/requests/${deal.id}/review`, { body: updated[current] });
        if (result.moderation === "flagged") flagged.current = true;
        setSent(current + 1);
      }
      toast(flagged.current ? "Отправлено на проверку" : items.length > 1 ? "Отзывы отправлены" : "Отзыв отправлен");
      onClose();
      onChange();
    } catch (e) {
      setIndex(current);
      setFailure(e instanceof ApiError ? (e.fields?.text ?? e.message) : "Не удалось отправить отзыв. Попробуйте снова.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal open title={viewing ? "Отзывы о товарах" : "Отзыв о товаре"} onClose={close}
      headerAction={lines.length > 1 && <span aria-live="polite" className="rounded-full bg-ink/5 px-3 py-1 text-sm text-ink-2 tabular">{index + 1} из {lines.length}</span>}>
      {viewing ? (
        <>
          <ItemReview key={item.orderItemId} item={item} deal={deal} onChange={onChange} />
          {lines.length > 1 && <div className="mt-3 flex justify-between">
            <Button variant="secondary" disabled={!index} onClick={() => setIndex(index - 1)}>Назад</Button>
            <Button onClick={() => last ? close() : setIndex(index + 1)}>{last ? "Готово" : "Далее"}</Button>
          </div>}
        </>
      ) : (
        <ReviewForm key={item.orderItemId} item={item} deal={deal} onDone={onChange}
          step={{ draft: drafts[index], last, advance, error: failure,
            back: index > sent ? (draft) => {
              const updated = drafts.slice();
              updated[index] = draft;
              setDrafts(updated);
              setFailure("");
              setIndex(index - 1);
            } : undefined,
          }} />
      )}
    </Modal>
  );
}

export function ItemReview({ deal, item, onChange }: { deal: Deal; item: Deal["items"][number]; onChange: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [reply, setReply] = useState(item.review?.reply ?? "");
  const [replying, setReplying] = useState(false);
  const [busy, setBusy] = useState(false);
  const r = item.review;
  if (item.canReview || (r && editing)) {
    return <ReviewForm item={item} deal={deal} initial={editing && r ? r : undefined} onDone={() => (setEditing(false), onChange())} />;
  }
  if (!r) return null;
  const canEdit = r.canEdit;
  return (
    <section className="flex flex-col gap-2 rounded-2xl bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{deal.role === "buyer" ? "Ваш отзыв" : "Отзыв покупателя"}</h2>
        {r.hidden && <span className="text-xs text-danger">Скрыт модератором</span>}
      </div>
      <p>{item.title} · Покупка подтверждена</p>
      <ReviewThread id={r.id} buyer={deal.role === "buyer"} reply={!!r.reply} />
      <Stars value={r.rating} />
      {r.text && <p className="whitespace-pre-line text-[15px]">{r.text}</p>}
      {r.reply && !replying && (
        <div className="rounded-xl bg-paper px-3 py-2.5 text-sm">
          <p className="text-xs font-semibold text-ink-2">Ответ продавца</p>
          <p className="mt-0.5 whitespace-pre-line">{r.reply}</p>
        </div>
      )}
      {replying && (
        <div className="flex flex-col gap-2">
          <Textarea
            caption="Ответ покупателям"
            value={reply}
            maxLength={1000}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Ответ увидят все покупатели"
            className="min-h-20"
            autoFocus
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              loading={busy}
              disabled={reply.trim().length < 2}
              onClick={async () => {
                setBusy(true);
                try {
                  const result=await api<{replyModeration:string}>(`/reviews/${r.id}/reply`, { body: { text: reply } });
                  toast(result.replyModeration==="flagged"?"Ответ отправлен на проверку":"Ответ опубликован");
                  setReplying(false);
                  onChange();
                } catch (e) {
                  toast(e instanceof ApiError ? (e.fields.text ?? e.message) : "Не удалось отправить", { tone: "error" });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Опубликовать
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setReplying(false)}>
              Отмена
            </Button>
          </div>
        </div>
      )}
      <div className="flex gap-4 text-sm">
        {canEdit && (
          <button className="font-medium text-ink-2 underline underline-offset-4" onClick={() => setEditing(true)}>
            Изменить
          </button>
        )}
        {deal.role === "seller" && !replying && (
          <button className="font-medium text-ink-2 underline underline-offset-4" onClick={() => setReplying(true)}>
            {r.reply ? "Изменить ответ" : "Ответить"}
          </button>
        )}
      </div>
    </section>
  );
}
