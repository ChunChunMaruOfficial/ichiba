"use client";
import { BackHeading } from "@/components/back-heading";
import Link from "next/link";
import { useState } from "react";
import useSWR, { mutate as refreshOverview } from "swr";
import { api } from "@/lib/api";

import { HeadingAction, Button, ButtonLink, Modal, IconHanger, IconSearch, IconX, Spinner, ErrorState } from "./ui";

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

export function Archive({ space }: { space: "wear" | "seek" | "looks" }) {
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
  const heading = (
    <h2 className="text-lg font-semibold sm:text-2xl md:text-3xl">
      {seek ? <><span className="sm:hidden">Поиски</span><span className="hidden sm:inline">Сохранённые поиски</span></> : looks ? "Мои образы" : "Мой гардероб"}{" "}
      <span className="text-lg font-normal text-muted">· {seek || looks ? rows.length : pieces.length}</span>
    </h2>
  );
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
      <div className="flex items-center justify-between gap-1 sm:gap-3">
        <div className="min-w-0">
          {space === "wear" ? heading : (
            <BackHeading href="/wardrobe" label="Мой гардероб">{heading}</BackHeading>
          )}

        </div>
        <div className="ml-auto flex shrink-0 items-center sm:gap-2">
          {space !== "wear" && <HeadingAction href="/purchases" icon="orders" label="Мои заказы" />}
          {seek ? (
            <HeadingAction href="/?filters=1" label="Новый поиск" icon="search" variant="primary" />
          ) : looks ? (
            <HeadingAction disabled={pieces.length < 2} onClick={() => edit(true)} icon="add" label="Собрать образ" variant="primary" />
          ) : pieces.length >= 2 ? (
            <HeadingAction href="/wardrobe?space=looks" icon="looks" label="Мои образы" />
          ) : null}
        </div>
      </div>
      <p className="mt-1 mb-6 text-sm text-ink-2 md:text-base">
        {seek
          ? "Раз в день проверяем новые совпадения и присылаем уведомление."
          : looks
            ? "Личные сочетания из ваших вещей. Видны только вам."
            : "Вещи из завершённых заказов. Этот гардероб видите только вы."}
      </p>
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
        <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 md:gap-6 lg:grid-cols-4 xl:grid-cols-5">
          {pieces.map((p) => (
            <article key={p.id} className="wardrobe-piece group min-w-0">
              <div className="relative aspect-[4/5] overflow-hidden rounded-[20px] bg-surface transition-transform motion-safe:group-hover:-translate-y-1 motion-safe:group-focus-within:-translate-y-1">
                <Picture piece={p} />
                {p.fields.sizeValue && (
                  <span className="absolute left-2 top-2 max-w-[85%] truncate rounded-full bg-surface px-3 py-1 text-sm font-semibold">
                    {p.fields.sizeValue}
                  </span>
                )}
                <Link
                  href={"/sell?owned=" + encodeURIComponent(p.id)}
                  aria-label={"Продать дальше — " + p.fields.title}
                  className="absolute inset-x-2 bottom-2 flex min-h-11 items-center justify-center rounded-full bg-indigo px-2 py-2 text-center text-sm font-semibold leading-tight text-paper shadow-md transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:inset-x-4 md:bottom-4 md:text-base resell-action"
                >
                  Продать дальше
                </Link>
              </div>
              <p className="mt-3 truncate text-sm text-muted">{p.fields.brand || "Без бренда"}</p>
              <h3 className="line-clamp-2 font-semibold [overflow-wrap:anywhere] md:text-xl">{p.fields.title}</h3>
              <p className="text-sm text-ink-2 [overflow-wrap:anywhere]">
                {[p.fields.color, p.fields.material].filter(Boolean).join(" · ")}
              </p>
              <p className="mt-1 text-sm text-muted">
                {p.date && new Date(p.date).toLocaleDateString("ru-RU") + " · "}{p.price} BYN
              </p>
            </article>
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
            <ButtonLink className="w-full" href="/purchases#wardrobe">К гардеробу</ButtonLink>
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
