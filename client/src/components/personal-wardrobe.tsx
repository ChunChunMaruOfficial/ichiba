"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import useSWR, { mutate as refreshOverview } from "swr";
import { api } from "@/lib/api";
import FavoritesPage from "@/app/favorites/page";
import { WardrobeView } from "./wardrobe-view";

import { Button, ButtonLink, Modal, IconHanger, IconSearch, IconX, Spinner, ErrorState } from "./ui";

type Piece = {
  id: string;
  cover: string | null;
  date: string;
  price: number;
  fields: { title: string; sizeValue: string | null; brand: string; color: string; material: string };
};
type Note = { id: string; kind: string; label: string; query: string; ids: string[] };

function Picture({ piece }: { piece: Piece }) {
  return piece.cover ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      src={piece.cover}
      className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
    />
  ) : (
    <span className="grid size-full place-items-center bg-surface">
      <IconHanger className="size-10 text-muted" />
    </span>
  );
}

export function PersonalWardrobe({ username }: { username: string }) {
  const space = useSearchParams().get("space");
  if (!space || !["wear", "seek", "want", "looks"].includes(space))
    return <WardrobeView privateView username={username} />;
  return (
    <div className="mx-auto max-w-[1280px] px-4 pt-6 pb-32 md:px-6 md:pt-10">
      <div className="mb-6 flex justify-between text-sm text-indigo"><Link href="/wardrobe">← Мой гардероб</Link><Link href="/purchases">Покупки ↗</Link></div>
      {space === "want" ? (
        <div className="-mx-4 -mt-6 md:-mx-6 md:-mt-10">
          <FavoritesPage />
        </div>
      ) : (
        <Archive key={space} space={space} />
      )}
    </div>
  );
}

function Archive({ space }: { space: string }) {
  const seek = space === "seek",
    looks = space === "looks";
  const cards = useSWR<Piece[]>(seek ? null : "/closet");
  const notes = useSWR<Note[]>(seek || looks ? "/closet/notes" : null);
  const [selected, select] = useState<Piece | null>(null);
  const [editing, edit] = useState(false);
  const [ids, pick] = useState<string[]>([]);
  const [label, name] = useState("");
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const pieces = cards.data ?? [];
  const rows = notes.data?.filter((n) => n.kind === (seek ? "search" : "look")) ?? [];
  async function change(id?: string) {
    setBusy(true);
    fail("");
    try {
      if (id) await api("/closet/notes/" + id, { method: "DELETE" });
      else await api("/closet/look", { body: { ids, label } });
      await notes.mutate();
      void refreshOverview("/closet/overview");
      edit(false);
      pick([]);
      name("");
    } catch {
      fail("Не удалось сохранить изменения. Попробуйте ещё раз.");
    } finally {
      setBusy(false);
    }
  }
  if (cards.error || notes.error)
    return (
      <ErrorState
        message="Не удалось открыть гардероб"
        onRetry={() => {
          void cards.mutate();
          void notes.mutate();
        }}
      />
    );
  if (cards.isLoading || notes.isLoading) return <Spinner />;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold md:text-3xl">
            {seek ? "Сохранённые поиски" : looks ? "Мои образы" : "Мои вещи"}{" "}
            <span className="text-lg font-normal text-muted">· {seek || looks ? rows.length : pieces.length}</span>
          </h2>
          <p className="mt-1 text-sm text-ink-2 md:text-base">
            {seek
              ? "Раз в день проверяем новые совпадения и присылаем уведомление."
              : looks
                ? "Личные сочетания из ваших вещей. Видны только вам."
                : "Только для вас. Вещи останутся здесь после удаления из магазина."}
          </p>
        </div>
        {seek ? (
          <ButtonLink href="/?filters=1">Новый поиск</ButtonLink>
        ) : looks ? (
          <Button disabled={pieces.length < 2} onClick={() => edit(true)}>
            + Собрать образ
          </Button>
        ) : pieces.length >= 2 ? (
          <ButtonLink variant="secondary" href="/wardrobe?space=looks">
            Мои образы →
          </ButtonLink>
        ) : null}
      </div>
      {error && <p role="alert">{error}</p>}
      {!(seek || looks ? rows.length : pieces.length) && (
        <div className="rounded-3xl bg-surface px-5 py-14 text-center">
          <IconHanger className="mx-auto mb-4 size-10 text-indigo" />
          {seek
            ? "Нажмите «Сохранить поиск» под фильтрами каталога."
            : looks
              ? pieces.length < 2
                ? "Для образа нужны хотя бы две полученные вещи."
                : "Соберите первый образ из своих покупок."
              : "Здесь появятся вещи из завершённых заказов."}
        </div>
      )}
      {seek ? (
        <div className="divide-y divide-line rounded-3xl bg-surface px-5 md:px-8">
          {rows.map((n) => {
            const market = new URLSearchParams(n.query).get("market");
            return (
              <div key={n.id} className="flex items-center gap-4 py-5">
                <IconSearch className="size-6 shrink-0 text-indigo" />
                <Link
                  href={(market === "resale" ? "/resale" : "/") + "?" + n.query}
                  className="min-w-0 flex-1 break-words font-semibold md:text-xl"
                >
                  {n.label}
                  <span className="block text-sm font-normal text-muted">
                    {market === "resale" ? "Вторичка" : market === "all" ? "Весь каталог" : "Бренды"} · Смотреть →
                  </span>
                </Link>
                <button
                  disabled={busy}
                  aria-label={"Удалить поиск " + n.label}
                  className="p-3"
                  onClick={() => void change(n.id)}
                >
                  <IconX className="size-4" />
                </button>
              </div>
            );
          })}
        </div>
      ) : looks ? (
        <div className="grid gap-5 md:grid-cols-2">
          {rows.map((n) => (
            <article key={n.id} className="rounded-3xl bg-surface p-4 md:p-6">
              <div className="grid grid-cols-3 gap-2">
                {n.ids.map((id) => {
                  const p = pieces.find((x) => x.id === id);
                  return (
                    p && (
                      <button
                        aria-label={p.fields.title}
                        key={id}
                        onClick={() => select(p)}
                        className="group aspect-[3/4] overflow-hidden rounded-xl"
                      >
                        <Picture piece={p} />
                      </button>
                    )
                  );
                })}
              </div>
              <div className="mt-4 flex items-center justify-between gap-2">
                <h3 className="break-words text-xl font-semibold">{n.label}</h3>
                <button
                  disabled={busy}
                  aria-label={"Удалить образ " + n.label}
                  onClick={() => void change(n.id)}
                  className="p-2"
                >
                  <IconX className="size-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-3 gap-y-7 md:grid-cols-4 md:gap-6">
          {pieces.map((p) => (
            <button key={p.id} onClick={() => select(p)} className="group min-w-0 text-left">
              <span className="relative block aspect-[4/5] overflow-hidden rounded-[20px] bg-surface">
                <Picture piece={p} />
                {p.fields.sizeValue && (
                  <span className="absolute bottom-3 left-3 rounded-full bg-surface px-3 py-1 text-sm font-semibold">
                    {p.fields.sizeValue}
                  </span>
                )}
              </span>
              <span className="mt-3 block truncate text-sm text-muted">{p.fields.brand || "Без бренда"}</span>
              <span className="block truncate font-semibold md:text-xl">{p.fields.title}</span>
            </button>
          ))}
        </div>
      )}
      <Modal open={!!selected} onClose={() => select(null)} title="Карточка вещи">
        {selected && (
          <div className="space-y-4">
            <div className="h-[34svh] overflow-hidden rounded-2xl bg-paper [&_img]:object-contain">
              <Picture piece={selected} />
            </div>
            <div>
              <p className="text-sm text-muted">{selected.fields.brand}</p>
              <h2 className="text-2xl font-semibold">{selected.fields.title}</h2>
            </div>
            <p>
              {[selected.fields.sizeValue, selected.fields.color, selected.fields.material].filter(Boolean).join(" · ")}
            </p>
            <p className="border-t border-dashed border-line pt-3 text-sm text-muted">
              Покупка {selected.date && new Date(selected.date).toLocaleDateString("ru-RU")} · {selected.price} BYN
            </p>
            <ButtonLink className="w-full" href={"/sell?owned=" + selected.id}>
              Продать дальше →
            </ButtonLink>
          </div>
        )}
      </Modal>
      <Modal open={editing} onClose={() => edit(false)} title="Собрать образ">
        <input
          aria-label="Название образа"
          maxLength={80}
          className="mb-4 w-full rounded-xl border border-line p-3"
          placeholder="Название образа"
          value={label}
          onChange={(e) => name(e.target.value)}
        />
        <div className="grid max-h-[45svh] grid-cols-3 gap-3 overflow-auto p-1">
          {pieces.map((p) => (
            <button
              key={p.id}
              aria-label={p.fields.title}
              aria-pressed={ids.includes(p.id)}
              className="aspect-[4/5] overflow-hidden rounded-xl aria-pressed:ring-3 aria-pressed:ring-indigo"
              onClick={() =>
                pick(ids.includes(p.id) ? ids.filter((x) => x !== p.id) : ids.length < 6 ? [...ids, p.id] : ids)
              }
            >
              <Picture piece={p} />
            </button>
          ))}
        </div>
        <p className="my-3 text-sm">Выберите от 2 до 6 вещей</p>
        {error && <p role="alert">{error}</p>}
        <Button disabled={busy || ids.length < 2 || !label.trim()} onClick={() => void change()}>
          Сохранить образ
        </Button>
      </Modal>
    </>
  );
}
