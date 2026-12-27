"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { api } from "@/lib/api";
import { csv, fields, guess, labels, readTable, type Field } from "@/lib/catalog-file";
import { uploadPhoto } from "@/lib/upload";
import { Button, Modal } from "./ui";

type Mapping = (Field | "")[];
type Entry = {
  attributes?: Partial<Record<Field, string | number | null>>;
  line: number;
  title: string;
  article: string;
  price: number | string | null;
  size: string;
  brand: string;
  category: string;
  cover?: string;
  action?: "create" | "update";
  problem?: string;
  skip?: string;
};
type Preview = { token: string; preview: Entry[] };
type Saved = { id: string; title: string };
type Photo = { file: File; url: string; id?: string };

function download(name: string, data: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }));
  link.download = name + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function template() {
  download(
    "ichiba-template",
    csv(
      [
        {
          title: "Футболка из хлопка",
          sku: "TS-01",
          price: 65,
          category: "Футболки",
          size: "S|M",
          condition: "Хорошее",
          color: "Чёрный",
          material: "Хлопок",
          city: "Минск",
        },
      ],
      true,
    ),
  );
}
function tableRows(table: string[][], map: Mapping) {
  if (!map.includes("title")) throw Error("Выберите столбец с названием.");
  if (new Set(map.filter(Boolean)).size !== map.filter(Boolean).length)
    throw Error("Для каждого поля оставьте только один столбец.");
  if (map.includes("article") !== map.includes("version")) throw Error("Для обновления нужны артикул и версия Ichiba.");
  if (table[0].some((h) => h.trim().toLowerCase() === labels.article.toLowerCase()) && !map.includes("article"))
    throw Error("Сохраните столбец с артикулами, чтобы не создать копии товаров.");
  return table.slice(1).flatMap((r, i) => {
    if (!r.some(Boolean)) return [];
    if (r.slice(map.length).some(Boolean)) throw Error("В строке " + (i + 2) + " больше ячеек, чем заголовков.");
    return [{ line: i + 2, ...Object.fromEntries(map.flatMap((f, j) => (f ? [[f, r[j] ?? ""]] : []))) }];
  });
}
async function send<T>(body: object) {
  const form = new FormData();
  const json = JSON.stringify(body);
  if (new Blob([json]).size > 1999000) throw Error("Разделите таблицу на файлы поменьше.");
  form.set("table", json);
  return api<T>("/seller-catalog/import", { body: form });
}

export default function CatalogSettings() {
  const { mutate } = useSWRConfig();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [table, setTable] = useState<string[][]>([]);
  const [map, setMap] = useState<Mapping>([]);
  const [plan, setPlan] = useState<Preview>();
  const [saved, setSaved] = useState<Saved[]>();
  const [after, setAfter] = useState("");
  const [photos, setPhotos] = useState<Record<number, Photo>>({});
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const all = urls.current;
    return () => all.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  function clear() {
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current.clear();
    setPhotos({});
    setPlan(undefined);
    setSaved(undefined);
    setTable([]);
    setError("");
  }
  async function task(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Повторите попытку.");
    } finally {
      setBusy(false);
    }
  }
  function exportFile() {
    return task(async () => {
      const result = await api<{ rows: Record<string, unknown>[]; next: string | null }>(
        "/seller-catalog/export" + (after ? "?after=" + after : ""),
      );
      if (!result.rows.length) throw Error("В каталоге пока нет товаров.");
      download("ichiba-" + result.rows[0].article, csv(result.rows));
      setAfter(result.next ?? "");
    });
  }
  function load(file: File) {
    clear();
    void task(async () => {
      const data = await readTable(file);
      const mapping = guess(data[0]);
      setTable(data);
      setMap(mapping);
      if (mapping.includes("title")) setPlan(await send<Preview>({ rows: tableRows(data, mapping) }));
    });
  }
  function save() {
    if (!plan) return;
    void task(async () => {
      const covers: Record<number, string> = {};
      for (const row of plan.preview) {
        const photo = photos[row.line];
        if (photo && row.action === "create") {
          photo.id ??= (await uploadPhoto(photo.file)).id;
          covers[row.line] = photo.id;
        }
      }
      const result = await send<{ saved: Saved[] }>({ rows: tableRows(table, map), confirm: plan.token, covers });
      setSaved(result.saved);
      void mutate((k) => typeof k === "string" && k.startsWith("/wardrobes/"));
    });
  }
  const rows = plan?.preview ?? [];
  const added = rows.filter((r) => r.action === "create").length;
  const updated = rows.filter((r) => r.action === "update").length;
  const warning = error && (
    <p role="alert" className="text-sm text-shu">
      {error}
    </p>
  );
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy}
          onClick={() => {
            clear();
            setOpen(true);
          }}
        >
          Импорт
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={exportFile}>
          {after ? "Скачать следующие товары" : "Экспорт CSV"}
        </Button>
      </div>
      {!open && warning}
      <Modal
        open={open}
        onClose={() => {
          if (!busy) {
            clear();
            setOpen(false);
          }
        }}
        title={saved ? "Сохранено · " + saved.length : plan ? "Предпросмотр" : "Импорт товаров"}
        width="max-w-2xl"
      >
        <div className="grid min-w-0 gap-4 text-sm">
          {saved ? (
            saved.map((s) => (
              <a key={s.id} className="text-indigo hover:underline" href={"/sell?draft=" + s.id}>
                № {s.id} · {s.title} →
              </a>
            ))
          ) : (
            <>
              {!table.length && (
                <div className="space-y-2 text-ink-2">
                  <p>
                    CSV, TSV или первый лист XLSX · до 300 товаров и 3 МБ. Замените пример в шаблоне своими данными.
                    Несколько размеров разделяйте знаком |.
                  </p>
                  <p>
                    Каждая новая вещь получит артикул и сохранится в черновиках. Для обновления скачайте экспорт и сохраните
                    столбцы с артикулом и версией. Пустые ячейки не стирают данные.
                  </p>
                  <button className="text-indigo underline underline-offset-4" onClick={template}>
                    Скачать шаблон CSV
                  </button>
                </div>
              )}
              <input
                ref={input}
                type="file"
                hidden
                accept=".csv,.tsv,.xlsx"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) load(f);
                }}
              />
              <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
                {table.length ? "Заменить файл" : "Выбрать файл"}
              </Button>
              {!!table.length && (
                <details open={!plan}>
                  <summary className="cursor-pointer">
                    Столбцы · выбрано {map.filter(Boolean).length} из {map.length}
                  </summary>
                  {table[0].map((h, i) => (
                    <label key={i} className="mt-2 grid grid-cols-2 items-center gap-2">
                      <span className="truncate">{h || "Столбец " + (i + 1)}</span>
                      <select
                        disabled={busy}
                        className="min-w-0 rounded-xl border border-line bg-surface p-2 text-base"
                        value={map[i]}
                        onChange={(e) => {
                          setPlan(undefined);
                          setError("");
                          setMap(map.map((m, j) => (i === j ? (e.target.value as Field) : m)));
                        }}
                      >
                        <option value="">Пропустить</option>
                        {fields.map((f) => (
                          <option value={f} key={f}>
                            {labels[f]}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </details>
              )}
              {warning}
              {!!table.length && !plan && (
                <Button
                  loading={busy}
                  onClick={() => task(async () => setPlan(await send<Preview>({ rows: tableRows(table, map) })))}
                >
                  Проверить
                </Button>
              )}
              {plan && (
                <>
                  <p>
                    Новых {added} · Обновлений {updated} · Пропущено {rows.length - added - updated}
                  </p>
                  <div className="max-h-[44dvh] min-w-0 divide-y divide-line overflow-auto">
                    {rows.map((r) => (
                      <div key={r.line} className="flex items-center gap-3 py-3">
                        {r.action === "create" ? (
                          <label className="grid h-20 w-16 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-xl border border-line bg-paper text-xs">
                            {photos[r.line] ? (
                              <Image
                                unoptimized
                                width={64}
                                height={80}
                                alt=""
                                className="h-20 w-16 object-cover"
                                src={photos[r.line].url}
                              />
                            ) : (
                              "+ Фото"
                            )}
                            <input
                              type="file"
                              className="sr-only"
                              aria-label={"Обложка строки " + r.line}
                              disabled={busy}
                              accept="image/*"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const url = URL.createObjectURL(file);
                                urls.current.add(url);
                                if (photos[r.line]) URL.revokeObjectURL(photos[r.line].url);
                                setPhotos({ ...photos, [r.line]: { file, url } });
                              }}
                            />
                          </label>
                        ) : r.cover ? (
                          <Image
                            unoptimized
                            width={64}
                            height={80}
                            alt=""
                            className="h-20 w-16 rounded-xl object-cover"
                            src={r.cover}
                          />
                        ) : null}
                        <div className="min-w-0 flex-1 break-words">
                          <p className={r.problem ? "text-shu" : "text-ink-2"}>
                            {r.line} ·{" "}
                            {r.problem || r.skip || (r.action === "create" ? "Новый черновик" : "Обновление № " + r.article)}
                          </p>
                          <strong>{r.title}</strong>
                          <p>{[r.category, r.brand, r.size, r.price && r.price + " BYN"].filter(Boolean).join(" · ")}</p>
                          {r.attributes && Object.values(r.attributes).some((v) => v != null && v !== "") && (
                            <details className="mt-1">
                              <summary className="cursor-pointer text-indigo">Характеристики</summary>
                              <dl className="mt-1 space-y-1">
                                {fields.map((key) => {
                                  const value = r.attributes?.[key];
                                  return value == null || value === "" ? null : (
                                    <div key={key}>
                                      <dt className="inline text-ink-2">{labels[key]} · </dt>
                                      <dd className="inline whitespace-pre-wrap">{value}</dd>
                                    </div>
                                  );
                                })}
                              </dl>
                            </details>
                          )}
                          {photos[r.line] && (
                            <button
                              disabled={busy}
                              onClick={() => {
                                const copy = { ...photos };
                                URL.revokeObjectURL(copy[r.line].url);
                                delete copy[r.line];
                                setPhotos(copy);
                              }}
                            >
                              Убрать фото
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  {error && (
                    <button disabled={busy} onClick={() => setPlan(undefined)}>
                      К проверке столбцов
                    </button>
                  )}
                  <Button disabled={!added && !updated} loading={busy} onClick={save}>
                    Сохранить в черновики · {added + updated}
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
