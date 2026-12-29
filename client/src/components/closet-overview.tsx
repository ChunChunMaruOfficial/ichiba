"use client";
import Link from "next/link";
import useSWR from "swr";
import type { Card } from "@/lib/types";
import { HeadingAction, IconHanger, IconSearch } from "./ui";
import styles from "./closet-overview.module.css";

type Photo = { cover: string | null };
type Overview = {
  count: number;
  pieces: Photo[];
  searches: { label: string }[];
  looks: number;
  latest?: string;
  outfit: Photo[];
};

function Photos({ items }: { items: Photo[] }) {
  return (
    <div aria-hidden className={styles.photos}>
      {items.map(({ cover }, i) => (
        <span key={i}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {cover ? <img src={cover} alt="" /> : <IconHanger className="size-7 text-muted" />}
        </span>
      ))}
    </div>
  );
}

export function ClosetOverview() {
  const personal = useSWR<Overview>("/closet/overview");
  const favorites = useSWR<{ items: Card[]; total: number; priceDropped: number }>("/favorites?sort=recent");
  const data = personal.data,
    fav = favorites.data;
  const cards = [
    { key: "wear", title: "Ношу", count: data?.count, preview: <Photos items={data?.pieces ?? []} /> },
    {
      key: "want",
      title: "Хочу",
      count: fav?.total,
      preview: <Photos items={fav?.items.slice(0, 3).map((i) => ({ cover: i.cover?.urls.s ?? null })) ?? []} />,
    },
    {
      key: "seek",
      title: "Ищу",
      count: data?.searches.length,
      preview: (
        <div className={styles.queries}>
          {data?.searches.slice(0, 3).map(({ label }, i) => (
            <div key={i}>
              <IconSearch className="size-4 shrink-0" />
              <span className="truncate">{label}</span>
            </div>
          ))}
        </div>
      ),
    },
    { key: "looks", title: "Образы", count: data?.looks, preview: <Photos items={data?.outfit ?? []} /> },
  ].filter((c) => c.count);
  if (!cards.length && !personal.error && !favorites.error) return null;
  return (
    <section aria-label="Личный гардероб" className="mt-7">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-2xl font-semibold tracking-tight md:text-3xl">Мой гардероб</h2>
        <HeadingAction href="/purchases" icon="orders" label="Мои заказы" />
      </div>
      <nav aria-label="Мой гардероб" className={styles.shelf}>
        {cards.map((c) => (
          <Link href={c.key === "wear" ? "/purchases#wardrobe" : "/wardrobe?space=" + c.key} key={c.key} data-kind={c.key} className={styles.tile}>
            <div className={styles.label}>
              {c.title} <span>{c.count}</span>
              <span aria-hidden className={styles.arrow}>
                ↗
              </span>
            </div>
            {c.preview}
          </Link>
        ))}
      </nav>
      {(personal.error || favorites.error) && (
        <button
          className="mt-3 text-sm underline"
          onClick={() => {
            void personal.mutate();
            void favorites.mutate();
          }}
        >
          Загрузить личные разделы ещё раз
        </button>
      )}
    </section>
  );
}
