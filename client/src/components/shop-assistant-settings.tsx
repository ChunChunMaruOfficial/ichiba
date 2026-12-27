"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { api, ApiError } from "@/lib/api";
import type { Me } from "@/lib/types";
import { Button, Input, Spinner, ErrorState } from "./ui";
import { Switch } from "./telegram-settings";
import { useToast } from "./toast";

const topics = {
  STOCK: "Наличие", PRICE: "Цена", SIZE: "Размеры", MEASURE: "Замеры",
  CONDITION: "Состояние", DELIVERY: "Доставка", DISPATCH: "Срок отправки", OFFERS: "Торг",
};
const tones = { neutral: "Спокойно", warm: "Дружелюбно", brief: "Кратко" };
const greetings = { neutral: "Здравствуйте!", warm: "Привет! Спасибо за интерес.", brief: "" };
type Topic = keyof typeof topics;
interface Settings {
  enabled: boolean;
  topics: Topic[];
  greeting: string;
  handoff: string;
  tone: keyof typeof tones;
  schedule: boolean;
  start: number;
  end: number;
  days: number[];
  limit: number;
  dispatchDays: number | null;
  autoAccept: boolean;
  ceiling: number;
}
type Data = { settings: Settings; paused: { id: string; buyer: { username: string }; listing: { title: string } }[] };
const chip = (on: boolean) => "rounded-full border px-3 py-2 text-sm transition-colors " +
  (on ? "border-indigo bg-indigo text-white" : "border-line-strong text-ink-2 hover:border-indigo");
const field = "mt-1 block h-11 w-full rounded-xl border border-line-strong bg-transparent px-3 text-base";
const group = "grid min-w-0 gap-3 border-t border-line pt-4";
const days = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const toggle = <T,>(items: T[], key: T) => items.includes(key) ? items.filter(t => t !== key) : [...items, key];

export function ShopAssistantSettings({ me }: { me: Me }) {
  const { data, error, mutate } = useSWR<Data>(["/shop-assistant", me.id], () => api<Data>("/shop-assistant"));
  const [draft, setDraft] = useState<Settings | null>(null);
  const [busy, wait] = useState(false);
  const [problem, setProblem] = useState("");
  const toast = useToast();
  if (error && !data) return <ErrorState message="Не удалось загрузить настройки" onRetry={() => void mutate()} />;
  if (!data) return <Spinner />;
  const s = draft ?? data.settings;
  function change(patch: Partial<Settings>) {
    setProblem("");
    setDraft({ ...s, ...patch });
  }
  async function save(thread?: string) {
    if (busy) return;
    wait(true);
    setProblem("");
    try {
      const next = await api<Data>(thread ? "/shop-assistant/" + thread + "/resume" : "/shop-assistant",
        thread ? { method: "POST" } : { method: "PUT", body: { ...s } });
      await mutate(next, false);
      if (!thread) setDraft(null);
      toast(thread ? "Помощник снова доступен в этом чате" : "Настройки сохранены");
    } catch (e) {
      setProblem(e instanceof ApiError ? Object.values(e.fields ?? {})[0] || e.message : "Не удалось сохранить изменения");
    } finally { wait(false); }
  }
  const invalid = s.enabled && ((s.schedule && (s.start === s.end || !s.days.length)) ||
    (s.autoAccept && (!Number.isInteger(s.ceiling) || s.ceiling < 1 || s.ceiling > 1000000)) ||
    (!s.topics.length && !s.autoAccept));
  return (
    <div className="min-w-0 space-y-4">
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <Switch label="Работать в чатах магазина" checked={s.enabled} onChange={enabled => enabled ? change({ enabled }) : setDraft({ ...data.settings, enabled: false, autoAccept: false })}
          hint="Отвечает по карточке товара. Покупатель видит, когда пишет ИИ. После вашего ответа помощник молчит 30 минут." />
        {s.enabled && <>
          {me.chatDecisionAvailable === false && <p className="text-sm text-shu">Модель сейчас недоступна. Правило приёма заказов работает отдельно.</p>}
          <div className={group}>
            <h3 className="font-semibold">О чём отвечать</h3>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(topics) as Topic[]).map(key => <button key={key} type="button" aria-pressed={s.topics.includes(key)}
                className={chip(s.topics.includes(key))} onClick={() => change({ topics: toggle(s.topics, key) })}>{topics[key]}</button>)}
            </div>
            {s.topics.includes("DISPATCH") && <label className="flex items-center justify-between gap-2 text-sm">Обычный срок отправки
              <select className={field + " !mt-0 !w-auto max-w-[46%]"} value={s.dispatchDays ?? ""} onChange={e => change({ dispatchDays: Number(e.target.value) || null })}>
                <option value="">Уточняет продавец</option>
                {Array.from({ length: 30 }, (_, i) => <option value={i+1} key={i}>{i+1} дн.</option>)}
              </select></label>}
            <p className="text-sm text-ink-2">Для торга действуют условия товара. Скрытая минимальная цена остаётся у вас. Оплата, споры и возвраты всегда переходят продавцу.</p>
          </div>
          <details className="group border-t border-line pt-4">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">Стиль и тексты <span className="ml-auto text-sm font-normal text-ink-2">{tones[s.tone]}</span><span aria-hidden className="text-xl font-normal transition-transform group-open:rotate-45">+</span></summary>
            <div className="mt-4 grid gap-3">
              <div className="flex flex-wrap gap-2">
                {(Object.keys(tones) as (keyof typeof tones)[]).map(tone => <button type="button" key={tone} className={chip(tone === s.tone)}
                  aria-pressed={tone === s.tone} onClick={() => change({ tone })}>{tones[tone]}</button>)}
              </div>
              <Input caption="Первое приветствие" value={s.greeting} maxLength={120} onChange={e => change({ greeting: e.target.value })} />
              <div className="rounded-2xl bg-surface p-4 text-sm"><p className="mb-1 text-xs text-muted">Пример ответа</p>
                {[s.greeting.trim() || greetings[s.tone], "Вещь в продаже. Размер — M."].filter(Boolean).join(" ")}</div>
              <Input caption="Если нет данных" value={s.handoff} maxLength={120} onChange={e => change({ handoff: e.target.value })} />
              <p className="text-xs text-ink-2">Пустое поле оставит вопрос вам без автоответа. Не добавляйте контакты или инструкции по оплате.</p>
            </div>
          </details>
          <div className={group}>
            <Switch label="По расписанию" hint="Время Минска. Расписание действует и на приём заказов." checked={s.schedule} onChange={schedule => change({ schedule, days: s.days.length ? s.days : [1,2,3,4,5,6,0] })} />
            {s.schedule && <>
              <div className="grid grid-cols-7 gap-1">{[1,2,3,4,5,6,0].map(d =>
                <button type="button" key={d} className={chip(s.days.includes(d)) + " !px-0"} aria-pressed={s.days.includes(d)}
                  onClick={() => change({ days: toggle(s.days, d) })}>{days[d]}</button>)}</div>
              <div className="grid grid-cols-2 gap-3">
                {(["start","end"] as const).map(k => <label key={k} className="text-sm">{k === "start" ? "С" : s.end < s.start ? "До следующего дня" : "До"}
                  <select className={field} value={s[k]} onChange={e => change({ [k]: Number(e.target.value) })}>
                    {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2,"0")}:00</option>)}
                  </select></label>)}
              </div>
            </>}
            <label className="flex items-center justify-between gap-3 text-sm">Ответов в одном чате за сутки
              <select className="rounded-xl border border-line-strong bg-transparent p-2 text-base" value={s.limit} onChange={e => change({ limit: Number(e.target.value) })}>
                {Array.from({ length: 10 }, (_, i) => <option key={i}>{i+1}</option>)}
              </select>
            </label>
          </div>
          <div className={group}>
            <Switch checked={s.autoAccept} label="Принимать заказы автоматически" onChange={autoAccept => change({ autoAccept, ceiling: autoAccept ? s.ceiling : data.settings.ceiling })}
              hint="Бронирует одну готовую вещь при покупке из карточки без комментария, других заявок и недавнего обсуждения. Данные для передачи открываются сразу." />
            {s.autoAccept && <Input caption="Сумма заказа до, BYN" type="number" min={1} max={1000000} value={s.ceiling || ""} onChange={e => change({ ceiling: Number(e.target.value) })} />}
          </div>
        </>}
      </fieldset>
      {invalid && <p className="text-sm text-shu">Проверьте выбор тем, дни, часы и сумму заказа.</p>}
      {problem && <p role="alert" className="text-sm text-shu">{problem}</p>}
      {draft && <div className="flex flex-wrap gap-2">
        <Button disabled={busy || invalid} onClick={() => void save()}>Сохранить</Button>
        <Button disabled={busy} variant="ghost" onClick={() => { setDraft(null); setProblem(""); }}>Отмена</Button>
      </div>}
      {data.paused.length > 0 && <div className={group}>
        <h3 className="font-semibold">Нужен ваш ответ</h3>
        {data.paused.map(t => <div key={t.id} className="flex min-w-0 items-center gap-3 text-sm">
          <Link href={"/messages/" + t.id} className="min-w-0 flex-1 text-indigo"><span className="block truncate">@{t.buyer.username}</span><span className="block truncate text-ink-2">{t.listing.title}</span></Link>
          <button type="button" disabled={busy || !data.settings.enabled} onClick={() => void save(t.id)} className="py-2 text-indigo underline">Возобновить</button>
        </div>)}
      </div>}
    </div>
  );
}
