import { useState } from "react";
import useSWR from "swr";
import { useRememberedAccounts, forgetAccount } from "@/lib/accounts";
import { api, ApiError } from "@/lib/api";
import { GoogleButton, TelegramButton } from "../components/SocialButton";
import { SavedAccountCard } from "../components/SavedAccountCard";
import type { AuthApi, Session, Result } from "../api/auth";
import { link, t } from "../i18n";

type Social = "google" | "telegram";
export type Method = Social | "email";
export const LAST_METHOD = "ichiba:last-method";
const PRIMARY_METHOD: Social = process.env.NEXT_PUBLIC_PRIMARY_METHOD === "telegram" ? "telegram" : "google";

function preference() {
  try { return localStorage.getItem(LAST_METHOD); } catch { return null; }
}

export function StartStep({ client, email, login, busy }: {
  client: AuthApi; email: () => void; login: (method: Method | "device", task: () => Promise<Result>) => void; busy: boolean;
}) {
  const { data } = useSWR<{ google?: string; telegramBotId?: string }>("/auth/providers");
  const [last] = useState(preference);
  const [other, setOther] = useState(false);
  const account = useRememberedAccounts()[0];
  const saved = !other && account;
  const primary = last === "google" || last === "telegram" ? last : PRIMARY_METHOD;
  const methods: Method[] = [primary, primary === "google" ? "telegram" : "google"];
  const available = methods.filter(m => m === "google" ? data?.google : data?.telegramBotId);
  if (saved) available.splice(1);
  if (last === "email") available.unshift("email");
  else available.push("email");
  return <div className="grid gap-3">
    {saved && <SavedAccountCard account={saved} busy={busy} other={() => setOther(true)}
      forget={() => {
        forgetAccount(saved.id);
        setOther(true);
        void api("/auth/device-key", { method: "DELETE", body: { key: saved.key } }).catch(() => undefined);
      }}
      login={() => login("device", async () => {
        try { return await api<Session>("/auth/device-login", { body: { key: saved.key } }); }
        catch (e) { if (e instanceof ApiError && e.status === 401) forgetAccount(saved.id); throw e; }
      })} />}
    {available.map(m => {
      if (m === "email") return <button key={m} disabled={busy} className={link} onClick={email}>{t.byEmail}</button>;
      return <div key={m} inert={busy}>
        {m === "google" && data?.google && <GoogleButton clientId={data.google} onToken={token => login(m, () => client.loginWithGoogle(token))} />}
        {m === "telegram" && data?.telegramBotId && <TelegramButton botId={data.telegramBotId} onAuth={user => login(m, () => client.loginWithTelegram(user))} />}
      </div>;
    })}
  </div>;
}
