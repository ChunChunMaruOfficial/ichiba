"use client";

import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/components/session";
import styles from "./telegram.module.css";

type Host = { initData: string; ready(): void; expand(): void };
const host = () =>
  (window as Window & { Telegram?: { WebApp?: Host } }).Telegram?.WebApp;
type Entry = [label: string, href: string, count?: number];

function Links({ title, entries }: { title: string; entries: Entry[] }) {
  return (
    <section className={styles.group}>
      <h2>{title}</h2>
      <div>
        {entries.map(([label, href, count]) => (
          <Link href={href} key={href}>
            <span>{label}</span>
            {!!count && <b>{count}</b>}
            <i aria-hidden="true">↗</i>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function MiniApp() {
  const { me, loading, refresh, openAuth } = useSession();
  const [ready, setReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState("");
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
        <h1>{me ? "Мой магазин" : "Ichiba"}</h1>
        {me ? (
          <p>@{me.username}</p>
        ) : (
          <button disabled={loading || signingIn} onClick={openAuth}>
            {loading || signingIn ? "Входим…" : "Войти в Ichiba"}
          </button>
        )}
        {error && <p role="status">{error}</p>}
      </header>
      <Links
        title="Найти одежду"
        entries={[
          ["Каталог брендов", "/"],
          ["Вторичный рынок", "/resale"],
          ["Подбор свайпами", "/?mode=swipe"],
          ["Избранное", "/favorites"],
        ]}
      />
      <Links
        title="Мои дела"
        entries={[
          ["Покупки", "/purchases"],
          [
            "Продажи и предложения",
            "/sales",
            (me?.pendingSales ?? 0) + (me?.pendingOffers ?? 0),
          ],
          ["Переписки", "/messages", me?.unreadMessages],
          ["Уведомления", "/notifications", me?.unreadNotifications],
        ]}
      />
      <Links
        title="Мой гардероб"
        entries={[
          ["Мои вещи", "/wardrobe"],
          ["Выставить вещь", "/sell"],
          ["Статистика", "/sales/stats"],
          ["Настройки Telegram", "/settings#telegram"],
        ]}
      />
      {(!me || me.role === "ADMIN") && (
        <Links
          title="Управление Ichiba"
          entries={[
            ["Админ-панель", "/admin"],
            ["Журнал событий", "/admin/log"],
          ]}
        />
      )}
    </div>
  );
}
