"use client";

import clsx from "clsx";
import Link from "next/link";
import { useId, useState } from "react";
import useSWR from "swr";
import { api, ApiError } from "@/lib/api";
import { plural, timeAgo } from "@/lib/labels";
import type { BundleTier, ListingStats } from "@/lib/types";
import { useToast } from "./toast";
import { IconHanger, IconHandshake, IconReceipt, IconUsers } from "./ui";
import { Button } from "./ui";

// ---------- rating ----------

/** Five stars; `value` may be fractional (4.6 → four full stars and a partial one). */
export function Stars({ value, size = "md", className }: { value: number; size?: "sm" | "md" | "lg"; className?: string }) {
  const px = size === "sm" ? 14 : size === "lg" ? 22 : 17;
  // Уникальный префикс на каждый блок звёзд: id градиента из значения рейтинга совпадает между блоками страницы,
  // и браузер красит все url(#…) первым встреченным определением — звёзды «съезжают» с чужими заливками.
  const uid = useId();
  return (
    <span className={clsx("inline-flex items-center gap-0.5", className)} role="img" aria-label={`${value.toFixed(1)} из 5`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        const gradId = `${uid}-${i}`;
        return (
          <svg key={i} width={px} height={px} viewBox="0 0 24 24" aria-hidden>
            <defs>
              <linearGradient id={gradId}>
                <stop offset={`${fill * 100}%`} stopColor="var(--amber)" />
                <stop offset={`${fill * 100}%`} stopColor="currentColor" stopOpacity="0.18" />
              </linearGradient>
            </defs>
            <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z" fill={`url(#${gradId})`} />
          </svg>
        );
      })}
    </span>
  );
}

/** "4.8 ★ · 23 отзыва" linking to the seller's reviews; nothing at all while there are no reviews. */
export function RatingInline({ rating, username, className }: { rating: { avg: number; count: number } | null; username: string; className?: string }) {
  if (!rating) return null;
  return (
    <Link href={`/u/${username}?tab=reviews`} className={clsx("inline-flex items-center gap-1.5 text-sm hover:underline", className)}>
      <Stars value={rating.avg} size="sm" />
      <b className="tabular">{rating.avg.toFixed(1)}</b>
      <span className="text-ink-2">
        · {rating.count} {plural(rating.count, "отзыв", "отзыва", "отзывов")}
      </span>
    </Link>
  );
}

/**
 * Deals completed through ichiba: a record a seller only builds here (an off-site sale leaves no trace, no review),
 * which is why it sits next to the rating.
 */
export function DealsInline({ count, className }: { count: number; className?: string }) {
  if (!count) return null;
  return (
    <p className={clsx("text-sm text-ink-2", className)}>
      <b className="tabular text-ink">{count}</b> {plural(count, "сделка", "сделки", "сделок")} через ichiba
    </p>
  );
}

/** Статистика гардероба чипами: иконка + число; подпись sr-only, на узких экранах words не нужны вовсе. */
export function SellerStats({
  active,
  sold,
  followers,
  completedDeals,
  rating,
  username,
  onFollowers,
  className,
}: {
  active: number;
  sold?: number;
  followers?: number;
  completedDeals?: number;
  rating?: { avg: number; count: number } | null;
  username: string;
  onFollowers?: () => void;
  className?: string;
}) {
  const chip = "inline-flex items-center gap-1.5 rounded-full bg-ink/10 px-3 py-1.5 text-[13px] text-ink-2";
  return (
    <div className={clsx("flex flex-wrap items-center gap-2", className)}>
      <span className={chip}>
        <IconHanger className="size-4" aria-hidden />
        <b className="tabular font-semibold">{active}</b>
        <span className="sr-only">{plural(active, "вещь в продаже", "вещи в продаже", "вещей в продаже")}</span>
        <span aria-hidden className="max-md:hidden">{plural(active, "вещь", "вещи", "вещей")}</span>
      </span>
      {!!sold && (
        <span className={chip}>
          <IconReceipt className="size-4" aria-hidden />
          <b className="tabular font-semibold">{sold}</b>
          <span className="sr-only">{plural(sold, "вещь продана", "вещи проданы", "вещей продано")}</span>
          <span aria-hidden className="max-md:hidden">продано</span>
        </span>
      )}
      {!!followers && (
        onFollowers ? (
          <button type="button" onClick={onFollowers} className={clsx(chip, "cursor-pointer hover:bg-ink/15 max-md:hover:bg-white/15")}>
            <IconUsers className="size-4" aria-hidden />
            <b className="tabular font-semibold">{followers}</b>
            <span className="sr-only">{plural(followers, "подписчик", "подписчика", "подписчиков")}</span>
            <span aria-hidden className="max-md:hidden">{plural(followers, "подписчик", "подписчика", "подписчиков")}</span>
          </button>
        ) : (
          <span className={chip}>
            <IconUsers className="size-4" aria-hidden />
            <b className="tabular font-semibold">{followers}</b>
            <span className="sr-only">{plural(followers, "подписчик", "подписчика", "подписчиков")}</span>
            <span aria-hidden className="max-md:hidden">{plural(followers, "подписчик", "подписчика", "подписчиков")}</span>
          </span>
        )
      )}
      {!!rating && rating.count > 0 && (
        <Link href={`/u/${username}?tab=reviews`} className={clsx(chip, "cursor-pointer hover:bg-ink/15 max-md:hover:bg-white/15")}>
          <Stars value={rating.avg} size="sm" />
          <b className="tabular font-semibold">{rating.avg.toFixed(1)}</b>
          <span className="sr-only">{plural(rating.count, "отзыв", "отзыва", "отзывов")}</span>
          <span aria-hidden className="max-md:hidden">{plural(rating.count, "отзыв", "отзыва", "отзывов")}</span>
        </Link>
      )}
      {!!completedDeals && (
        <span className={chip}>
          <IconHandshake className="size-4" aria-hidden />
          <b className="tabular font-semibold">{completedDeals}</b>
          <span className="sr-only">{plural(completedDeals, "сделка через ichiba", "сделки через ichiba", "сделок через ichiba")}</span>
          <span aria-hidden className="max-md:hidden">{plural(completedDeals, "сделка", "сделки", "сделок")}</span>
        </span>
      )}
    </div>
  );
}

/** Interactive 1–5 star picker. */
export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0);
  const labels = ["", "Плохо", "Так себе", "Нормально", "Хорошо", "Отлично"];
  const shown = hover || value;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div role="radiogroup" aria-label="Оценка" className="flex" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            aria-label={`${v} из 5`}
            onMouseEnter={() => setHover(v)}
            onClick={() => onChange(v)}
            className="p-0.5 text-ink transition-transform active:scale-90"
          >
            <svg width={34} height={34} viewBox="0 0 24 24" aria-hidden>
              <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z" fill={v <= shown ? "var(--amber)" : "currentColor"} fillOpacity={v <= shown ? 1 : 0.15} />
            </svg>
          </button>
        ))}
      </div>
      <span className="text-sm text-ink-2">{labels[shown]}</span>
    </div>
  );
}

/** Invitation to save one's sizes, for signed-in people who have none yet (the hint itself sits next to the size). */
export function FitProfilePrompt({ hasProfile, signedIn, hasSize }: { hasProfile: boolean | null; signedIn: boolean; hasSize: boolean }) {
  // null = not known yet (server-rendered copy) or not applicable.
  if (!hasSize || !signedIn || hasProfile !== false) return null;
  return (
    <Link href="/settings#sizes" className="mt-3 block rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm text-ink-2 hover:border-ink">
      <b className="font-semibold text-ink">Подойдёт ли размер?</b> Укажите свои размеры — будем подсказывать на каждой вещи
    </Link>
  );
}

// ---------- made to measure ----------

/** «Пошив по меркам»: the brand also sews this model to the buyer's own measurements (the button sits above). */
export function MadeToMeasureNote({ days, className }: { days: number | null; className?: string }) {
  return (
    <div className={clsx("flex items-start gap-3 rounded-2xl bg-surface-sunk px-4 py-3 text-sm text-ink-2", className)}>
      <span aria-hidden className="font-display text-xl font-bold leading-none text-ink">
        仕
      </span>
      <p>
        <b className="font-semibold text-ink">Пошив по меркам.</b> Бренд сошьёт эту модель по вашим меркам
        {days ? ` за ${days} ${plural(days, "день", "дня", "дней")}` : ""} — мерки из{" "}
        <Link href="/settings#sizes" className="underline underline-offset-4">
          вашего профиля
        </Link>{" "}
        придут ему вместе с заказом.
      </p>
    </div>
  );
}

// ---------- live catalogue ----------

/**
 * The 連 seal beside a brand's name: its items here mirror its own shop or Telegram channel, read within the last day.
 * A round cinnabar stamp with a dashed ring turning slowly around it — the catalogue is alive. Hover, or a tap on a
 * phone, lets a washi tag (fuda) drop from it on a red cord: what that means and when it last updated. The source is
 * named by kind only: a link to the brand's own shop would take the deal off ichiba.
 */
export function SyncSeal({ sync, className }: { sync: { from: "site" | "telegram"; at: string } | null | undefined; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!sync) return null;
  const where = sync.from === "site" ? "с сайта бренда" : "из Telegram-канала бренда";
  return (
    <span className={clsx("sync", open && "sync-open", className)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        aria-label="Живой каталог"
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setOpen(false)}
        className="sync-seal cursor-help outline-offset-6"
      >
        <span aria-hidden className="sync-seal-ring" />
        <span aria-hidden lang="ja" className="sync-seal-kanji">
          連
        </span>
      </button>
      <span role="tooltip" id={id} className="sync-fuda">
        <span aria-hidden className="sync-fuda-cord" />
        <span className="washi-slip-paper block px-4 pb-3.5 pt-4 text-left text-[13px] font-normal leading-snug">
          <span className="flex items-baseline gap-2 text-[15px] font-bold">
            <span aria-hidden lang="ja" className="font-brush text-lg leading-none text-[#b5121b]">
              連
            </span>
            Живой каталог
          </span>
          <span className="mt-1.5 block opacity-80">
            Вещи, цены и наличие обновляются сами {where}: новое появляется, проданное исчезает.
          </span>
          <span className="mt-3 flex items-center justify-between gap-3 text-xs opacity-80">
            обновлено
            <span className="washi-slip-count whitespace-nowrap">{timeAgo(sync.at)}</span>
          </span>
        </span>
      </span>
    </span>
  );
}

// ---------- bundle discount ----------

export const tiersText = (tiers: BundleTier[]) => tiers.map((t) => `от ${t.minItems} ${plural(t.minItems, "вещи", "вещей", "вещей")} −${t.percent}%`).join(", ");

export function BundleNote({ tiers, username, className }: { tiers: BundleTier[]; username: string; className?: string }) {
  if (!tiers.length) return null;
  return (
    <div className={clsx("pattern-shippo pattern-fade-r flex items-start gap-3 overflow-hidden rounded-2xl bg-surface px-4 py-3 text-sm text-ink", className)}>
      <span aria-hidden className="font-display text-xl font-bold leading-none">%</span>
      <p>
        <b className="font-semibold">Скидка за комплект:</b> {tiersText(tiers)}.{" "}
        <Link href={`/u/${username}`} className="underline underline-offset-4">
          Собрать комплект в гардеробе
        </Link>
      </p>
    </div>
  );
}

// ---------- bump + listing stats (owner) ----------

const hoursUntil = (iso: string) => Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 3600_000));
const bumpLabel = (bump: { nextAt: string; available: boolean }) => (bump.available ? "Поднять в ленте" : `Поднять через ${hoursUntil(bump.nextAt)} ч`);

export function BumpButton({ listingId, bump, onDone, size = "md", block }: { listingId: string; bump: { nextAt: string; available: boolean } | null; onDone: () => void; size?: "sm" | "md"; block?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!bump) return null;
  return (
    <Button
      variant="secondary"
      size={size}
      block={block}
      disabled={!bump.available}
      loading={busy}
      title={bump.available ? "Вещь окажется в начале «Новинок» и поиска" : "Поднимать можно раз в 72 часа"}
      onClick={async () => {
        setBusy(true);
        try {
          await api(`/listings/${listingId}/bump`, { method: "POST" });
          toast("Вещь поднята — она снова в начале «Новинок»");
          onDone();
        } catch (e) {
          toast(e instanceof ApiError ? e.message : "Не удалось поднять", { tone: "error" });
        } finally {
          setBusy(false);
        }
      }}
    >
      ↑ {bumpLabel(bump)}
    </Button>
  );
}

/** Tiny bar chart (no chart library): one bar per day. */
export function Bars({ values, labels, height = 56, className, title }: { values: number[]; labels?: string[]; height?: number; className?: string; title: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className={clsx("flex items-end gap-[3px]", className)} style={{ height }} role="img" aria-label={`${title}: ${values.join(", ")}`}>
      {values.map((v, i) => (
        <span key={i} title={`${labels?.[i] ?? ""} · ${v}`} className={clsx("flex-1 rounded-t-sm", v ? "bg-ink/80" : "bg-ink/10")} style={{ height: `${Math.max(v ? 8 : 4, (v / max) * 100)}%` }} />
      ))}
    </div>
  );
}

export function ListingStatsCard({ listingId, onBumped }: { listingId: string; onBumped: () => void }) {
  const { data, mutate } = useSWR<ListingStats>(`/stats/listings/${listingId}`);
  if (!data) return <div className="h-40 animate-pulse rounded-2xl bg-surface" />;
  const t = data.last30;
  return (
    <div className="@container rounded-2xl bg-surface p-4 text-sm">
      <div className={clsx("grid gap-4", data.tips.length > 0 && "@[26rem]:grid-cols-[minmax(13rem,1fr)_1.1fr]")}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <p className="font-medium">Статистика за 30 дней</p>
            <Link href="/sales/stats" className="text-xs text-ink-2 underline underline-offset-4">
              Вся статистика
            </Link>
          </div>
          <Bars values={data.series.map((d) => d.views)} labels={data.series.map((d) => d.day)} className="mt-3" title="Просмотры по дням" />
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {(
              [
                ["Просмотры", t.views],
                ["В ♡", t.favorites],
                ["Написали", t.chats + t.offers],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-paper px-1 py-2">
                <dd className="tabular text-lg font-semibold">{v}</dd>
                <dt className="text-[11px] text-muted">{k}</dt>
              </div>
            ))}
          </dl>
          {data.bump && (
            <div className="mt-3">
              <BumpButton listingId={listingId} bump={data.bump} block onDone={() => (void mutate(), onBumped())} />
              <p className="mt-1.5 text-center text-xs text-muted">Бесплатно, раз в 72 часа{data.bump.count ? ` · поднимали ${data.bump.count} раз` : ""}</p>
            </div>
          )}
        </div>
        {data.tips.length > 0 && (
          <div className="border-t border-line pt-3 @[26rem]:border-t-0 @[26rem]:border-l @[26rem]:pt-0 @[26rem]:pl-4">
            <p className="font-medium">Подсказки</p>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4 text-[13px] leading-snug text-ink-2 marker:text-shu">
              {data.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
