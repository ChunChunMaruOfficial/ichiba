const alpha = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "3XL"];
const ru = alpha.map((_, index) => String(38 + 2 * index));

type SizeProps = { system: string | null; value: string | null };

export function SizeLabel({ system, value }: SizeProps) {
  const other = system === "ALPHA" ? ru[alpha.indexOf(value ?? "")] : system === "RU" ? alpha[ru.indexOf(value ?? "")] : undefined;
  if (!other) return <>{value}</>;
  return (
    <span className="inline-flex min-w-7 flex-col items-center gap-0.5 py-1 text-sm font-semibold leading-tight">
      {value}
      <span className="text-xs font-medium opacity-80">{other}</span>
    </span>
  );
}

export function SizeChart({ system }: Pick<SizeProps, "system">) {
  if (system !== "ALPHA" && system !== "RU") return null;
  return (
    <details className="group/chart mb-2 text-sm font-normal">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-ink-2 hover:text-ink">
        Таблица размеров <span aria-hidden className="transition-transform group-open/chart:rotate-90">›</span>
      </summary>
      <div className="my-2 rounded-xl border border-line p-3">
        <table className="w-full text-center tabular">
          <thead><tr><th>Международный</th><th>RU</th></tr></thead>
          <tbody>{alpha.map((s, i) => (
            <tr key={s} className="border-t border-line"><td className="py-1">{s}</td><td>{ru[i]}</td></tr>
          ))}</tbody>
        </table>
        <p className="mt-2 text-xs text-muted">Соответствие примерное. Сверьте размер с замерами вещи и сеткой бренда.</p>
      </div>
    </details>
  );
}
