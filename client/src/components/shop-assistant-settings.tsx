"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { api, ApiError } from "@/lib/api";
import type { Me } from "@/lib/types";
import { Button, Field, Input, Spinner, ErrorState, Modal, IconMessage, IconChevronRight } from "./ui";
import { Select } from "./select";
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
type Data = { configured: boolean; settings: Settings; paused: { id: string; buyer: { username: string }; listing: { title: string } }[] };
const chip = (on: boolean) => "rounded-full border px-3 py-2 text-sm transition-colors " +
  (on ? "border-indigo bg-indigo text-white" : "border-line-strong text-ink-2 hover:border-indigo");
const panel = "min-w-0 rounded-3xl border border-line bg-surface p-4 sm:p-5";
const group = panel + " grid gap-4";
const days = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const toggle = <T,>(items: T[], key: T) => items.includes(key) ? items.filter(t => t !== key) : [...items, key];

export function ShopAssistantSettings({ me }: { me: Me }) {
  const { data, error, mutate } = useSWR<Data>(["/shop-assistant", me.id], () => api<Data>("/shop-assistant"));
  const [draft, setDraft] = useState<Settings | null>(null);
  const [step, setStep] = useState<"intro" | "setup" | null>(null);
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
        thread ? { method: "POST" } : { method: "PUT", body: step === "setup" ? { ...s, enabled: true, autoAccept: false } : { ...s } });
      await mutate(next, false);
      if (!thread) { setDraft(null); setStep(null); }
      toast(thread ? "Помощник снова доступен в этом чате" : "Настройки сохранены");
    } catch (e) {
      setProblem(e instanceof ApiError ? Object.values(e.fields ?? {})[0] || e.message : "Не удалось сохранить изменения");
    } finally { wait(false); }
  }
  const topicButtons = (
    <div className="grid grid-cols-2 gap-2">
      {(Object.keys(topics) as Topic[]).map(key => (
        <button type="button" key={key} aria-pressed={s.topics.includes(key)}
          className={chip(s.topics.includes(key)) + " min-h-11 !px-1 text-balance leading-tight"}
          onClick={() => change({ topics: toggle(s.topics, key) })}>{topics[key]}</button>
      ))}
    </div>
  );
  if (!data.configured && !data.settings.enabled) {
    const close = () => {
      if (busy) return;
      setStep(null);
      setDraft(null);
      setProblem("");
    };
    return (
      <>
        <button type="button" aria-haspopup="dialog" onClick={() => setStep("intro")}
          className="flex w-full items-center gap-4 rounded-3xl border border-line bg-surface p-5 text-left transition-colors hover:border-indigo/40">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-indigo text-white"><IconMessage className="size-6" /></span>
          <span className="flex-1">
            <span className="block text-lg font-bold">Помощник магазина</span>
            <span className="text-sm text-indigo">Узнать, что это</span>
          </span>
          <IconChevronRight className="size-5 shrink-0 text-indigo" />
        </button>
        <Modal open={step !== null} title={step === "setup" ? "Настройка ответов" : "Помощник магазина"}
          onClose={close} onBack={step === "setup" && !busy ? () => setStep("intro") : undefined} backLabel="К описанию">
          {step === "intro" ? (
            <div className="grid gap-4">
              <p>ИИ отвечает покупателям по данным из карточки вещи. Сложные вопросы оставляет вам.</p>
              <div className="grid gap-2 rounded-2xl bg-paper p-4 text-sm">
                <p className="justify-self-end rounded-2xl rounded-br-sm bg-indigo px-4 py-2 text-white">Есть размер M?</p>
                <div className="justify-self-start rounded-2xl rounded-bl-sm bg-surface px-4 py-2">
                  <span className="block text-xs font-semibold text-indigo">Помощник · ИИ</span>
                  Да, размер M в наличии.
                </div>
              </div>
              <p className="text-sm text-ink-2">Покупатель видит, что пишет ИИ. После вашего ответа помощник берёт паузу на 30 минут в этом чате.</p>
              <Button block onClick={() => setStep("setup")}>Настроить ответы</Button>
            </div>
          ) : (
            <fieldset disabled={busy} className="grid min-w-0 gap-4">
              <h3 className="font-semibold">О чём отвечать</h3>
              {topicButtons}
              <h3 className="font-semibold">Как общаться</h3>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(tones) as Settings["tone"][]).map(tone => (
                  <button key={tone} type="button" className={chip(s.tone === tone)} aria-pressed={s.tone === tone}
                    onClick={() => change({ tone })}>{tones[tone]}</button>
                ))}
              </div>
              <p className="text-sm text-ink-2">Ответы в любое время, до {s.limit} в сутки на чат. Заказы принимаете вы.</p>
              {!s.topics.length && <p className="text-sm text-shu">Выберите хотя бы одну тему.</p>}
              {me.chatDecisionAvailable === false && <p className="text-sm text-shu">ИИ временно недоступен. Ответы начнутся, когда он снова заработает.</p>}
              {problem && <p role="alert" className="text-sm text-shu">{problem}</p>}
              <Button block loading={busy} disabled={!s.topics.length} onClick={() => void save()}>Включить помощника</Button>
            </fieldset>
          )}
        </Modal>
      </>
    );
  }
  const invalid = s.enabled && ((s.schedule && (s.start === s.end || !s.days.length)) ||
    (s.autoAccept && (!Number.isInteger(s.ceiling) || s.ceiling < 1 || s.ceiling > 1000000)) ||
    (!s.topics.length && !s.autoAccept));
  return (
    <div className="min-w-0 space-y-4">
      <h2 className="text-xl font-bold">Помощник магазина</h2>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="rounded-3xl border border-indigo/15 bg-indigo/5 p-1 sm:p-2">
        <Switch label="Работать в чатах магазина" checked={s.enabled} onChange={enabled => enabled ? change({ enabled }) : setDraft({ ...data.settings, enabled: false, autoAccept: false })}
          hint="Отвечает по карточке товара. Покупатель видит, когда пишет ИИ. После вашего ответа помощник молчит 30 минут." />
        </div>
        {s.enabled && <>
          {me.chatDecisionAvailable === false && <p className="text-sm text-shu">Модель сейчас недоступна. Правило приёма заказов работает отдельно.</p>}
          <div className="grid items-start gap-4 md:grid-cols-2">
          <div className="grid min-w-0 gap-4">
          <div className={group}>
            <h3 className="font-semibold">О чём отвечать</h3>
            {topicButtons}
            {s.topics.includes("DISPATCH") && (
              <Field label="Обычный срок отправки" htmlFor="assistant-dispatch">
              <Select id="assistant-dispatch" aria-label="Обычный срок отправки" value={String(s.dispatchDays ?? "seller")}
                onChange={v => change({ dispatchDays: v === "seller" ? null : Number(v) })}
                options={[{ value: "seller", label: "Уточняет продавец" },
                  ...Array.from({ length: 30 }, (_, i) => ({ value: String(i+1), label: (i+1) + " дн." }))]} />
              </Field>
            )}
            <p className="text-sm text-ink-2">Для торга действуют условия товара. Скрытая минимальная цена остаётся у вас. Оплата, споры и возвраты всегда переходят продавцу.</p>
          </div>
          <details className={panel + " group"}>
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden">Стиль и тексты <span className="ml-auto text-sm font-normal text-ink-2">{tones[s.tone]}</span><span aria-hidden className="text-xl font-normal transition-transform group-open:rotate-45">+</span></summary>
            <div className="mt-4 grid gap-3">
              <div className="flex flex-wrap gap-2">
                {(Object.keys(tones) as (keyof typeof tones)[]).map(tone => <button type="button" key={tone} className={chip(tone === s.tone)}
                  aria-pressed={tone === s.tone} onClick={() => change({ tone })}>{tones[tone]}</button>)}
              </div>
              <Input caption="Первое приветствие" value={s.greeting} maxLength={120} onChange={e => change({ greeting: e.target.value })} />
              <div className="rounded-2xl bg-paper p-4 text-sm"><p className="mb-1 text-xs text-muted">Пример ответа</p>
                {[s.greeting.trim() || greetings[s.tone], "Вещь в продаже. Размер — M."].filter(Boolean).join(" ")}</div>
              <Input caption="Если нет данных" value={s.handoff} maxLength={120} onChange={e => change({ handoff: e.target.value })} />
              <p className="text-xs text-ink-2">Пустое поле оставит вопрос вам без автоответа. Не добавляйте контакты или инструкции по оплате.</p>
            </div>
          </details>
          </div>
          <div className="grid min-w-0 gap-4">
          <div className={group}>
            <div className="-m-2"><Switch label="По расписанию" hint="Время Минска. Расписание действует и на приём заказов." checked={s.schedule} onChange={schedule => change({ schedule, days: s.days.length ? s.days : [1,2,3,4,5,6,0] })} /></div>
            {s.schedule && <>
              <div className="grid grid-cols-7 gap-1">{[1,2,3,4,5,6,0].map(d =>
                <button type="button" key={d} className={chip(s.days.includes(d)) + " !px-0"} aria-pressed={s.days.includes(d)}
                  onClick={() => change({ days: toggle(s.days, d) })}>{days[d]}</button>)}</div>
              <div className="grid grid-cols-2 gap-3">
                {(["start","end"] as const).map(k => (
                  <Field key={k} label={k === "start" ? "С" : "До"} htmlFor={"assistant-" + k}>
                  <Select id={"assistant-" + k} aria-label={k === "start" ? "С" : "До"} value={String(s[k])}
                    onChange={v => change({ [k]: Number(v) })}
                    options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: String(h).padStart(2,"0")+":00" }))} />
                  </Field>
                ))}
              </div>
              {s.end < s.start && <p className="text-xs text-muted">До следующего дня</p>}
            </>}
            <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
              <span className="text-sm">Ответов в одном чате за сутки</span>
              <div className="flex shrink-0 items-center rounded-full border border-line bg-paper">
                <button type="button" aria-label="Уменьшить лимит" className="size-10 text-xl text-indigo disabled:opacity-30"
                  disabled={s.limit <= 1} onClick={() => change({ limit: s.limit - 1 })}>−</button>
                <output className="tabular w-6 text-center font-semibold">{s.limit}</output>
                <button type="button" aria-label="Увеличить лимит" className="size-10 text-xl text-indigo disabled:opacity-30"
                  disabled={s.limit >= 10} onClick={() => change({ limit: s.limit + 1 })}>+</button>
              </div>
            </div>
          </div>
          <div className={group}>
            <div className="-m-2"><Switch checked={s.autoAccept} label="Принимать заказы автоматически" onChange={autoAccept => change({ autoAccept, ceiling: autoAccept ? s.ceiling : data.settings.ceiling })}
              hint="Бронирует одну готовую вещь при покупке из карточки без комментария, других заявок и недавнего обсуждения. Данные для передачи открываются сразу." /></div>
            {s.autoAccept && <Input caption="Сумма заказа до, BYN" type="number" min={1} max={1000000} value={s.ceiling || ""} onChange={e => change({ ceiling: Number(e.target.value) })} />}
          </div>
          </div>
          </div>
        </>}
      </fieldset>
      {invalid && <p className="text-sm text-shu">Проверьте выбор тем, дни, часы и сумму заказа.</p>}
      {problem && <p role="alert" className="text-sm text-shu">{problem}</p>}
      {draft && <div className="flex justify-end gap-2">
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
