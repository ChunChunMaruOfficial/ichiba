import { useState } from "react";
import { OtpInput } from "../components/OtpInput";
import { Spinner } from "../../ui";
import { clock } from "../hooks/useCountdown";
import { link, t } from "../i18n";

export function CodeStep({ address, busy, locked, remaining, verify, resend, edit, password, feedback, errorId }: {
  address: string; busy: boolean; locked: boolean; remaining: number; verify: (code: string) => void;
  resend: () => void; edit: () => void; password: () => void; feedback: React.ReactNode; errorId?: string;
}) {
  const [code, setCode] = useState("");
  const disabled = busy || locked;
  return <>
    <p className="mb-4 break-words text-sm text-muted">{t.sent} <bdi>{address}</bdi></p>
    <div className="relative">
      <OtpInput value={code} disabled={disabled} errorId={errorId} onChange={digits => {
        if (disabled) return;
        setCode(digits);
        if (digits.length === 6) { verify(digits); setCode(""); }
      }} />
      {busy && <span role="status" className="absolute right-4 top-1/2 -translate-y-1/2"><Spinner /></span>}
    </div>
    {feedback}
    <div className="mt-2 grid">
      <button className={link} disabled={disabled || remaining > 0} onClick={() => { setCode(""); resend(); }}>
        {t.resend}{remaining > 0 && ` ${t.after} ${clock(remaining)}`}
      </button>
      <div className="flex flex-wrap justify-between gap-x-3">
        <button disabled={busy} className={link} onClick={password}>{t.byPassword}</button>
        <button disabled={busy} className={link} onClick={edit}>{t.change}</button>
      </div>
    </div>
  </>;
}
