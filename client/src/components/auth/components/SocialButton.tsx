import { useEffect, useState, useRef } from "react";
import { t } from "../i18n";
export type TelegramUser = { id: number; first_name?: string; last_name?: string; username?: string; photo_url?: string; auth_date: number; hash: string };

declare global {
  interface Window {
    google?: { accounts: { id: { initialize: (o: object) => void; renderButton: (el: HTMLElement, o: object) => void } } };
    AppleID?: { auth: { init: (o: object) => void; signIn: () => Promise<{ authorization: { id_token: string } }> } };
    /** telegram-widget.js: opens Telegram's login popup and hands back the signed user (false if cancelled). */
    Telegram?: { Login: { auth: (o: { bot_id: string; request_access?: "write"; lang?: string }, cb: (user: TelegramUser | false) => void) => void } };
  }
}

/** One promise per script: a second caller waits for the same load instead of resolving before it finishes. */
const scripts = new Map<string, Promise<void>>();
function loadScript(src: string) {
  let p = scripts.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => (scripts.delete(src), reject(new Error(src)));
      document.head.appendChild(s);
    });
    scripts.set(src, p);
  }
  return p;
}

export function GoogleButton({ clientId, onToken }: { clientId: string; onToken: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onToken);
  useEffect(() => {
    cb.current = onToken;
  });
  useEffect(() => {
    let cancelled = false;
    loadScript("https://accounts.google.com/gsi/client")
      .then(() => {
        const box = ref.current;
        if (cancelled || !box || !window.google) return;
        // Google Identity Services ID-token flow: the credential comes back from Google's popup to this callback,
        // so there is no redirect through our site and no redirect_uri in the code. Both hosts the button may run
        // on — https://ichiba.by and https://ichiba.site (see WEB_ORIGIN in deploy/docker-compose.yml) — must be in
        // the OAuth client's «Authorized JavaScript origins» in Google Cloud Console; if a redirect flow
        // (ux_mode: «redirect») is ever switched on, both hosts go into «Authorized redirect URIs» as well.
        window.google.accounts.id.initialize({ client_id: clientId, callback: (r: { credential: string }) => cb.current(r.credential), ux_mode: "popup" });
        window.google.accounts.id.renderButton(box, { type: "standard", size: "large", text: "signin", width: Math.max(200, box.offsetWidth), locale: "ru" });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [clientId]);
  return (
    <div className="group relative overflow-hidden rounded-xl focus-within:ring-2 focus-within:ring-ink">
      <SocialFace label="Google">
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
          <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8Z" />
          <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1 .7-2.4 1.1-4 1.1-3.1 0-5.7-2.1-6.7-4.9H1.3v3.1A12 12 0 0 0 12 24Z" />
          <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
          <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z" />
        </svg>
      </SocialFace>
      <div ref={ref} className="absolute inset-0 flex items-center justify-center opacity-[0.01] [&_iframe]:scale-y-130" />
    </div>
  );
}

/** Opens Telegram's own login popup (telegram-widget.js) from a button styled like the rest of the modal. */
export function TelegramButton({ botId, onAuth }: { botId: string; onAuth: (u: TelegramUser) => void }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadScript("https://telegram.org/js/telegram-widget.js?22")
      .then(() => setReady(true))
      .catch(() => {});
  }, []);
  return (
    <button
      type="button"
      disabled={!ready}
      className="group w-full rounded-xl disabled:opacity-60"
      onClick={() => window.Telegram?.Login.auth({ bot_id: botId, request_access: "write", lang: "ru" }, (user) => user && onAuth(user))}
    >
      <SocialFace label="Telegram">
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
          <circle cx="12" cy="12" r="12" fill="#2AABEE" />
          <path fill="#fff" d="M5.4 11.8 16.9 7.4c.5-.2 1 .1.8.9l-2 9.3c-.1.6-.5.8-1 .5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5c.2-.2 0-.3-.4-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.2-.9Z" />
        </svg>
      </SocialFace>
    </button>
  );
}


function SocialFace({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="relative flex h-13 w-full items-center justify-center rounded-xl border border-line bg-surface text-[15px] font-semibold text-ink transition-colors group-hover:border-ink-2">
      <span className="absolute left-4">{children}</span>
      {t.social(label)}
    </span>
  );
}
