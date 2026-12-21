"use client";

import {useEffect, useRef, useState} from "react";
import {Button} from "../ui";
import {createAccount, type Session} from "./api/auth";

export function RegistrationCheck({signup,onSuccess}:{
  signup:{token:string;suggestion:string};
  onSuccess:(session:Session)=>void;
}) {
  const host=useRef<HTMLDivElement>(null);
  const [attempt,retry]=useState(0);
  const [failure,setFailure]=useState(false);
  const [busy,setBusy]=useState(false);
  const done=useRef(onSuccess);
  useEffect(()=>{ done.current=onSuccess; },[onSuccess]);
  useEffect(()=>{
    const container=host.current;
    if (!container) return;
    let live=true;
    async function mount(){
      await import("altcha");
      await import("altcha/i18n/ru");
      if (!live) return;
      const widget=document.createElement("altcha-widget");
      widget.setAttribute("language","ru");
      widget.setAttribute("challenge","/api/auth/captcha");
      widget.addEventListener("verified",async event=>{
        if (!live) return;
        setBusy(true);
        try {
          const proof=(event as CustomEvent<{payload:string}>).detail.payload;
          const session=await createAccount(signup,proof);
          if (live) done.current(session);
        } catch {
          if (live) {setFailure(true);setBusy(false);}
        }
      },{once:true});
      container?.replaceChildren(widget);
    }
    void mount().catch(()=>{if(live)setFailure(true);});
    return ()=>{live=false;container.replaceChildren();};
  },[attempt,signup]);
  return <div className="grid gap-4">
    <p className="text-sm text-muted">Поставьте галочку, чтобы создать аккаунт @{signup.suggestion}.</p>
    <div ref={host} hidden={failure} className="flex justify-center"/>
    {busy && <p role="status">Создаём аккаунт…</p>}
    {failure && <><p role="alert">Не удалось завершить регистрацию. Повторите проверку или войдите заново.</p>
      <Button onClick={()=>{setFailure(false);retry(n=>n+1);}}>Повторить</Button></>}
  </div>;
}
