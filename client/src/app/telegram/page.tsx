"use client";

import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/components/session";
import useSWR from "swr";
import { IconHeart, IconMessage, IconReceipt, IconTag } from "@/components/ui";
import { sections, type Section } from "./sections";
import styles from "./telegram.module.css";

type Host = { initData: string; ready(): void; expand(): void };
const host = () =>
  (window as Window & { Telegram?: { WebApp?: Host } }).Telegram?.WebApp;
export default function MiniApp() {
  const { me, loading, refresh, openAuth } = useSession();
  const [ready, setReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState("");
  const dashboard = useSWR<Record<Section,number>>(me ? "/users/me/seller-dashboard?account=" + encodeURIComponent(me.id) : null, { refreshInterval: 30000 });
  const icons = { chats:IconMessage, offers:IconTag, requests:IconReceipt, likes:IconHeart };
  const attempted = useRef(false);
  useEffect(() => {
    const data = ready && host()?.initData;
    if (!data || loading || me || attempted.current) return;
    attempted.current = true;
    setSigningIn(true);
    api<{ user: unknown }>("/auth/telegram-mini", {
      method: "POST",
      body: { initData: data },
    })
      .then(async (result) => {
        if (result.user) await refresh();
      })
      .catch(() =>
        setError(
          "Вход через Telegram не удался. Можно войти по данным Ichiba.",
        ),
      )
      .finally(() => setSigningIn(false));
  }, [ready, loading, me, refresh]);
  return (
    <div className={styles.page}>
      <Script
        src="https://telegram.org/js/telegram-web-app.js"
        onReady={() => {
          host()?.ready();
          host()?.expand();
          setReady(true);
        }}
      />
      <header className={styles.hero}>
        <span aria-hidden="true">市場</span>
        <h1>{me ? <Link className={styles.shopLink} href={`/u/${encodeURIComponent(me.username)}`}>Мой магазин ↗</Link> : "Ichiba"}</h1>
        {me ? (
          <p>@{me.username}</p>
        ) : (
          <button disabled={loading || signingIn} onClick={openAuth}>
            {loading || signingIn ? "Входим…" : "Войти в Ichiba"}
          </button>
        )}
        {error && <p role="status">{error}</p>}
      </header>
      {me && <>
        <nav className={styles.grid} aria-label="Дела магазина">
          {(Object.keys(sections) as Section[]).map(key => {
            const Icon = icons[key];
            return <Link key={key} href={`/telegram/${key}`} className={styles.tile}>
              <Icon className="size-5 text-muted" /><strong>{dashboard.data?.[key] ?? "—"}</strong>
              <span>{sections[key]}</span>
            </Link>;
          })}
        </nav>
        {dashboard.error && <button onClick={() => dashboard.mutate()}>Обновить счётчики</button>}
        <Link className={styles.sell} href="/sell">＋ Выставить вещь</Link>
      </>}
    </div>
  );
}
