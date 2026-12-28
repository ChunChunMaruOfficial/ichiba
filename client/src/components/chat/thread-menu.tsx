"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { api, ApiError } from "@/lib/api";
import type { ThreadSummary } from "@/lib/types";
import { useDialog } from "../dialog";
import { useSession } from "../session";
import { useToast } from "../toast";
import { IconMore } from "../ui";
import { IconEdit, IconPushpin, IconTrash, IconUnpin } from "./icons";
import { MessageMenu, type MenuAnchor } from "./message-menu";

export function ThreadMenu({ thread: t, onDeleted }: { thread: ThreadSummary; onDeleted?: () => void }) {
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, prompt } = useDialog();
  const { mutate } = useSWRConfig();
  const { refresh } = useSession();
  const router = useRouter();
  const toast = useToast();
  const path = "/threads/" + t.id;
  const name = "@" + t.counterpart.username;

  async function run(action: "pin" | "title" | "block" | "delete") {
    if (busy) return;
    setBusy(true);
    try {
      if (action === "delete") {
        if (!await confirm({ title: "Удалить переписку?", message: "История исчезнет только у вас. У собеседника она останется. Сделка сохранится.", confirmLabel: "Удалить у себя", danger: true })) return;
        await api(path, { method: "DELETE" });
        try { localStorage.removeItem("ichiba:chat-draft:" + t.id); } catch { /* Storage may be disabled. */ }
        if (onDeleted) onDeleted();
        else router.replace("/messages");
        void mutate(path, undefined, { revalidate: false });
        void mutate("/threads");
        void refresh();
        toast("Переписка удалена у вас");
        return;
      }
      let body: { pinned: boolean } | { title: string } | { blocked: boolean };
      if (action === "title") {
        const title = await prompt({
          title: "Название чата", label: "До 60 символов", initial: t.title ?? "", placeholder: name,
          message: "Это название видите только вы. Оставьте поле пустым, чтобы вернуть ник.", confirmLabel: "Сохранить",
        });
        if (title === null) return;
        body = { title };
      } else if (action === "block") {
        if (!t.blocked && !await confirm({
          title: "Заблокировать " + name + "?",
          message: "Вы не сможете писать друг другу во всех чатах. История и действия по заказам останутся доступны.",
          confirmLabel: "Заблокировать", danger: true,
        })) return;
        body = { blocked: !t.blocked };
      } else body = { pinned: !t.pinned };
      await api(path + "/preferences", { method: "PUT", body });
      void mutate(path);
      void mutate("/threads");
      toast(action === "title" ? "Название сохранено" : action === "pin" ? (t.pinned ? "Чат откреплён" : "Чат закреплён") : (t.blocked ? "Собеседник разблокирован" : "Собеседник заблокирован"));
    } catch (e) {
      toast(e instanceof ApiError ? (e.fields.title ?? e.message) : "Не удалось изменить переписку", { tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" aria-label="Меню переписки" aria-haspopup="menu" aria-expanded={!!anchor} disabled={busy}
        className="grid size-10 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-ink/5 aria-expanded:bg-ink/5"
        onClick={(e) => setAnchor({ rect: e.currentTarget.getBoundingClientRect(), touch: matchMedia("(pointer: coarse)").matches })}>
        <IconMore className="size-6" />
      </button>
      <MessageMenu label="Меню переписки" anchor={anchor} onClose={() => setAnchor(null)} actions={[
        { key: "pin", label: t.pinned ? "Открепить чат" : "Закрепить чат", icon: t.pinned ? <IconUnpin /> : <IconPushpin />, onSelect: () => void run("pin") },
        { key: "title", label: "Переименовать у себя", icon: <IconEdit />, onSelect: () => void run("title") },
        { key: "block", label: t.blocked ? "Разблокировать" : "Заблокировать", danger: !t.blocked, onSelect: () => void run("block"),
          icon: <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="12" cy="12" r="9" /><path d="m6 6 12 12" /></svg> },
        { key: "delete", label: "Удалить переписку", icon: <IconTrash />, danger: true, onSelect: () => void run("delete") },
      ]} />
    </>
  );
}

export function BlockedNotice({ thread }: { thread: ThreadSummary }) {
  return <p className="border-t border-line px-4 py-4 text-center text-sm text-muted">
    {thread.blocked ? "Вы заблокировали собеседника. Разблокировать его можно в меню переписки." : "Обмен сообщениями недоступен"}
  </p>;
}
