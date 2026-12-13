import { useState } from "react";
import { Button, Input } from "../../ui";
import { OtpInput } from "../components/OtpInput";
import { link, t } from "../i18n";

export function PasswordStep({ address, busy, locked, submit, forgot, code, feedback, errorId, reset = false }: {
  address: string; busy: boolean; locked: boolean; submit: (password: string, otp: string) => void;
  forgot: () => void; code: () => void; feedback: React.ReactNode; errorId?: string; reset?: boolean;
}) {
  const [shown, show] = useState(false);
  const [value, change] = useState("");
  const [otp, setOtp] = useState("");
  const disabled = busy || locked || !value || (reset && (value.length < 8 || otp.length !== 6));
  return <>
    <p className="mb-5 break-words text-sm text-muted">{reset && t.sent} <bdi>{address}</bdi></p>
    <form onSubmit={e => { e.preventDefault(); if (!disabled) submit(value, otp); }}>
      {reset && <div className="mb-5"><OtpInput disabled={busy || locked} value={otp} onChange={setOtp} /></div>}
      <div className="relative">
        <Input autoFocus={!reset} required type={shown ? "text" : "password"} caption={reset ? t.newPassword : t.secret}
          autoComplete={reset ? "new-password" : "current-password"} readOnly={busy || locked}
          value={value} onChange={e => change(e.target.value)} style={{ paddingRight: "6rem" }} aria-describedby={errorId} />
        <button type="button" aria-pressed={shown} onClick={() => show(!shown)} className="absolute inset-y-0 right-0 min-h-12 px-3 text-sm">{shown ? t.hide : t.show}</button>
      </div>
      {reset && <p className="mt-1 text-xs text-muted">{t.minimum}</p>}
      {feedback}
      <Button block type="submit" size="lg" className="mt-5" disabled={disabled} loading={busy}>{reset ? t.save : t.signIn}</Button>
    </form>
    {!reset && <div className="mt-2 flex flex-wrap justify-between gap-x-3">
      <button disabled={busy || locked} className={link} onClick={forgot}>{t.forgot}</button>
      <button disabled={busy} className={link} onClick={code}>{t.getCode}</button>
    </div>}
  </>;
}
