"use client";

import clsx from "clsx";
import Link from "next/link";
import { DragRow } from "./drag-row";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useDebounced } from "@/lib/hooks";
import useSWR from "swr";
import { api, ApiError } from "@/lib/api";
import { listingPrice } from "@/lib/labels";
import { useMoney } from "@/lib/money";
import type { Card, Cover, Look } from "@/lib/types";
import { useSession } from "./session";
import { useToast } from "./toast";
import { Button, Field, IconPlus, Input, Modal, Skeleton } from "./ui";

/** Up to four item covers in a grid (2×2, or side by side for two). */
export function LookCollage({ covers, className, round }: { covers: (Cover | null)[]; className?: string; round?: boolean }) {
  const shown = covers.slice(0, 4);
  return (
    <span className={clsx("grid overflow-hidden bg-skeleton", shown.length > 2 ? "grid-cols-2 grid-rows-2" : "grid-cols-2", round ? "rounded-full" : "rounded-2xl", className)}>
      {shown.map((c, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={i} src={c?.urls.s} alt="" className={clsx("size-full object-cover", shown.length === 3 && i === 0 && "row-span-2")} />
      ))}
    </span>
  );
}

/** A person's looks as round highlights on their profile; the owner gets «Новый образ» first. */
export function LookHighlights({ username, owner, onCreate, onCollection }: { onCollection?: () => void; username: string; owner: boolean; onCreate: () => void }) {
  const { data } = useSWR<{ items: Look[] }>(`/users/${username}/looks`);
  if (!data) return owner ? <div className="h-[92px]" /> : null;
  const collections = data.items.filter((l) => l.isCollection);
  const looks = data.items.filter((l) => !l.isCollection);
  return (
    <>
    {onCollection && (owner || collections.length > 0) && (
      <section className="mb-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold">Коллекции</h2>
          {owner && <button type="button" onClick={onCollection} className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-indigo hover:underline">
            <IconPlus className="size-4" /> Создать коллекцию
          </button>}
        </div>
        {!collections.length && <p className="text-sm text-ink-2">Соберите вещи одного сезона или серии. Первая вещь станет обложкой.</p>}
        {!!collections.length && <DragRow role="navigation" aria-label="Коллекции" className="gap-3">
          {collections.map((l) => (
            <Link key={l.id} href={`/looks/${l.id}`} className="group w-52 shrink-0 md:w-64">
              <span className="grid aspect-[3/2] grid-cols-[2fr_1fr] grid-rows-2 gap-0.5 overflow-hidden rounded-2xl bg-skeleton">
                {l.items.slice(0, 3).map((item, i) => (
                  <span key={item.id} className={clsx("overflow-hidden", (i === 0 || l.items.length === 2) && "row-span-2", l.items.length === 1 && "col-span-2")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {item.cover && <img src={item.cover.urls.m} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-105" />}
                  </span>
                ))}
              </span>
              <span className="mt-2 flex items-baseline justify-between gap-2">
                <span className="truncate font-semibold">{l.title}</span>
                <span className="text-xs tabular text-muted">{l.items.length} шт.</span>
              </span>
            </Link>
          ))}
        </DragRow>}
      </section>
    )}
    {(owner || looks.length > 0) && <DragRow role="navigation" aria-label="Образы" viewportClassName="-mx-4 md:mx-0" className="gap-4 px-4 pb-1 md:px-0">
      {owner && (
        <button type="button" onClick={onCreate} className="flex w-[76px] shrink-0 flex-col items-center gap-1.5 text-center">
          <span className="grid size-[68px] place-items-center rounded-full border-2 border-dashed border-line-strong text-ink-2 transition-colors hover:border-shu hover:text-shu">
            <IconPlus className="size-6" />
          </span>
          <span className="w-full truncate text-[11px] text-ink-2">Новый образ</span>
        </button>
      )}
      {looks.map((l) => (
        <Link key={l.id} href={`/looks/${l.id}`} className="group flex w-[76px] shrink-0 flex-col items-center gap-1.5 text-center">
          <span className="block size-[68px] rounded-full bg-[conic-gradient(from_200deg,var(--shu),var(--amber),var(--shu))] p-[2.5px] transition group-hover:brightness-95">
            <span className="block size-full rounded-full bg-paper p-[2.5px]">
              <LookCollage covers={l.items.map((i) => i.cover)} round className="size-full" />
            </span>
          </span>
          <span className="w-full truncate text-[11px]">{l.title}</span>
        </Link>
      ))}
    </DragRow>}
    </>
  );
}

const lookGroups = new Map([
  ["jeans", "Брюки и джинсы"], ["trousers", "Брюки и джинсы"],
  ["outerwear", "Верхняя одежда"], ["shoes", "Обувь"], ["shorts", "Шорты"],
  ["skirts", "Юбки"], ["dresses", "Платья"], ["bags", "Сумки"], ["headwear", "Головные уборы"],
]);

function repeatedPieces(items: Card[]) {
  const groups = new Map<string, number[]>();
  items.forEach(({ category, subcategory }, i) => {
    // Layers and small accessories can be combined freely.
    if (!category || subcategory === "vest" || subcategory === "leggings") return;
    const group = lookGroups.get(category);
    if (group) groups.set(group, [...(groups.get(group) ?? []), i + 1]);
  });
  return [...groups].filter(([, positions]) => positions.length > 1);
}

/** Create or edit a look: a name and 2–8 items from anywhere on the site (favourites, own wardrobe, search). */
export function LookEditor({ username, open, onClose, look, initial, onSaved, collection = !!look?.isCollection }: { collection?: boolean; username: string; open: boolean; onClose: () => void; look?: Look; initial?: Card[]; onSaved: (l: Look) => void }) {
  const toast = useToast();
  const router = useRouter();
  const [title, setTitle] = useState(look?.title ?? "");
  const titleRef = useRef<HTMLInputElement>(null);
  const [attempted, setAttempted] = useState(false);
  const limit = collection ? 24 : 8;
  const [pages, setPages] = useState([0]);
  const offset = pages[pages.length - 1];
  const titleError = attempted && !title.trim() ? (collection ? "Введите название коллекции" : "Введите название образа") : undefined;
  // Picked items in the order they were tapped, with their cards so they stay visible across tabs.
  const [picked, setPicked] = useState<Card[]>(look?.items ?? initial ?? []);
  const repeats = collection ? [] : repeatedPieces(picked);
  const [source, setSource] = useState<"favorites" | "mine" | "search">(collection ? "mine" : "favorites");
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = !open
    ? null
    : source === "favorites"
      ? "/favorites?sort=recent"
      : source === "mine"
        ? `/wardrobes/${username}?section=${collection ? "selling" : "all"}&sort=new&offset=${offset}`
        : query
          ? `/search?q=${encodeURIComponent(query)}&limit=36&market=all`
          : "/feed?chip=new&limit=36&market=all";
  const { data, error: loadError, mutate: reload } = useSWR<{ nextOffset?: number | null; items?: Card[]; groups?: Array<{ items: Card[] }> }>(key);
  const items = (data?.items ?? data?.groups?.flatMap((g) => g.items) ?? []).filter((c) => c.status === "PUBLISHED" || c.status === "RESERVED" || c.status === "SOLD" || (source === "mine" && c.status === "HIDDEN"));
  const toggle = (c: Card) => setPicked((p) => (p.some((x) => x.id === c.id) ? p.filter((x) => x.id !== c.id) : p.length >= limit ? p : [...p, c]));

  const save = async () => {
    setAttempted(true);
    setError(null);
    if (!title.trim()) {
      titleRef.current?.focus();
      return;
    }
    if (picked.length < 2 || busy) return;
    setBusy(true);
    try {
      const body = { ...(collection ? { isCollection: true } : {}), title: title.trim(), listingIds: picked.map((c) => c.id) };
      const saved = look ? await api<Look>(`/looks/${look.id}`, { method: "PATCH", body }) : await api<Look>("/looks", { body });
      toast(collection ? (look ? "Коллекция сохранена" : "Коллекция создана") : look ? "Образ сохранён" : "Образ создан", look ? undefined : { action: { label: "Открыть", onClick: () => router.push(`/looks/${saved.id}`) } });
      onSaved(saved);
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Не получилось сохранить");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={collection ? (look ? "Изменить коллекцию" : "Новая коллекция") : look ? "Изменить образ" : "Новый образ"} width="max-w-2xl">
      <div className="flex flex-col gap-4">
        <Field label="Название" htmlFor="look-title" required error={titleError}>
          <Input ref={titleRef} id="look-title" error={titleError} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="Например: «Осень в городе»" />
        </Field>

        {collection && <p className="text-sm text-ink-2">Выберите от 2 до 24 вещей в порядке показа. Первая станет обложкой коллекции.</p>}
        {/* What's in the look so far; a tap takes a piece out. */}
        {picked.length > 0 && (
          <div>
            <ul className="flex flex-wrap gap-2" aria-label="Выбранные вещи">
              {picked.map((c, i) => (
                <li key={c.id} className="relative shrink-0">
                  <button type="button" onClick={() => toggle(c)} aria-label={`Убрать «${c.title}»`} className="block h-20 w-16 rounded-xl bg-skeleton p-1 transition-opacity hover:opacity-80">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {c.cover && <img src={c.cover.urls.s} alt="" className="size-full object-contain" />}
                  </button>
                  <span className="pointer-events-none absolute left-1 top-1 grid size-5 place-items-center rounded-full bg-ink text-[11px] font-bold text-accent-ink">{i + 1}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {!collection && (
            [
              ["favorites", "Избранное"],
              ["mine", "Мой гардероб"],
              ["search", "Весь сайт"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setSource(id)} className={clsx("h-9 rounded-full px-3.5 text-sm", source === id ? "ink-choice is-on text-accent-ink" : "ink-choice shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-ink/5")}>
              {label}
            </button>
          ))}
          {source === "search" && <Input plain aria-label="Поиск вещей" placeholder="Что ищем? Например, «джинсы»" value={q} onChange={(e) => setQ(e.target.value)} className="h-9 min-w-0 flex-1 basis-48" />}
          <span className="ml-auto shrink-0 tabular text-sm text-muted" aria-live="polite">
            {picked.length} из {limit}
          </span>
        </div>

        {loadError ? <button type="button" className="text-sm underline" onClick={() => void reload()}>Не удалось загрузить вещи. Повторить</button> : !data ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="aspect-[4/5] rounded-xl" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{source === "favorites" ? "В избранном пока пусто" : source === "mine" ? "В гардеробе пока нет вещей" : "Ничего не нашли"}</p>
        ) : (
          <ul className="grid max-h-[40vh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
            {items.map((c) => {
              const n = picked.findIndex((x) => x.id === c.id);
              return (
                <li key={c.id}>
                  <button type="button" aria-pressed={n >= 0} disabled={n < 0 && picked.length >= limit} onClick={() => toggle(c)} title={c.title} className="relative block aspect-[4/5] w-full rounded-xl bg-skeleton p-1 transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:-outline-offset-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {c.cover && <img src={c.cover.urls.s} alt={c.title} className="size-full object-contain" />}
                    {n >= 0 && <span className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-ink text-xs font-bold text-accent-ink">{n + 1}</span>}
                    {!c.priceNegotiable && <span className="absolute bottom-1.5 left-1.5 rounded bg-kraft/95 px-1 text-[10px] font-bold tabular text-kraft-ink">{listingPrice(c)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {source === "mine" && (offset > 0 || data?.nextOffset != null) && (
          <div className="flex justify-between">
            <Button variant="ghost" disabled={!offset} onClick={() => setPages(pages.slice(0, -1))}>Назад</Button>
            <Button variant="ghost" disabled={data?.nextOffset == null} onClick={() => setPages([...pages, data?.nextOffset ?? offset])}>Далее</Button>
          </div>
        )}
        {repeats.length > 0 && (
          <div role="status" className="rounded-2xl bg-amber/10 px-4 py-3 text-sm leading-relaxed text-ink-2">
            <p className="font-semibold text-ink">В образе есть похожие вещи</p>
            {repeats.map(([group, positions]) => <p key={group}>{group} · № {positions.join(", ")}</p>)}
            <p className="mt-1">Если так задумано, можно сохранить образ как есть.</p>
          </div>
        )}
        {attempted && picked.length < 2 && <p role="alert" className="text-sm text-danger">Выберите хотя бы две вещи</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button loading={busy} onClick={save}>
            {look ? "Сохранить" : collection ? "Создать коллекцию" : "Создать образ"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Item page «В образ»: add this item to one of your looks, or start a new look with it. */
export function AddToLook({ card, open, onClose }: { card: Card; open: boolean; onClose: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const { me } = useSession();
  const { data, mutate } = useSWR<{ items: Look[] }>(open ? "/looks/mine" : null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  if (creating && me) return <LookEditor username={me.username} open onClose={() => (setCreating(false), onClose())} initial={[card]} onSaved={() => void mutate()} />;
  return (
    <Modal open={open} onClose={onClose} title="Добавить в образ">
      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => setCreating(true)} className="flex items-center gap-3 rounded-2xl p-2 text-left hover:bg-ink/5">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl border-2 border-dashed border-line-strong text-ink-2">
            <IconPlus className="size-6" />
          </span>
          <span className="font-semibold">Новый образ с этой вещью</span>
        </button>
        {!data ? (
          <Skeleton className="h-16 rounded-2xl" />
        ) : (
          data.items.map((l) => {
            const has = l.items.some((i) => i.id === card.id);
            return (
              <button
                key={l.id}
                type="button"
                disabled={has || l.items.length >= 8 || busy === l.id}
                onClick={async () => {
                  setBusy(l.id);
                  try {
                    await api(`/looks/${l.id}/items/${card.id}`, { method: "POST" });
                    toast(`Добавлено в «${l.title}»`, { action: { label: "Открыть", onClick: () => router.push(`/looks/${l.id}`) } });
                    onClose();
                  } catch (e) {
                    toast(e instanceof ApiError ? e.message : "Не получилось добавить", { tone: "error" });
                  } finally {
                    setBusy(null);
                  }
                }}
                className="flex items-center gap-3 rounded-2xl p-2 text-left hover:bg-ink/5 disabled:opacity-60"
              >
                <LookCollage covers={l.items.map((i) => i.cover)} className="size-14 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{l.title}</span>
                  <span className="text-sm text-muted">{has ? "Уже в образе" : l.items.length >= 8 ? "Уже 8 вещей" : `${l.items.length} вещей`}</span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </Modal>
  );
}

/** Item page: the looks this item is part of, each as a small collage with the other pieces. */
export function LooksWithItem({ listingId }: { listingId: string }) {
  const money = useMoney();
  const { data } = useSWR<{ items: Look[] }>(`/listings/${listingId}/looks`);
  if (!data?.items.length) return null;
  return (
    <section className="mt-6">
      <p className="mb-2 text-sm font-medium text-ink-2">{data.items.some((l) => l.isCollection) ? "В подборках" : "Входит в образ"}</p>
      <ul className="flex flex-col gap-2">
        {data.items.map((l) => (
          <li key={l.id}>
            <Link href={`/looks/${l.id}`} className="flex items-center gap-3 rounded-2xl bg-surface p-2 pr-4 shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[var(--shadow-paper),inset_0_0_0_1px_var(--line)]">
              <LookCollage covers={l.items.map((i) => i.cover)} className="size-14 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{l.title}</span>
                <span className="block text-sm text-muted">
                  {l.isCollection ? "Коллекция · " : ""}{l.items.length} шт.
                  {!l.isCollection && l.available > 0 && ` · ${money.format(l.total)}`}
                </span>
              </span>
              <span className="text-sm font-medium text-ink-2">Смотреть →</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

