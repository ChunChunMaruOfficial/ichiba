"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { CLARITY_ID, GA_ID, pageView, readConsent, subscribeConsent, track, webVital, YM_ID } from "@/lib/analytics";
import { LEGAL } from "@/lib/legal";
import { useSession } from "./session";

const publicCatalog = /^\/(?:|resale|brands(?:\/[\w-]+)*|c(?:\/[\w-]+)+|item\/[\w-]+)$/;

/**
 * Yandex Metrica and Google Analytics, only once the visitor allowed analytics (lib/analytics.ts). Metrica runs with
 * click maps; page views are sent by hand on every navigation, since the app changes pages without
 * reloading. Core Web Vitals of real visits go to both (webVital), also only with consent.
 */
export function Analytics() {
  // Real visitors' Core Web Vitals; webVital is a stable module function, so no reading is reported twice.
  useReportWebVitals(webVital);
  const allowed = useSyncExternalStore(subscribeConsent, () => readConsent() === "all", () => false);
  const pathname = usePathname();
  const first = useRef(true);
  const { me, loading } = useSession();

  useEffect(() => {
    if (!allowed) return;
    const clicked = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest('a[href^="tel:"]');
      if (!link) return;
      const href = link.getAttribute("href");
      const contact = href === LEGAL.phone.href ? "support" : href === LEGAL.complaintsPhone.href ? "complaints" : "other";
      track("phone_click", { contact });
    };
    document.addEventListener("click", clicked, true);
    return () => document.removeEventListener("click", clicked, true);
  }, [allowed]);

  useEffect(() => {
    // Each recording belongs to one public document URL. Stop before history commits a
    // navigation, including Back/Forward. Browsers without this hook skip replay.
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    const projectId = CLARITY_ID;
    if (!allowed || me || loading || !projectId || !navigation || location.search || location.hash || !publicCatalog.test(pathname)) return;
    const referrer = document.referrer && new URL(document.referrer);
    if (referrer && (referrer.search || referrer.hash || !publicCatalog.test(referrer.pathname))) return;
    const url = location.href;
    let cancelled = false;
    let recorder: typeof import("clarity-js").clarity | undefined;
    const stop = () => {
      cancelled = true;
      recorder?.stop();
      recorder = undefined;
    };
    const unsubscribe = subscribeConsent(() => { if (readConsent() !== "all") stop(); });
    const privateInteraction = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable=true], [role=dialog], a[href^="tel:"], a[href^="mailto:"]')) stop();
    };
    const interactions = ["focusin", "click", "contextmenu"] as const;
    for (const event of interactions) window.addEventListener(event, privateInteraction, true);
    navigation.addEventListener("navigate", stop);
    window.addEventListener("pagehide", stop);
    void import("clarity-js").then(({ clarity }) => {
      if (cancelled || location.href !== url || readConsent() !== "all") return;
      recorder = clarity;
      clarity.start({ projectId, upload: "https://m.clarity.ms/collect", track: false, content: false, fraud: false });
      clarity.consentv2({ ad_Storage: "denied", analytics_Storage: "granted" });
    }).catch(() => { /* Catalog navigation also works if the analytics chunk is blocked. */ });
    return () => {
      stop();
      unsubscribe();
      for (const event of interactions) window.removeEventListener(event, privateInteraction, true);
      navigation.removeEventListener("navigate", stop);
      window.removeEventListener("pagehide", stop);
    };
  }, [allowed, pathname, me, loading]);

  useEffect(() => {
    if (!allowed) return;
    // The first view is counted by the init calls below; later ones here, after the new page has its title.
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => pageView(location.href), 300);
    return () => clearTimeout(t);
  }, [allowed, pathname]);

  if (!allowed || !(YM_ID || GA_ID)) return null;
  // The script ids must not be «ym» or «gtag»: an element's id is also a global, and window.ym would be the <script>.
  return (
    <>
      {YM_ID && (
        <Script id="ym-init" strategy="afterInteractive">
          {`(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window,document,"script","https://mc.yandex.ru/metrika/tag.js?id=${Number(YM_ID)}","ym");
ym(${Number(YM_ID)},"init",{ssr:true,webvisor:false,clickmap:true,trackLinks:true,accurateTrackBounce:true,referrer:document.referrer,url:location.href});`}
        </Script>
      )}
      {GA_ID && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`} strategy="afterInteractive" />
          <Script id="ga-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag("js",new Date());gtag("config",${JSON.stringify(GA_ID)});`}
          </Script>
        </>
      )}
    </>
  );
}
