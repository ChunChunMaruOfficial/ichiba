"use client";

import { useState } from "react";
import { Modal } from "./ui";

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

export function SizeChart({ system, popup = false }: Pick<SizeProps, "system"> & { popup?: boolean }) {
  const [open, setOpen] = useState(false);
  if (system !== "ALPHA" && system !== "RU") return null;
  const chart = (
    <div className="my-2 rounded-xl border border-line p-3 text-sm font-normal">
      <table className="w-full text-center tabular">
        <thead><tr><th scope="col" className="pb-2">Международный</th><th scope="col" className="pb-2">RU</th></tr></thead>
        <tbody>{alpha.map((s, i) => (
          <tr key={s} className="border-t border-line"><td className={popup ? "py-2" : "py-1"}>{s}</td><td>{ru[i]}</td></tr>
        ))}</tbody>
      </table>
      <p className="mt-2 text-xs text-muted">Соответствие примерное. Сверьте размер с замерами вещи и сеткой бренда.</p>
    </div>
  );
  if (popup) return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
        className="mb-2 block text-sm font-normal text-ink-2 underline underline-offset-4 hover:text-ink">
        Таблица размеров
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Таблица размеров" mobileClose>
        {chart}
      </Modal>
    </>
  );
  return (
    <details className="group/chart mb-2 text-sm font-normal">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1 text-ink-2 hover:text-ink">
        Таблица размеров <span aria-hidden className="transition-transform group-open/chart:rotate-90">›</span>
      </summary>
      {chart}
    </details>
  );
}
