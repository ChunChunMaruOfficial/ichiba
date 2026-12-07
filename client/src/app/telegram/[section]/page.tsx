"use client";
import Link from "next/link";
import { useState } from "react";
import { useParams, notFound } from "next/navigation";
import useSWR from "swr";
import { RequireAuth } from "@/components/require-auth";
import { OfferCard } from "@/components/offer";
import { Button, ErrorState } from "@/components/ui";
import type { Offer } from "@/lib/types";
import { sections, type Section } from "../sections";
import styles from "../telegram.module.css";

type Row = { id: string; title: string; subtitle?: string; count?: number };
type Page<T> = { items: T[]; hasMore: boolean };
const empty = {
  chats: "Все входящие переписки прочитаны.",
  offers: "Предложений, которые ждут вашего ответа, пока нет.",
  requests: "Новых заявок на покупку пока нет.",
  likes: "За последние семь дней сохранений пока нет.",
};

function Entries({ section, userId }: { section: Section; userId: string }) {
  const [page, setPage] = useState(1);
  const url = `/users/me/seller-dashboard?section=${section}&page=${page}`;
  const { data, error, mutate } = useSWR<Page<Row> | Page<Offer>>(url + "&account=" + encodeURIComponent(userId));
  return <div className={styles.page}>
    <Link href="/telegram">← Мой магазин</Link>
    <h1 className="my-5 font-display text-3xl font-bold">{sections[section]}</h1>
    {error ? <ErrorState message="Не удалось загрузить список" onRetry={() => mutate()} /> :
      !data ? <p role="status">Загружаем…</p> :
      !data.items.length ? <p>{empty[section]}</p> :
      <div className="grid gap-3">{section === "offers"
        ? (data.items as Offer[]).map(o => <OfferCard key={o.id} offer={o} onChange={() => {void mutate();}} />)
        : (data.items as Row[]).map(r => <Link className={styles.row} key={r.id}
            href={`${section === "likes" ? "/item" : section === "requests" ? "/deals" : "/messages"}/${r.id}`}>
            <strong>{r.title}</strong><span>{section === "likes" ? "♥ " + r.count : "@" + r.subtitle}</span>
          </Link>)}</div>}
    <div className="mt-4 flex justify-between">
      {page > 1 && <Button variant="secondary" onClick={() => setPage(page - 1)}>Назад</Button>}
      {data?.hasMore && <Button variant="secondary" onClick={() => setPage(page + 1)}>Дальше</Button>}
    </div>
  </div>;
}
export default function Detail() {
  const { section } = useParams<{ section: string }>();
  if (!Object.hasOwn(sections, section)) notFound();
  return <RequireAuth>{me => <Entries key={me.id + section} userId={me.id} section={section as Section} />}</RequireAuth>;
}
