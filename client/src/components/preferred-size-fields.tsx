"use client";

import type { Meta, PreferredSizes } from "@/lib/types";
import { Chip } from "./ui";

export function PreferredSizeFields({ meta, sizes, onChange }: { meta: Meta; sizes: PreferredSizes; onChange: (sizes: PreferredSizes) => void }) {
  const groups: Array<[keyof PreferredSizes, string, string[]]> = [
    ["clothing", "Одежда", meta.sizes.ALPHA],
    ["jeans", "Джинсы и брюки (талия, дюймы)", meta.sizes.JEANS_W],
    ["shoes", "Обувь (EU)", meta.sizes.SHOE_EU],
  ];
  return groups.map(([key, label, options]) => (
    <fieldset key={key}>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((value) => {
          const selected = sizes[key] ?? [];
          const active = selected.includes(value);
          return (
            <Chip
              key={value}
              active={active}
              onClick={() => onChange({ ...sizes, [key]: active ? selected.filter((v) => v !== value) : [...selected, value] })}
            >
              {value}
            </Chip>
          );
        })}
      </div>
    </fieldset>
  ));
}
