import { useRef, useState } from "react";
import type { RememberedAccount } from "@/lib/accounts";
import { Avatar } from "../../avatar";
import { Spinner } from "../../ui";
import { t } from "../i18n";

export function SavedAccountCard({ account, login, forget, other, busy }: {
  account: RememberedAccount; login: () => void; forget: () => void; other: () => void; busy: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <div className="relative flex items-center rounded-2xl border border-line bg-paper p-2"
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false); }}
    onKeyDown={e => { if (menu && e.key === "Escape") { e.preventDefault(); setMenu(false); trigger.current?.focus(); } }}>
    <button disabled={busy} onClick={login} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left">
      <Avatar username={account.username} avatar={account.avatar} className="size-12" />
      <span className="min-w-0"><strong className="block truncate">@{account.username}</strong>
        <span className="text-sm text-muted">{t.oneClick}</span></span>
      {busy && <Spinner />}
    </button>
    <button ref={trigger} disabled={busy} aria-label={t.menu} aria-expanded={menu} onClick={() => setMenu(!menu)}
      className="size-12 rounded-full text-2xl hover:bg-ink/5">⋯</button>
    {menu && <div className="absolute right-2 top-full z-10 grid rounded-xl border border-line bg-surface p-1 shadow-lg">
      <button className="min-h-12 rounded-lg px-4 text-left hover:bg-ink/5" onClick={other}>{t.other}</button>
      <button className="min-h-12 rounded-lg px-4 text-left text-danger hover:bg-ink/5" onClick={forget}>{t.forget}</button>
    </div>}
  </div>;
}
