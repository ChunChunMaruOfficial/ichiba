"use client";
import { BackHeading } from "@/components/back-heading";
import Link from "next/link";
import { useState, useEffect } from "react";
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
  likes: "За последние 28 дней сохранений пока нет.",
};

function Entries({ section, userId }: { section: Section; userId: string }) {
  const [page, setPage] = useState(1);
  const url = `/users/me/seller-dashboard?section=${section}&page=${page}`;
  const { data, error, mutate } = useSWR<Page<Row> | Page<Offer>>(url + "&account=" + encodeURIComponent(userId));
  useEffect(() => {
    if (section !== "likes" || !data?.items.length || error) return;
    const latest = Number(new URLSearchParams(location.search).get("latest"));
    if (!Number.isSafeInteger(latest) || latest <= 0 || latest > Date.now()+60000) return;
    try {
      const key = "pocket-likes:" + userId;
      if (latest > Number(localStorage.getItem(key))) localStorage.setItem(key,String(latest));
    } catch { /* Storage can be disabled in the webview. */ }
  }, [data,error,section,userId]);
  return <div className={`page-narrow ${styles.page}`}>
    <div className="mb-5">
      <BackHeading href="/telegram" label="Мой магазин">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{sections[section]}</h1>
      </BackHeading>
    </div>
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
