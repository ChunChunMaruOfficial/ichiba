"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ANALYTICS, consentReopened, readConsent, saveConsent, subscribeConsent, type Consent } from "@/lib/analytics";
import { EXIT_MS } from "@/lib/presence";
import { Button } from "./ui";

/**
 * The cookie notice, bottom centre. With analytics configured (lib/analytics.ts) it asks: analytics cookies load only
 * after «Разрешить»; «Только необходимые» keeps the site as it is. Without analytics it only informs, and «Понятно» is
 * the same as «necessary only». «Настройки cookie» in the footer brings it back to change the choice.
 */
export function CookieNotice() {
  // Server render and hydration: hidden; the real value is read on the client, so markup never mismatches.
  const shown = useSyncExternalStore(subscribeConsent, () => consentReopened() || readConsent() === null, () => false);
  const [leaving, setLeaving] = useState(false);
  if (!shown) return null;

  // Fade out first, then remember the choice (which unmounts the notice).
  const choose = (value: Consent) => {
    setLeaving(true);
    setTimeout(() => {
      setLeaving(false);
      saveConsent(value);
    }, EXIT_MS);
  };

  return (
    <section
      role="region"
      aria-label="Уведомление о cookie"
      data-closing={leaving || undefined}
      data-chrome="cookie"
      className="panel fade-in fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 mx-auto max-w-2xl rounded-3xl p-4 md:bottom-5 md:w-fit"
    >
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-5">
        <p className="text-sm leading-relaxed text-ink-2">
          {ANALYTICS
            ? "Мы используем необходимые cookie, а с вашего разрешения — Яндекс Метрику, Google Analytics и Microsoft Clarity (запись взаимодействий с каталогом со скрытым содержимым), чтобы понимать, что на сайте удобно, а что нет. "
            : "Мы используем файлы cookie, чтобы сайт был удобным. "}
          <Link href="/privacy#cookies" className="font-medium text-ink underline underline-offset-4">
            Подробнее
          </Link>
        </p>
        {ANALYTICS ? (
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            <Button size="sm" className="md:px-6" onClick={() => choose("all")} autoFocus={false}>
              Разрешить
            </Button>
            <Button size="sm" variant="secondary" className="md:px-5" onClick={() => choose("necessary")}>
              Только необходимые
            </Button>
          </div>
        ) : (
          <Button size="sm" className="w-full shrink-0 md:w-auto md:px-6" onClick={() => choose("necessary")} autoFocus={false}>
            Понятно
          </Button>
        )}
      </div>
    </section>
  );
}
