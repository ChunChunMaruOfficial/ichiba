"use client";

import Link from "next/link";
import { useId, useState, useLayoutEffect, useReducer, useRef } from "react";
import { api, ApiError } from "@/lib/api";
import { usePresence } from "@/lib/presence";
import type { Me } from "@/lib/types";
import { Modal, Spinner } from "../ui";
import { RegistrationCheck } from "./RegistrationCheck";
import { auth, type Result, type AuthApi, type Session } from "./api/auth";
import { StartStep, LAST_METHOD, type Method } from "./steps/StartStep";
import { EmailStep } from "./steps/EmailStep";
import { CodeStep } from "./steps/CodeStep";
import { PasswordStep } from "./steps/PasswordStep";
import { clock, useCountdown } from "./hooks/useCountdown";
import { maskEmail, t } from "./i18n";

type Step = "start" | "email" | "code" | "password";
type Success = (me: Me, isNew?: boolean) => void;
type Props = { open: boolean; onClose: () => void; startAt?: "reset"; client?: AuthApi } &
  ({ onSuccess: Success; onSignedIn?: never } | { onSignedIn: Success; onSuccess?: never });

type State = {
  step: Step; email: string; recovery: boolean; busy: boolean; error: string;
  resendAt: number; sentTo: string; attempts: number; lockedUntil: number;
};
type Action =
  | { type: "go"; step: Step; recovery?: boolean }
  | { type: "edit"; email: string }
  | { type: "sent"; email: string; until: number }
  | { type: "begin" | "end" }
  | { type: "invalid"; now: number; limited: boolean }
  | { type: "error" };

const LOCK_KEY = "ichiba:auth-locked-until";
function initial(recovery: boolean): State {
  let lockedUntil = 0;
  try { lockedUntil = Number(sessionStorage.getItem(LOCK_KEY)) || 0; } catch { /* Storage disabled */ }
  return { step: recovery ? "email" : "start", email: "", recovery, busy: false, error: "",
    resendAt: 0, sentTo: "", attempts: 0, lockedUntil };
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "go": return { ...state, step: action.step, recovery: !!action.recovery, error: "" };
    case "edit": return { ...state, email: action.email, error: "" };
    case "sent": return { ...state, step: "code", sentTo: action.email, resendAt: action.until, error: "" };
    case "begin": return { ...state, busy: true, error: "" };
    case "end": return { ...state, busy: false };
    case "error": return { ...state, error: t.failed };
    case "invalid": {
      const lock = action.limited || state.attempts >= 4;
      return { ...state, error: lock ? "" : t.invalid, attempts: lock ? 0 : state.attempts + 1,
        lockedUntil: lock ? action.now + 60000 : 0 };
    }
  }
}

export function AuthModal(props: Props) {
  const { mounted } = usePresence(props.open);
  const [cycle, setCycle] = useState({ open: props.open, id: 0 });
  if (cycle.open !== props.open) setCycle({ open: props.open, id: cycle.id + Number(props.open) });
  return mounted ? <Flow key={cycle.id} {...props} /> : null;
}

function Flow({ open, onClose, onSuccess, onSignedIn, startAt, client = auth }: Props) {
  const [s, dispatch] = useReducer(reducer, startAt === "reset", initial);
  const id = useId();
  const active = useRef(false);
  const pending = useRef(false);
  const remaining = useCountdown(s.resendAt);
  const lock = useCountdown(s.lockedUntil);
  const email = s.email.trim().toLowerCase();
  const address = maskEmail(email);
  const go = (step: Step, recovery = false) => dispatch({ type: "go", step, recovery });
  useLayoutEffect(() => {
    active.current = open;
    return () => { active.current = false; };
  }, [open]);

  useLayoutEffect(() => {
    if (!s.lockedUntil) return;
    try { sessionStorage.setItem(LOCK_KEY, String(s.lockedUntil)); } catch { /* Storage disabled */ }
  }, [s.lockedUntil]);

  async function run(task: () => Promise<void>, checking = false) {
    if (!active.current || pending.current || (checking && lock)) return;
    pending.current = true;
    dispatch({ type: "begin" });
    try { await task(); }
    catch (e) {
      if (!active.current) return;
      if (checking && e instanceof ApiError && [400, 401, 429].includes(e.status)) {
        dispatch({ type: "invalid", now: Date.now(), limited: e.status === 429 });
      } else dispatch({ type: "error" });
    } finally {
      pending.current = false;
      if (active.current) dispatch({ type: "end" });
    }
  }

  const [pendingSignup,setPendingSignup] = useState<{method:Method|"device"; signup:{token:string;suggestion:string}}>();
  function finish(method: Method | "device", session: Result) {
    if ("signup" in session) {
      if (active.current) setPendingSignup({method,signup:session.signup});
      return;
    }
    if (!active.current) return;
    if (method !== "device") {
      try { localStorage.setItem(LAST_METHOD, method); } catch { /* Storage may be disabled. */ }
    }
    (onSuccess ?? onSignedIn)(session.user, session.isNew);
  }

  async function send() {
    if (email === s.sentTo && remaining) return go("code");
    const seconds = await client.requestCode(email);
    if (active.current) dispatch({ type: "sent", email, until: Date.now() + seconds * 1000 });
  }

  async function reset() {
    await api("/auth/reset/request", { body: { login: email } });
    if (active.current) go("password", true);
  }

  const title = s.recovery ? (s.step === "email" ? t.recovery : t.newPassword) : t[s.step];
  const back = () => {
    if (s.busy) return;
    if (s.recovery) return startAt ? go("email", true) : go("password");
    go(s.step === "password" ? "code" : s.step === "code" ? "email" : "start");
  };
  const feedback = <p id={id} aria-live="polite" className="text-sm text-danger not-empty:mt-2">
    {lock && (s.step === "code" || s.step === "password") ? <>{t.blocked} <span aria-live="off">{clock(lock)}</span></> : s.error}
  </p>;
  const shared = { feedback, address, busy: s.busy, locked: !!lock, errorId: lock || s.error ? id : undefined };

  if (pendingSignup) return <Modal open={open} onClose={onClose} title="Завершить регистрацию" mobileClose>
    <RegistrationCheck signup={pendingSignup.signup} onSuccess={session=>finish(pendingSignup.method,session)} />
  </Modal>;

  return <Modal open={open} onClose={onClose} title={title} mobileClose backLabel={t.back}
    onBack={s.step === "start" || (startAt && s.step === "email") ? undefined : back}>
    <div aria-hidden className="pattern-asanoha pattern-fade-b pointer-events-none absolute inset-x-0 top-0 -z-10 h-32 rounded-t-[inherit]" />
    <div key={title} className="auth-step relative" aria-busy={s.busy}>
      {s.step === "start" && <>
        <StartStep client={client} busy={s.busy} email={() => go("email")}
          login={(method, task) => run(async () => finish(method, await task()))} />
        {s.busy && <div className="mt-2 flex justify-center"><Spinner /></div>}
        {feedback}
      </>}
      {s.step === "email" && <>
        <EmailStep busy={s.busy} value={s.email} change={value => dispatch({ type: "edit", email: value })}
          submit={() => run(s.recovery ? reset : send)} />
        {feedback}
      </>}
      {s.step === "code" && <CodeStep {...shared} remaining={remaining} edit={() => go("email")}
        password={() => go("password")} resend={() => run(send)}
        verify={code => run(async () => finish("email", await client.verifyCode(email, code)), true)} />}
      {s.step === "password" && <PasswordStep {...shared} reset={s.recovery}
        forgot={() => run(reset)} code={() => run(send)}
        submit={(password, code) => run(async () => {
          const result = s.recovery
            ? await api<Session>("/auth/reset/confirm", { body: { login: email, password, code } })
            : await client.loginWithPassword(email, password);
          if ("needsVerification" in result) await send();
          else finish("email", result);
        }, true)} />}
      {(s.step === "start" || s.step === "email") && <p className="mt-4 text-center text-xs leading-relaxed text-muted">
        {t.consent} <Link href="/terms" target="_blank" className="underline">{t.terms}</Link> {t.and}{" "}
        <Link href="/privacy" target="_blank" className="underline">{t.privacy}</Link>
      </p>}
    </div>
  </Modal>;
}
