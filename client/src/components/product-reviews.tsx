"use client";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { qs } from "@/lib/api";
import type { Review } from "@/lib/types";
import { ReviewCard } from "./reviews";
import { Button } from "./ui";

interface Results {
  items: Review[];
  total: number;
  count: number;
  avg: number | null;
  responsible: boolean;
  variants?: { size: string | null; color: string | null; variantId: string | null }[];
  metric?: { responseRate: number; avgHours: number | null } | null;
}
export function ProductReviews({ id }: { id?: string }) {
  const [query, setQuery] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const { data, error, mutate } = useSWR<Results>((id ? "/listings/" + id + "/reviews" : "/seller/reviews") + qs({ ...query, page }), {
    keepPreviousData: true,
  });
  const update = (key: string, value: string) => {
    setPage(1);
    setQuery((prev) => ({ ...prev, [key]: value }));
  };
  return (
    <section className="mx-auto my-8 grid max-w-4xl gap-4 rounded-2xl border border-line p-5">
      <h2 className="text-2xl font-semibold">{id ? "Отзывы о товаре" : "Отзывы покупателей"}</h2>
      {data && (
        <p>
          Средний балл <b>{data.avg?.toFixed(1) ?? "—"}</b>
          {id && " · Отзывов " + data.count}
          {data.responsible && " · Ответственный продавец"}
        </p>
      )}
      {!id && <Link href="/settings" className="w-fit text-sm underline">Настроить уведомления в Telegram</Link>}
      {!id && data && (
        <p>
          Ответы за 30 дней · {Math.round((data.metric?.responseRate ?? 0) * 100)}% · Среднее время ответа{" "}
          {data.metric?.avgHours != null ? data.metric.avgHours.toFixed(1) + " ч" : "—"}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3 text-sm [&_select]:rounded-lg [&_select]:border [&_select]:p-2 [&_label]:grid">
        {id ? (
          <>
            <label>
              Сортировка
              <select onChange={(e) => update("sort", e.target.value)}>
                <option value="new">Новые</option>
                <option value="photo">Сначала с фото</option>
                <option value="no_photo">Сначала без фото</option>
                <option value="rating">По оценке</option>
              </select>
            </label>
            <label>
              Размер
              <select value={query.size ?? ""} onChange={(e) => update("size", e.target.value)}>
                <option value="">Все размеры</option>
                {[...new Set(data?.variants?.map((v) => v.size).filter(Boolean))].map((s) => (
                  <option key={s} value={s!}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Вариант
              <select value={query.variant ?? ""} onChange={(e) => update("variant", e.target.value)}>
                <option value="">Все варианты</option>
                {data?.variants
                  ?.filter((v) => v.variantId)
                  .map((v) => (
                    <option key={v.variantId} value={v.variantId!}>
                      {[v.size, v.color].filter(Boolean).join(" · ") || "Стандартный"}
                    </option>
                  ))}
              </select>
            </label>
            {Object.entries({ heightMin: "Рост от, см", heightMax: "Рост до, см", weightMin: "Вес от, кг", weightMax: "Вес до, кг" }).map(
              ([k, label]) => (
                <label key={k}>
                  {label}
                  <input className="w-24 rounded-lg border p-2" type="number" min={0} max={400} onChange={(e) => update(k, e.target.value)} />
                </label>
              ),
            )}
            <label>
              <span>
                <input type="checkbox" onChange={(e) => update("photos", e.target.checked ? "true" : "")} /> Только с фото
              </span>
            </label>
          </>
        ) : (
          <label>
            Показать
            <select onChange={(e) => update("filter", e.target.value)}>
              <option value="all">Все отзывы</option>
              <option value="unanswered">Без ответа</option>
              <option value="low">Оценка 1–2</option>
              <option value="dispute">Спорные</option>
            </select>
          </label>
        )}
      </div>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : !data ? (
        <p>Загружаем отзывы…</p>
      ) : !data.items.length ? (
        <p>Отзывов по выбранным условиям пока нет.</p>
      ) : (
        <ul className="grid gap-3">
          {data.items.map((r) => (
            <ReviewCard key={r.id} review={r} showListing={!id} onChange={() => void mutate()} />
          ))}
        </ul>
      )}
      {(page > 1 || (data?.total ?? 0) > 20) && (
        <nav className="flex items-center gap-3" aria-label="Страницы отзывов">
          <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Назад
          </Button>
          {page}
          <Button disabled={page * 20 >= (data?.total ?? 0)} onClick={() => setPage(page + 1)}>
            Далее
          </Button>
        </nav>
      )}
    </section>
  );
}
