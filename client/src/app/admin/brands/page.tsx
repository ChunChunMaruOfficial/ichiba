"use client";
import { shopLabel } from "@/lib/public-name";

import Link from "next/link";
import useSWR from "swr";
import { useState } from "react";
import { LEGAL_FORM_LABEL, type BrandApplication } from "@/components/brand-application";
import { useDialog } from "@/components/dialog";
import { useToast } from "@/components/toast";
import { HeadingAction, Badge, Button, Chip, EmptyState, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";

type Row = BrandApplication & {
  user: { id: string; username: string; email: string | null; createdAt: string; brandVerifiedAt: string | null; catalogApprovedAt: string | null; _count: { listings: number } };
};

const formatSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} МБ` : `${Math.max(1, Math.round(bytes / 1024))} КБ`);

const TABS = [
  ["PENDING", "Новые"],
  ["APPROVED", "Одобренные"],
  ["REJECTED", "Отклонённые"],
  ["all", "Все"],
] as const;

const date = (s: string) => new Date(s).toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });

/**
 * Brand and shop forms from /sellers/apply: who asked, their links and contacts; approve or decline with a reason.
 * The answer goes to the site's notifications and to the email given in the form.
 */
export default function AdminBrandsPage() {
  const names = useSWR<Array<{id:string; username:string; shopDisplayName:string|null; pendingShopName:string}>>("/admin/brand-applications/shop-names");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("PENDING");
  const { data, mutate } = useSWR<{ items: Row[] }>(`/admin/brand-applications?status=${tab}`);
  const { prompt, confirm } = useDialog();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (r: Row, approve: boolean) => {
    const catalog = r.kind === "CATALOG";
    let note: string | null = null;
    let brandName: string | undefined;
    if (approve && !catalog) {
      // The brand's public name can be corrected here, like in the Telegram admin (brands.ts).
      const name = await prompt({
        title: `Дать статус бренда «${r.brandName}»?`,
        message: `@${r.user.username} получит печать «Бренд», новые вещи встанут в основной каталог. Ответ уйдёт на ${r.email ?? "почту из анкеты"}.`,
        label: "Название бренда на площадке",
        initial: r.brandName,
        placeholder: "Название бренда",
        confirmLabel: "Одобрить",
      });
      if (name === null || !name.trim()) return;
      brandName = name.trim();
    } else if (approve) {
      const ok = await confirm({
        title: `Допустить @${r.user.username} в основной каталог?`,
        message: `Вещи этого продавца попадут в основной каталог. Проверьте происхождение товаров. Ответ уйдёт на ${r.email ?? "почту из анкеты"}.`,
        confirmLabel: "Допустить",
      });
      if (!ok) return;
    } else {
      note = await prompt({ title: `Отклонить «${r.brandName}»?`, label: "Причина — её увидят в уведомлениях и в письме", multiline: true, confirmLabel: "Отклонить", danger: true });
      if (!note) return;
    }
    setBusy(r.id);
    try {
      await api(`/admin/brand-applications/${r.id}/${approve ? "approve" : "reject"}`, {
        body: approve ? { note: null, ...(brandName ? { brandName } : {}) } : { note },
      });
      toast(approve ? (catalog ? "Продавец допущен в каталог" : "Статус бренда выдан") : "Заявка отклонена");
      await mutate();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Не удалось", { tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full min-w-0 items-center justify-between gap-2">
          <h1 className="text-xl font-bold sm:text-2xl">Заявки брендов и продавцов</h1>
          <HeadingAction href="/admin/brands/activity" label="Активность брендов" icon="stats" />
        </div>
        <div className="flex flex-wrap gap-2">
          {TABS.map(([k, l]) => (
            <Chip key={k} active={tab === k} onClick={() => setTab(k)}>
              {l}
            </Chip>
          ))}
        </div>
      </div>
      {tab === "PENDING" && names.data?.map(row => (
        <div key={row.id} className="flex flex-wrap items-center gap-3 border-b border-line pb-3">
          <span className="grow break-words">@{row.username} · {row.shopDisplayName || "Магазин"} → <b>{row.pendingShopName}</b></span>
          {[true,false].map(approve => (
            <Button key={String(approve)} size="sm" variant={approve ? "primary" : "secondary"} disabled={!!busy} onClick={async () => {
              if (!await confirm({title:(approve ? "Одобрить" : "Отклонить")+" название «"+row.pendingShopName+"»?",confirmLabel:approve?"Одобрить":"Отклонить"})) return;
              setBusy(row.id);
              try {
                await api("/admin/brand-applications/shop-names/"+row.id, {method:"POST",body:{name:row.pendingShopName,approve}});
              } catch (e) {toast(e instanceof ApiError ? e.message : "Не удалось сохранить решение");}
              finally {setBusy(null); void names.mutate();}
            }}>{approve ? "Одобрить" : "Отклонить"}</Button>
          ))}
        </div>
      ))}
      {!data ? (
        <Spinner className="text-muted" />
      ) : data.items.length === 0 && !(tab === "PENDING" && names.data?.length) ? (
        <EmptyState title={tab === "PENDING" ? "Новых заявок нет" : "Пусто"} />
      ) : (
        <ul className="flex flex-col gap-4">
          {data.items.map((r) => (
            <li key={r.id} className="rounded-2xl bg-surface p-5 shadow-[var(--shadow-paper)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-semibold">
                    {r.brandName}{" "}
                    {r.kind === "CATALOG" && <Badge tone="muted">{shopLabel(r.shopSpecialization)}</Badge>}{" "}
                    {r.status === "PENDING" ? <Badge tone="warn">новая</Badge> : r.status === "APPROVED" ? <Badge tone="ok">одобрена</Badge> : <Badge tone="danger">отклонена</Badge>}
                  </p>
                  <p className="text-sm text-ink-2">
                    <Link href={`/u/${r.user.username}`} className="font-medium text-ink underline underline-offset-4">
                      @{r.user.username}
                    </Link>{" "}
                    · {r.user._count.listings} вещей в продаже · на ichiba с {date(r.user.createdAt)} · заявка {date(r.createdAt)}
                  </p>
                </div>
                {r.status === "PENDING" && (
                  <div className="flex gap-2">
                    <Button size="sm" loading={busy === r.id} onClick={() => act(r, true)}>
                      Одобрить
                    </Button>
                    <Button size="sm" variant="secondary" disabled={busy === r.id} onClick={() => act(r, false)}>
                      Отклонить
                    </Button>
                  </div>
                )}
              </div>
              <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">
                <dt className="text-muted">Форма</dt>
                <dd>
                  {LEGAL_FORM_LABEL[r.legalForm]}
                  {r.legalName && ` · ${r.legalName}`}
                  {r.unp && ` · УНП ${r.unp}`}
                </dd>
                <dt className="text-muted">Контакт</dt>
                <dd>{[r.contactName, r.email, r.phone, r.telegram].filter(Boolean).join(" · ")}</dd>
                {r.logo?.m && (
                  <>
                    <dt className="text-muted">Логотип</dt>
                    <dd>
                      <img src={r.logo.m} alt={`Логотип «${r.brandName}»`} className="size-20 rounded-2xl object-cover" />
                    </dd>
                  </>
                )}
                {!!r.documents?.length && (
                  <>
                    <dt className="text-muted">Документы</dt>
                    <dd className="flex flex-col gap-1">
                      {r.documents.map((d) => (
                        <a
                          key={d.id}
                          href={`/api/admin/brand-applications/${r.id}/documents/${d.id}`}
                          className="truncate underline underline-offset-4"
                        >
                          {d.originalName} <span className="text-muted">· {formatSize(d.size)}</span>
                        </a>
                      ))}
                    </dd>
                  </>
                )}
                {r.links.length > 0 && (
                  <>
                    <dt className="text-muted">Ссылки</dt>
                    <dd className="flex flex-col">
                      {r.links.map((u) => (
                        <a key={u} href={/^https?:\/\//.test(u) ? u : `https://${u}`} target="_blank" rel="noreferrer noopener" className="truncate underline underline-offset-4">
                          {u}
                        </a>
                      ))}
                    </dd>
                  </>
                )}
                {r.adminNote && (
                  <>
                    <dt className="text-muted">Комментарий</dt>
                    <dd>{r.adminNote}</dd>
                  </>
                )}
              </dl>
              <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed">{r.description}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
