import { Button, Input } from "../../ui";
import { t } from "../i18n";

export function EmailStep({ value, change, submit, busy }: {
  value: string; change: (s: string) => void; submit: () => void; busy: boolean;
}) {
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  return <form className="grid gap-5 pt-2" onSubmit={e => { e.preventDefault(); if (valid && !busy) submit(); }}>
    <Input autoFocus required type="email" inputMode="email" autoComplete="email" caption={t.address}
      value={value} onChange={e => change(e.target.value)} readOnly={busy} />
    <Button type="submit" block size="lg" loading={busy} disabled={!valid}>{t.next}</Button>
  </form>;
}
