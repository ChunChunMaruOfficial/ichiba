/** Shared layout of the privacy pages (ru and en): a numbered section and the definition-list «table». */

export function Section({ id, n, title, children }: { id: string; n: number; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="text-xl font-semibold tracking-tight">
        <span className="tabular mr-2 text-muted">{n}.</span>
        {title}
      </h2>
      <div className="mt-3 flex flex-col gap-3 text-[15px] leading-relaxed text-ink-2 [&_b]:font-semibold [&_b]:text-ink [&_li]:pl-1 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1.5 [&_ul]:pl-5">{children}</div>
    </section>
  );
}

export function Table({ rows }: { rows: Array<[string, string]> }) {
  return (
    <dl className="divide-y divide-line overflow-hidden rounded-2xl bg-surface">
      {rows.map(([k, v]) => (
        <div key={k} className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:gap-4">
          <dt className="font-medium text-ink">{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The Google API Services User Data Policy link, worded the way Google's OAuth verification looks for it. */
export function LimitedUse({ lang }: { lang: "ru" | "en" }) {
  const label = lang === "ru" ? "Политике в отношении пользовательских данных сервисов API Google (включая требование ограниченного использования — Limited Use)" : "Google API Services User Data Policy, including the Limited Use requirement";
  return (
    <a href="https://developers.google.com/terms/api-services-user-data-policy" className="font-semibold text-ink underline" rel="noopener noreferrer" target="_blank">
      {label}
    </a>
  );
}
