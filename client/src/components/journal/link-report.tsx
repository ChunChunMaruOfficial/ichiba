import type { MyArticle } from "@/lib/journal-drafts";

export function LinkReport({ links }: Pick<MyArticle, "links">) {
  if (!links) return null;
  const { total, valid, pending, broken, unknown } = links;
  return (
    <div className="my-1 min-w-0 text-sm text-ink-2 [overflow-wrap:anywhere]">
      Ссылок {total} · работают {valid}
      {pending > 0 && <span aria-live="polite"> · проверяем {pending}</span>}
      {([["Недоступны", broken], ["Не удалось проверить", unknown]] as const).map(([label, urls]) =>
        urls.length > 0 && (
          <details key={label} className={urls === broken ? "text-danger" : "text-muted"}>
            <summary className="cursor-pointer">{label} · {urls.length}</summary>
            <ul className="select-text text-xs">
              {urls.map((url, i) => <li key={i}>{url}</li>)}
            </ul>
          </details>
        )
      )}
    </div>
  );
}
