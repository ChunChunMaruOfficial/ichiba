"use client";

import { IconArrowUpRight } from "@/components/ui";
import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/components/session";
import useSWR from "swr";
import { IconHeart, IconMessage, IconReceipt, IconTag, IconBell, IconSettings, IconChevronRight, IconBag, Button, ButtonLink } from "@/components/ui";
import { rememberPocket } from "@/lib/telegram-shop";
import { SwipeDeck } from "@/components/search-results-lazy";
import { SakuraBranch } from "@/components/shop/sakura-branch";
import { Wordmark } from "@/components/logo";
import { DEAL_STATUS } from "@/lib/labels";
import type { Me, RequestStatus } from "@/lib/types";
import { useRouter } from "next/navigation";
import styles from "./telegram.module.css";

type Host = { initData: string; ready(): void; expand(): void };
const host = () =>
  (window as Window & { Telegram?: { WebApp?: Host } }).Telegram?.WebApp;
export default function MiniApp() {
  const { me, loading, refresh, openAuth } = useSession();
  const [ready, setReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const attempted = useRef(false);
  useEffect(() => {
    const next = new URLSearchParams(location.search).get("next");
    if (!me && !(next?.startsWith("/admin") && !loading && ready && !signingIn && (!host()?.initData || attempted.current))) return;
    if (!next || !/^\/(telegram\/offers|admin|settings|deals|messages|sales|item|buy|journal|notifications|wardrobe|u)([/?#]|$)/.test(next)) return;
    const target = new URL(next, location.origin);
    if (target.origin === location.origin && !target.pathname.startsWith("//")) {
      history.replaceState(history.state, "", "/telegram");
      router.push(target.pathname + target.search + target.hash);
    }
  }, [me,router,loading,ready,signingIn]);
  useEffect(() => {
    const data = ready && host()?.initData;
    if (!data || loading || me || attempted.current || new URLSearchParams(location.search).has("signedOut")) return;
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
    <div className={`page-narrow ${styles.page}`}>
      <Script
        src="https://telegram.org/js/telegram-web-app.js"
        onError={() => setReady(true)}
        onReady={() => {
          rememberPocket();
          host()?.ready();
          host()?.expand();
          setReady(true);
        }}
      />
      <header className="flex items-center gap-2 mb-5">
        <Wordmark className="h-[26px] w-auto" />
        <span className="font-display text-xl text-muted">pocket</span>
        <Link className="ml-auto p-3" href="/notifications" aria-label="Уведомления"><IconBell /></Link>
        <Link className="p-3" href="/settings#telegram" aria-label="Настройки"><IconSettings /></Link>
      </header>
      {me ? <Pocket key={me.id} me={me}/> : <section className="rounded-3xl bg-surface p-6">
        <h1 className="font-display text-3xl mb-3">Всё под рукой</h1>

        <Button disabled={loading || signingIn} onClick={() => openAuth()}>{loading || signingIn ? "Входим…" : "Войти в ichiba"}</Button>
        {error && <p role="status">{error}</p>}
      </section>}
    </div>
  );
}

type Summary = {
  weeklyLikes: number; draft: { id:string; title:string | null } | null;
  stock: Record<string, number>;
  followers: number; sales: number; handover: number; favorites: number; following: number;
  purchases: {id:string; number:number; seller:{username:string}; status: RequestStatus}[];
};

function Pocket({me}: {me: Me}) {
  const key = "?account=" + encodeURIComponent(me.id);
  const options = { refreshInterval: 30000 };
  const summary = useSWR<Summary>("/users/me/pocket" + key,options);
  const dashboard = useSWR<Record<string,number>>("/users/me/seller-dashboard" + key,options);
  const d = summary.data;
  const counts = dashboard.data;
  const seenKey = "pocket-likes:" + me.id;
  const [seen] = useState(() => {
    try { return Number(localStorage.getItem(seenKey)) || 0; } catch { return 0; }
  });
  const storage = "pocket-mode:" + me.id;
  const [buy,setBuy] = useState(() => {
    if (typeof window !== "undefined" && new URLSearchParams(location.search).has("market")) return true;
    try { return sessionStorage.getItem(storage) === "buy"; } catch { return false; }
  });
  function switchMode(value:boolean) {
    setBuy(value);
    try { sessionStorage.setItem(storage,value ? "buy" : "sell"); } catch {}
  }
  const [market,setMarket] = useState<"brands"|"resale">(()=>typeof window !== "undefined" && new URLSearchParams(location.search).get("market")==="resale" ? "resale":"brands");
  const metrics = me.isBrand
    ? [[d?.followers,"Новые подписчики"],[d?.weeklyLikes,"Сохранения"],[d?.sales,"Сделки"]]
    : [[d && (d.stock.PUBLISHED ?? 0),"В продаже"],[d && (d.stock.RESERVED ?? 0),"В резерве"],[d && (d.stock.DRAFT ?? 0),"Черновики"]];
  const tasks = [
    [IconReceipt,"Заявки на покупку","/telegram/requests",counts?.requests],
    [IconTag,"Предложения цены","/telegram/offers",counts?.offers],
    [IconMessage,"Новые чаты","/telegram/chats",counts?.chats],
    [IconBag,"К передаче","/sales",d?.handover],
  ] as const;
  const active = tasks.filter(t => (t[3] ?? 0) > 0);
  return <>
    <div className={buy ? "hidden" : "flex items-center justify-between gap-2"}>
      <h1 className="truncate font-display text-3xl font-bold">{me.brandName || "@"+me.username}</h1>
      {me.role === "ADMIN" && <ButtonLink href="/admin" variant="secondary" size="sm">Админка</ButtonLink>}
    </div>
    <nav className={styles.tabs}>
      <button aria-pressed={!buy} onClick={()=>switchMode(false)}>{me.isBrand ? "Бренд" : "Продажи"}</button>
      <button aria-pressed={buy} onClick={()=>switchMode(true)}>Покупки</button>
    </nav>
    {!me.telegram?.linked && <Link className={styles.row} href="/settings#telegram">Подключить уведомления <IconChevronRight/></Link>}
    {(summary.error || (!buy && dashboard.error)) && <Button variant="secondary" onClick={()=>{void summary.mutate();void dashboard.mutate();}}>Повторить загрузку</Button>}
    {buy ? <>
      <nav aria-label="Вещи для подбора" className={styles.market}>
        <button aria-pressed={market==="brands"} onClick={()=>setMarket("brands")}>Бренды</button>
        <button aria-pressed={market==="resale"} onClick={()=>setMarket("resale")}>Вторичка</button>
        <Link href="/purchases" className="ml-auto">Заказы <IconArrowUpRight /></Link>
      </nav>
      <div className={styles.deck}><SwipeDeck key={market} context="swipe_mode" market={market} limit={30}/></div>
      <h2 className={styles.heading}>Последние активные покупки</h2>
      {d?.purchases.map(p=><Link key={p.id} href={"/deals/"+p.id} className={styles.row}>
        <span>№ {p.number} · @{p.seller.username}</span><strong>{DEAL_STATUS[p.status].buyer}</strong>
      </Link>)}
      {!d && !summary.error && <p role="status">Загружаем…</p>}
      {d?.purchases.length === 0 && <p className="text-muted mb-4">Активных покупок пока нет.</p>}
      <Link className={styles.row} href="/purchases">Мои заказы <IconChevronRight/></Link>
      <h2 className={styles.heading}>Мои подборки</h2>
      <Link className={styles.row} href="/favorites">В продаже из избранного <strong>{d?.favorites ?? "—"}</strong></Link>
      <Link className={styles.row} href="/following">Подписки <strong>{d?.following ?? "—"}</strong></Link>
      <Button variant="secondary" onClick={()=>window.scrollTo({top:0})}>К подбору вещей</Button>
    </> : <>
      {active.length > 0 && <>
      <h2 className={styles.heading}>Дела магазина</h2>
      <div className="rounded-3xl bg-surface px-4">
        {active.map(([Icon,label,url,n])=>
          <Link key={url} href={url} className={styles.task}>
            <Icon className="size-5 text-muted"/>{label}
            <strong className={n ? styles.badge : "ml-auto text-muted"}>{n ?? "—"}</strong>
            <IconChevronRight className="size-4 text-muted"/>
          </Link>)}
      </div>
      </>}
      <Link href={me.isBrand ? "/sales/stats" : "/wardrobe"} className={"aizome "+styles.report}>
        <SakuraBranch className={styles.branch}/>
        <h2 className={styles.heading}>{me.isBrand ? "Бренд за 7 дней" : "Мои объявления"} <span aria-hidden><IconArrowUpRight /></span></h2>
        <dl className={styles.metrics}>{metrics.map(([n,label])=><div key={label}>
          <dt>{label}</dt><dd>{n ?? "—"}</dd>
        </div>)}</dl>
      </Link>
      {(counts?.likes ?? 0)>0 && (counts?.latestLike ?? 0)>seen && <Link href={"/telegram/likes?latest="+counts?.latestLike} className={styles.row}><IconHeart className="size-5 text-shu"/>Лайки за 28 дней<strong className="ml-auto">{counts?.likes}</strong></Link>}
      <ButtonLink href="/sell" block size="lg" className="mt-4">＋ Выставить вещь</ButtonLink>
      {d?.draft && <Link className={styles.draft} href={"/sell?draft="+encodeURIComponent(d.draft.id)}>
        <span className="min-w-0"><strong>Продолжить черновик</strong><span className="block truncate text-sm text-muted">{d.draft.title || "Вещь без названия"}</span></span>
        <IconChevronRight className="size-5 shrink-0"/>
      </Link>}
      <div className="flex justify-around my-5 text-sm font-medium">
        <Link href="/sales">Все продажи</Link><Link href="/sales/stats">Статистика</Link>
        <Link href={"/u/"+encodeURIComponent(me.username)}>Витрина <IconArrowUpRight /></Link>
      </div>
    </>}

  </>;
}
