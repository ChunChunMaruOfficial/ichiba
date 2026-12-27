"use client";

import { useState } from "react";
import { useSWRConfig } from "swr";
import type { Card } from "@/lib/types";
import { api } from "@/lib/api";
import { useDialog } from "./dialog";
import { useToast } from "./toast";
import { Button, Modal, IconX } from "./ui";

type Action = "hide" | "sold" | "delete";
const labels = { hide: "Снять с продажи", sold: "Отметить проданными", delete: "Удалить" };
const eligible = (item: Card, action: Action) =>
  item.status === "PUBLISHED" || (action === "sold" && item.status === "HIDDEN") || action === "delete";
const selectable = (item: Card) => item.status !== "RESERVED" && item.status !== "DELETED";

export function useWardrobeSelection(cards: Card[], scope: string) {
  const { confirm } = useDialog();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const [selection, setSelection] = useState<Map<string, Card> | null>(null);
  const [lastScope, setLastScope] = useState(scope);
  const [sheet, setSheet] = useState<"brands" | "actions" | null>(null);
  const [search, setSearch] = useState("");
  const [progress, setProgress] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  if (lastScope !== scope) {
    setLastScope(scope);
    setSelection(null);
    setSheet(null);
  }
  const available = cards.filter(selectable);
  const selected = available.filter((c) => selection?.get(c.id)?.status === c.status);
  const all = available.length > 0 && selected.length === available.length;
  function toggle(items: Card[], checked: boolean) {
    const next = new Map(selected.map((c) => [c.id, c]));
    for (const c of items) {
      if (checked) next.set(c.id, c);
      else next.delete(c.id);
    }
    setSelection(next);
  }
  const groups = new Map<string, Card[]>();
  if (sheet === "brands")
    for (const item of available) {
      const name = item.brand?.trim() || "Без бренда";
      const group = groups.get(name) ?? [];
      group.push(item);
      groups.set(name, group);
    }
  async function run(action: Action) {
    const targets = selected.filter((c) => eligible(c, action));
    if (!targets.length || progress) return;
    setSheet(null);
    const skip = selected.length - targets.length;
    const note =
      action === "delete"
        ? "Фото и описания будут удалены. Завершённые сделки останутся в истории."
        : action === "sold"
          ? "Объявления останутся в гардеробе со статусом «Продано». Запросы на покупку будут отклонены."
          : "Вещи исчезнут из продажи. Их можно будет вернуть.";
    if (
      !(await confirm({
        title: labels[action] + " · " + targets.length + "?",
        message: note + " Активные предложения цены отменятся." + (skip ? " Пропустим по статусу — " + skip + "." : ""),
        danger: action === "delete",
        confirmLabel: labels[action],
      }))
    )
      return;
    const failed: string[] = [];
    const done = new Set<string>();
    for (let i = 0; i < targets.length; i += 10) {
      setProgress("Обработка · " + i + " / " + targets.length);
      const batch = targets.slice(i, i + 10);
      try {
        const results = await api<{ id: string; error?: string }[]>("/wardrobes/bulk", {
          body: { action, items: batch.map(({ id, status }) => ({ id, status })) },
        });
        for (const r of results) {
          if (r.error) failed.push("№ " + r.id + " · " + r.error);
          else done.add(r.id);
        }
      } catch {
        failed.push("Не удалось подтвердить результат. Проверьте статусы оставшихся вещей перед повтором.");
        break;
      }
    }
    setSelection(failed.length || skip ? new Map(selected.filter((c) => !done.has(c.id)).map((c) => [c.id, c])) : null);
    setProgress("");
    setErrors(failed);
    toast("Изменено · " + done.size + " из " + selected.length);
    void mutate((key) => typeof key === "string" && key.startsWith("/wardrobes/"));
  }
  const checkbox = selection
    ? (card: Card) => (
        <label className="absolute inset-0 z-10 cursor-pointer rounded-2xl has-checked:bg-indigo/5 has-disabled:cursor-default">
          <span className="absolute left-1 top-5 grid size-8 place-items-center rounded-full bg-surface shadow-sm">
            <input
              type="checkbox"
              disabled={!!progress || !selectable(card)}
              checked={selection.get(card.id)?.status === card.status}
              onChange={(e) => toggle([card], e.target.checked)}
              aria-label={"Выбрать " + (card.title || "черновик") + " № " + card.id}
              className="size-5 accent-indigo"
            />
          </span>
        </label>
      )
    : undefined;
  const toolbar = selection && (
    <>
      {progress ? (
        <span role="status" className="py-2 text-sm">
          {progress}
        </span>
      ) : (
        <>
          <label className="flex min-h-10 cursor-pointer items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-indigo"
              checked={all}
              onChange={(e) => toggle(available, e.target.checked)}
              aria-label="Все доступные вещи на странице"
            />
            Все
          </label>
          <button
            className="min-h-10 px-1 text-sm"
            onClick={() => {
              setSearch("");
              setSheet("brands");
            }}
          >
            Бренды
          </button>
          <button
            className="ml-auto min-h-10 rounded-xl bg-ink px-2 text-sm text-surface disabled:opacity-45"
            disabled={!selected.length}
            onClick={() => setSheet("actions")}
          >
            Действия · {selected.length}
          </button>
          <button className="grid size-9 place-items-center" aria-label="Выйти из выбора" onClick={() => setSelection(null)}>
            <IconX className="size-5" />
          </button>
        </>
      )}
      <Modal
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={sheet === "brands" ? "Бренды на странице" : "Выбрано · " + selected.length}
      >
        {sheet === "brands" ? (
          <>
            {groups.size > 7 && (
              <input
                type="search"
                placeholder="Найти бренд"
                className="mb-3 w-full rounded-xl border border-line px-3 py-2"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            )}
            <div className="max-h-[50dvh] divide-y divide-line overflow-y-auto">
              {[...groups]
                .sort(([a], [b]) => a.localeCompare(b, "ru"))
                .filter(([name]) => name.toLowerCase().includes(search.trim().toLowerCase()))
                .map(([name, items]) => {
                  const n = items.filter((c) => selection.get(c.id)?.status === c.status).length;
                  return (
                    <label key={name} className="flex min-h-12 cursor-pointer items-center gap-3">
                      <input
                        type="checkbox"
                        className="size-5 accent-indigo"
                        checked={n === items.length}
                        ref={(el) => {
                          if (el) el.indeterminate = n > 0 && n < items.length;
                        }}
                        onChange={(e) => toggle(items, e.target.checked)}
                      />
                      <span className="flex-1 break-words">{name}</span>
                      <span className="text-sm text-muted">
                        {n} / {items.length}
                      </span>
                    </label>
                  );
                })}
            </div>
            <Button block className="mt-4" onClick={() => setSheet(null)}>
              Готово · {selected.length}
            </Button>
          </>
        ) : (
          <div className="grid gap-2">
            {(["hide", "sold", "delete"] as const).map((action) => {
              const n = selected.filter((c) => eligible(c, action)).length;
              return (
                <Button
                  key={action}
                  variant={action === "delete" ? "danger" : "secondary"}
                  disabled={!n}
                  onClick={() => run(action)}
                >
                  {labels[action]} · {n}
                </Button>
              );
            })}
          </div>
        )}
      </Modal>
    </>
  );
  return {
    toolbar,
    checkbox,
    start: available.length ? () => setSelection(new Map()) : undefined,
    busy: !!progress,
    report: (
      <Modal open={!!errors.length} onClose={() => setErrors([])} title="Проверьте вещи">
        {errors.map((e) => (
          <p className="py-2 text-sm" key={e}>
            {e}
          </p>
        ))}
      </Modal>
    ),
  };
}
