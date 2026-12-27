"use client";
import { IconArrowUpRight } from "@/components/ui";
import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { api } from "@/lib/api";
import { Button, IconBell } from "@/components/ui";
import { useSession } from "@/components/session";
import { useTelegramShop } from "@/lib/telegram-shop";

type Alerts = {
  connected:boolean;
  mode:"instant"|"hourly"|"off";
  off:string[];
  muted:string[];
  groups:{id:string;label:string;actions:{code:string;label:string}[]}[];
};
const url = "/admin/pocket-alerts";
const modes = {instant:"Сразу",hourly:"Раз в час",off:"Тишина"};
const toggle = (list:string[],key:string)=>list.includes(key)?list.filter(k=>k!==key):[...list,key];

export function PocketAlerts() {
  const {me} = useSession();
  const embedded = useTelegramShop();
  const {data,error,mutate} = useSWR<Alerts>(me ? url+"?account="+me.id : null);
  const [draft,setDraft] = useState<Alerts>();
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState("");
  const current = draft ?? data;
  function update(change:Partial<Alerts>) {
    if (current) setDraft({...current,...change});
    setMessage("");
  }
  async function save() {
    if (!draft) return;
    const {mode,off,muted} = draft;
    setSaving(true);
    try {
      const saved = await api<Alerts>(url,{method:"PATCH",body:{mode,off,muted}});
      await mutate(saved,false);
      setDraft(undefined);
      setMessage("Настройки сохранены");
    } catch { setMessage("Не удалось сохранить. Проверьте подключение и повторите."); }
    finally { setSaving(false); }
  }
  return <section className="grid gap-3">
    {embedded && <nav className="grid grid-cols-2 gap-2 text-sm font-medium">
      {[["Модерация","moderation"],["Споры","disputes"],["Обращения","complaints"],["Журнал","log"],["Бренды","brands"],["Пользователи","users"]].map(([label,path])=>
        <Link key={path} className="rounded-2xl bg-surface p-4" href={"/admin/"+path}>{label} <IconArrowUpRight /></Link>)}
    </nav>}
    <details className="rounded-3xl bg-surface p-4">
      <summary className="cursor-pointer font-semibold"><IconBell className="inline size-5 mr-2"/>Журнал в Telegram {current?.connected && "· "+modes[current.mode]}</summary>
      {error ? <Button onClick={()=>void mutate()}>Повторить</Button> : !current ? <p>Загрузка…</p> : !current.connected ?
        <p className="mt-3 text-sm">Нет активной привязки к чату администратора. Проверьте <Link href="/settings#telegram" className="underline">подключение Telegram</Link> и настройки получателя на сервере.</p> :
        <fieldset disabled={saving} className="mt-4 grid gap-3 text-sm">
          <div className="flex gap-1">{(Object.keys(modes) as Alerts["mode"][]).map(mode=>
            <button key={mode} aria-pressed={current.mode===mode} onClick={()=>update({mode})} className="flex-1 min-h-11 rounded-full bg-paper aria-pressed:bg-ink aria-pressed:text-paper">{modes[mode]}</button>)}</div>
          {current.mode!=="off" && current.groups.map(g=><div key={g.id} className="border-t border-line pt-2">
            <label className="flex items-center gap-3 min-h-11"><input type="checkbox" checked={!current.off.includes(g.id)} onChange={()=>update({off:toggle(current.off,g.id)})}/>{g.label}</label>
            {!current.off.includes(g.id) && !!g.actions?.length && <details className="ml-6">
              <summary className="text-muted cursor-pointer py-2">Действия · {g.actions.filter(a=>!current.muted.includes(a.code)).length} из {g.actions.length}</summary>
              {g.actions.map(a=><label key={a.code} className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={!current.muted.includes(a.code)} onChange={()=>update({muted:toggle(current.muted,a.code)})}/>{a.label}</label>)}
            </details>}
          </div>)}
          <Button disabled={!draft || saving} onClick={save}>{saving?"Сохраняем…":"Сохранить"}</Button>
          <p role="status">{message}</p>
        </fieldset>}
    </details>
  </section>;
}
