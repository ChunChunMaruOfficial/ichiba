"use client";
import { pocketHome } from "@/lib/telegram-shop";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { AuthModal } from "@/components/auth-modal";
import { useSession } from "@/components/session";
import { Button, Field, IconFilter, Input, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

const NAV: Array<[string, string]> = [
  ["/admin", "Обзор"],
  ["/admin/demand", "Спрос"],
  ["/admin/moderation", "Модерация"],
  ["/admin/product-reviews", "Отзывы о товарах"],
  ["/admin/disputes", "Споры"],
  ["/admin/complaints", "Обращения"],
  ["/admin/listings", "Объявления"],
  ["/admin/users", "Пользователи"],
  ["/admin/brands", "Бренды"],
  ["/admin/journal", "Статьи"],
  ["/admin/log", "Журнал"],
  ["/admin/imports", "Импорты"],
  ["/admin/security", "Безопасность"],
  ["/admin/db", "База данных"],
];

/** The section of the open page: an exact match first, else the longest prefix (a sub-page keeps its section). */
function activeHref(pathname: string) {
  const exact = NAV.find(([href]) => href === pathname);
  if (exact) return exact[0];
  return NAV.filter(([href]) => href !== "/admin" && pathname.startsWith(`${href}/`)).sort((a, b) => b[0].length - a[0].length)[0]?.[0];
}

/**
 * Admin sign-in: login and password of an ADMIN account. Opens a separate 8-hour admin session, so the
 * panel asks for the password even when the admin is already signed in on the site (e.g. with Google).
 */
function AdminLogin({ onDone }: { onDone: () => void }) {
  const { refresh } = useSession();
  const [resetting, setResetting] = useState(false);
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto flex max-w-sm flex-col px-4 py-16 md:py-24">
      <h1 className="text-2xl font-semibold tracking-tight">Вход в админку</h1>
      <form
        className="mt-6 flex flex-col gap-4"
        // The login may be a nick, not an email: the browser must not reject it before the API sees it.
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api("/auth/admin-login", { body: { login, password } });
            onDone();
          } catch (err) {
            setError(err instanceof ApiError ? err.message : "Не удалось войти");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Логин" htmlFor="admin-login">
          <Input id="admin-login" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} type="text" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="Email или ник" autoFocus />
        </Field>
        <Field label="Пароль" htmlFor="admin-password" error={error ?? undefined}>
          <Input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error ?? undefined} />
        </Field>
        <Button type="submit" size="lg" loading={busy} disabled={!login || !password}>
          Войти
        </Button>
        <button type="button" className="self-center text-sm text-ink-2 hover:text-ink hover:underline" onClick={() => setResetting(true)}>
          Забыли пароль?
        </button>
      </form>
      {/* The site's own reset: a code to the email, a new password. After it the admin signs in here with it. */}
      <AuthModal
        open={resetting}
        startAt="reset"
        onClose={() => setResetting(false)}
        onSignedIn={(me) => {
          setResetting(false);
          setLogin(me.email ?? me.username);
          setPassword("");
          setError(null);
          void refresh();
        }}
      />
    </div>
  );
}

/** Internal admin section of the same app (frame 30): not linked anywhere, opened by URL, password-protected. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { me, loading, refresh } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const admin = me?.role === "ADMIN";
  const session = useSWR<{ ok: boolean }>(admin ? "/admin/session" : null, { shouldRetryOnError: false, revalidateOnFocus: false });

  if (loading || (admin && session.isLoading)) {
    return (
      <div className="flex justify-center py-24 text-muted">
        <Spinner />
      </div>
    );
  }
  const logout = async () => {
    await api("/auth/admin-logout", { method: "POST" }).catch(() => {});
    // Out of the admin panel and back to the site itself.
    router.push(pocketHome());
    await session.mutate(undefined, { revalidate: false });
  };
  if (!admin || !session.data?.ok) {
    return (
      <AdminLogin
        onDone={async () => {
          await refresh();
          await session.mutate();
        }}
      />
    );
  }
  return <AdminShell pathname={pathname} onLogout={logout}>{children}</AdminShell>;
}

/**
 * Sidebar on a wide screen, a menu bar with the sections below it on a phone. The menu closes by itself when a
 * section opens, so the page is never left under an open list.
 */
function AdminShell({ pathname, onLogout, children }: { pathname: string; onLogout: () => void; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const current = activeHref(pathname);
  const currentLabel = NAV.find(([href]) => href === current)?.[1] ?? "Админка";
  // A section opened from the menu closes it. Resetting during render keeps this out of an effect.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setOpen(false);
  }

  return (
    <div className="mx-auto max-w-[1360px] px-4 pb-10 md:px-6 md:py-8">
      {/* Phone: one bar with the open section and a button for the rest of them. */}
      <div className="sticky top-0 z-30 -mx-4 mb-4 flex items-center gap-2 border-b border-line bg-paper/95 px-4 py-2 backdrop-blur md:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="admin-nav"
          onClick={() => setOpen((v) => !v)}
          className={clsx("-ml-2 inline-flex h-10 shrink-0 items-center gap-2 rounded-xl px-2 text-sm font-medium", open ? "text-ink" : "text-ink-2")}
        >
          {open ? <span aria-hidden className="text-lg leading-none">×</span> : <IconFilter className="size-5" />}
          Разделы
        </button>
        <span className="min-w-0 flex-1 truncate text-right text-sm font-medium text-ink-2">{currentLabel}</span>
      </div>

      <div className="md:flex md:items-start md:gap-8">
        <aside
          id="admin-nav"
          className={clsx(
            "mb-4 md:sticky md:top-8 md:mb-0 md:block md:w-56 md:shrink-0",
            open ? "block" : "hidden",
          )}
        >
          <p className="mb-2 hidden px-3 text-xs font-semibold uppercase tracking-[0.12em] text-muted md:block">Админка</p>
          <nav aria-label="Админка">
            <ul className="flex flex-col gap-0.5">
              {NAV.map(([href, label]) => {
                const active = href === current;
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={clsx(
                        "block rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                        active ? "bg-ink text-accent-ink" : "text-ink-2 hover:bg-ink/5 hover:text-ink",
                      )}
                    >
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <button
            type="button"
            className="mt-3 w-full rounded-xl px-3 py-2.5 text-left text-sm text-muted hover:bg-ink/5 hover:text-ink"
            onClick={onLogout}
          >
            Выйти из админки
          </button>
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
