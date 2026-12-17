"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button, ErrorState, Field, Input, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/components/toast";

/**
 * «Безопасность» админки сайта: PIN админ-бота в Telegram. ПИН задаётся только здесь, с подтверждением паролем
 * аккаунта — в чате пароль не вводится никогда. Смена или удаление PIN закрывает все открытые сессии бота.
 */
export default function AdminSecurityPage() {
  const { data, error, mutate } = useSWR<{ set: boolean }>("/admin/pin");
  if (error) return <ErrorState message="Не удалось загрузить настройки PIN" onRetry={() => mutate()} />;
  if (!data) return <Skeleton className="h-64 rounded-3xl" />;
  return (
    <div className="mx-auto max-w-xl">
      <PinForm set={data.set} onDone={() => mutate()} />
    </div>
  );
}

function PinForm({ set, onDone }: { set: boolean; onDone: () => void }) {
  const toast = useToast();
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});

  const call = async (method: "POST" | "DELETE") => {
    setBusy(true);
    setFields({});
    try {
      await api("/admin/pin", { method, body: method === "POST" ? { pin, password } : { password } });
      toast(set ? "PIN изменён — сессии бота закрыты" : "PIN задан — откройте админ-бота в Telegram");
      setPin("");
      setPassword("");
      onDone();
    } catch (e) {
      if (e instanceof ApiError) setFields(e.fields);
      toast(e instanceof ApiError ? e.message : "Не удалось сохранить PIN", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const pinOk = /^\d{6}$/.test(pin);
  return (
    <form
      className="flex flex-col gap-5 rounded-3xl bg-surface p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (pinOk) void call("POST");
      }}
    >
      <div>
        <h1 className="text-xl font-semibold tracking-tight">PIN для бота</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          Шестизначный PIN открывает админку в Telegram-боте вместо пароля сайта. Вводится в чате один раз при входе;
          сам пароль сайта в чате не вводится никогда. Смена PIN закрывает все открытые сессии бота.
        </p>
        <p className="mt-2 text-sm text-muted">Сейчас: {set ? "PIN задан" : "PIN не задан — бот не откроется"}</p>
      </div>
      <Field label="Новый PIN (6 цифр)" htmlFor="pin" error={fields.pin}>
        <Input
          id="pin"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="tabular"
        />
      </Field>
      <Field label="Пароль аккаунта — подтверждение" htmlFor="pin-password" error={fields.password}>
        <Input id="pin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={busy} disabled={!pinOk}>
          {set ? "Сменить PIN" : "Задать PIN"}
        </Button>
        {set && (
          <Button type="button" variant="danger" loading={busy} onClick={() => void call("DELETE")}>
            Удалить PIN
          </Button>
        )}
      </div>
    </form>
  );
}
