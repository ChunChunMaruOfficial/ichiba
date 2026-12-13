import { Input } from "../../ui";
import { t } from "../i18n";

export function OtpInput({ value, onChange, disabled, errorId }: {
  value: string; onChange: (code: string) => void; disabled: boolean; errorId?: string;
}) {
  return <Input plain autoFocus placeholder="······" aria-label={t.otp} aria-describedby={errorId} aria-invalid={!!errorId}
    className="min-h-14 text-center font-semibold tracking-[0.55em] text-xl!" inputMode="numeric"
    autoComplete="one-time-code" pattern="[0-9]{6}" required readOnly={disabled} value={value}
    onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
    onPaste={(e) => {
      if (disabled) return;
      const digits = e.clipboardData.getData("text").replace(/\D/g, "");
      if (digits.length === 6) { e.preventDefault(); onChange(digits); }
    }} />;
}
