"use client";

import { track } from "@/lib/analytics";
import { specializations } from "@/lib/public-name";

import clsx from "clsx";
import Link from "next/link";
import { AvatarCropper } from "./avatar-cropper";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { api, ApiError, type PhotoUrls } from "@/lib/api";
import type { Me } from "@/lib/types";
import { uploadPhoto } from "@/lib/upload";
import { useToast } from "./toast";
import { Badge, BrandSeal, Button, ButtonLink, Chip, Field, Input, Spinner, Textarea } from "./ui";

export interface ApplicationDocument {
  id: string;
  originalName: string;
  mime: string;
  size: number;
  createdAt?: string;
}

export interface BrandApplication {
  id: string;
  /** BRAND: the «Бренд» status; CATALOG: a seller of others' original items asks for the main catalogue. */
  kind: "BRAND" | "CATALOG";
  brandName: string;
  shopSpecialization?: string | null;
  legalForm: LegalForm;
  legalName: string | null;
  unp: string | null;
  contactName: string;
  email: string | null;
  phone: string | null;
  telegram: string | null;
  links: string[];
  description: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  adminNote: string | null;
  logoMediaId?: string | null;
  logo?: PhotoUrls | null;
  documents?: ApplicationDocument[];
  createdAt: string;
  reviewedAt: string | null;
}

export type LegalForm = "IP" | "LLC" | "SELF_EMPLOYED" | "PERSON";
export const LEGAL_FORM_LABEL: Record<LegalForm, string> = {
  IP: "ИП",
  LLC: "Организация (ООО, ЧУП…)",
  SELF_EMPLOYED: "Самозанятый / ремесленник",
  PERSON: "Пока без регистрации",
};

type Kind = BrandApplication["kind"];
interface Mine {
  brand: { name: string; since: string } | null;
  catalog: { since: string } | null;
  /** The profile photo offered as the default logo. */
  avatarId: string | null;
  application: BrandApplication | null;
}

const KINDS: Array<{ kind: Kind; seal: string; title: string; who: string }> = [
  { kind: "BRAND", seal: "銘", title: "Бренд", who: "Шьёте или производите под своим именем" },
  { kind: "CATALOG", seal: "正", title: "Магазин", who: "Регулярно продаёте новые оригинальные вещи, винтаж или секонд-хенд" },
];

const date = (s: string) => new Date(s).toLocaleDateString("ru-RU", { day: "numeric", month: "long" });

/** Как сервер (brands/brand-applications.ts): максимум 3 документа, до 10 МБ каждый, PDF/JPG/PNG. */
const MAX_DOCUMENTS = 3;
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const DOC_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const LOGO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const formatSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} МБ` : `${Math.max(1, Math.round(bytes / 1024))} КБ`);
const docAllowed = (f: File) =>
  DOC_TYPES.includes(f.type) || (!f.type && /\.(pdf|jpe?g|png)$/i.test(f.name));

// Клиентская проверка формата — сервер повторяет её своими правилами (brands/brand-applications.ts).
/** Доменная ссылка: instagram.com/..., t.me/... , https://site.by —_scheme необязателен, «просто текст» — нет. */
const LINK_RE = /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i;
/** Простая почта: слово@слово.точка. */
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const phoneDigits = (s: string) => s.replace(/\D/g, "");

/**
 * The brand's form (/sellers/apply), for a signed-in account: who they are, the name, the social network or site the
 * admin checks them by, an email for the answer, a few words about them and, if they have them, the legal details.
 * Above it, where the last application stands. The admin reviews it in /admin/brands (server: brand-applications.ts).
 */
export function BrandApplicationPage({ me, initialKind }: { me: Me; initialKind: Kind }) {
  const { data, mutate } = useSWR<Mine>("/brand-application");
  const [retry, setRetry] = useState<{ id: string; files: File[] } | null>(null);
  const [again, setAgain] = useState(false);

  if (!data) {
    return (
      <div className="flex justify-center py-16 text-muted">
        <Spinner />
      </div>
    );
  }
  const a = data.application;

  if (data.brand) {
    return (
      <Card tone="ok">
        <div className="flex items-center gap-4">
          <BrandSeal />
          <div>
            <p className="text-lg font-semibold">«{data.brand.name}» — бренд на ichiba</p>
            <p className="mt-1 text-[15px] text-ink-2">Бренд подтверждён с {date(data.brand.since)}.</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <ButtonLink href="/sell">Выставить вещь</ButtonLink>
          <ButtonLink href="/sales" variant="secondary">
            Продажи и статистика
          </ButtonLink>
          <ButtonLink href="/settings" variant="secondary">
            Настройки
          </ButtonLink>
          <ButtonLink href={`/u/${me.username}`} variant="secondary">
            Мой профиль
          </ButtonLink>
        </div>
      </Card>
    );
  }

  if (a?.status === "PENDING") {
    return (
      <div className="flex flex-col gap-6">
        <Card tone="ai">
          <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            Анкета «{a.brandName}» <Badge tone="ai">на проверке</Badge>
          </p>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
            Отправлена {date(a.createdAt)}. Обычно отвечаем за пару дней — ответ придёт на {a.email ?? "почту"} и в уведомления на сайте.
            Пока идёт проверка, можно добавить документы. Остальные поля уже нельзя менять.
          </p>
        </Card>
        <Card tone="ai">
          <ApplicationDetails a={a} />
        </Card>
        <PendingDocuments key={a.id} application={a} initial={retry?.id === a.id ? retry.files : []} refresh={() => mutate()} />
      </div>
    );
  }

  // A shop already in the catalogue may still ask for the «Бренд» seal; a declined one sees why and writes again.
  const catalogOnly = !!data.catalog && !again;
  if (catalogOnly) {
    return (
      <Card tone="ok">
        <p className="text-lg font-semibold">Ваш магазин в основном каталоге</p>
        <p className="mt-1 text-[15px] text-ink-2">Ваши вещи в каталоге с {date(data.catalog!.since)}.</p>
        <Button variant="secondary" className="mt-4" onClick={() => setAgain(true)}>
          Анкета на статус бренда
        </Button>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {a?.status === "REJECTED" && (
        <Card tone="warn">
          <p className="text-lg font-semibold">Анкету «{a.brandName}» пока не одобрили</p>
          {a.adminNote && <p className="mt-1 text-[15px] text-ink-2">Причина: {a.adminNote}</p>}
          <p className="mt-1 text-sm text-ink-2">Поправьте анкету ниже и отправьте снова.</p>
          <Button variant="secondary" className="mt-4" onClick={() => setAgain(true)}>
            Подать заново
          </Button>
        </Card>
      )}
      {(a?.status !== "REJECTED" || again) && (
        <Form
          me={me}
          previous={a}
          defaultLogoId={data.avatarId}
          initialKind={data.catalog ? "BRAND" : initialKind}
          lockKind={!!data.catalog}
          onSent={(id, files) => { setRetry({ id, files }); void mutate(); }}
        />
      )}
    </div>
  );
}

function Card({ tone, children }: { tone: "ok" | "ai" | "warn"; children: React.ReactNode }) {
  return <div className={clsx("rounded-[28px] p-6 md:p-7", tone === "ok" ? "bg-ok-soft" : tone === "ai" ? "bg-ai-soft" : "bg-warn-soft")}>{children}</div>;
}

/** The application as it was sent: shown read-only while it is being reviewed. */
function ApplicationDetails({ a }: { a: BrandApplication }) {
  const shop = a.kind === "CATALOG";
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2 text-[15px]">
        <dt className="text-muted">Заявка</dt>
        <dd>{shop ? "Магазин" : "Бренд"} · «{a.brandName}»{shop && a.shopSpecialization && " · " + specializations[a.shopSpecialization]}</dd>
        <dt className="text-muted">Контакт</dt>
        <dd>{[a.contactName, a.email, a.phone, a.telegram].filter(Boolean).join(" · ")}</dd>
        {a.links.length > 0 && (
          <>
            <dt className="text-muted">Ссылки</dt>
            <dd className="flex flex-col">
              {a.links.map((u) => (
                <a key={u} href={/^https?:\/\//.test(u) ? u : `https://${u}`} target="_blank" rel="noreferrer noopener" className="truncate underline underline-offset-4">
                  {u}
                </a>
              ))}
            </dd>
          </>
        )}
        <dt className="text-muted">О себе</dt>
        <dd className="whitespace-pre-line">{a.description}</dd>
      </dl>
      {a.logo?.m && (
        <div>
          <p className="text-sm text-muted">Логотип</p>
          <img src={a.logo.m} alt={`Логотип «${a.brandName}»`} className="mt-2 size-20 rounded-2xl object-cover" />
        </div>
      )}
      {!!a.documents?.length && (
        <div>
          <p className="text-sm text-muted">Документы</p>
          <ul className="mt-2 flex flex-col gap-1 text-[15px]">
            {a.documents.map((d) => (
              <li key={d.id}>
                {d.originalName} <span className="text-muted">· {formatSize(d.size)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

async function sendDocuments(id: string, files: File[]) {
  const failed: File[] = [];
  const errors: string[] = [];
  for (const file of files) {
    const form = new FormData();
    form.append("file", file);
    try {
      await api(`/brand-application/documents?applicationId=${encodeURIComponent(id)}`, { body: form });
    } catch (e) {
      failed.push(file);
      const reason = e instanceof ApiError ? (e.status === 413 ? "Документ больше 10 МБ" : e.message) : "Ошибка загрузки";
      errors.push(`«${file.name}»: ${reason}`);
    }
  }
  return { failed, errors };
}

function DocumentPicker({ docs, setDocs, busy, saved = [] }: {
  docs: File[];
  setDocs: (files: File[]) => void;
  busy: boolean;
  saved?: ApplicationDocument[];
}) {
  const [docError, setDocError] = useState<string | null>(null);
  const addDocs = (list: FileList | null) => {
    if (!list?.length) return;
    setDocError(null);
    const next = [...docs];
    let error: string | null = null;
    for (const f of Array.from(list)) {
      if (next.some((d) => d.name === f.name && d.size === f.size) ||
          saved.some((d) => d.originalName === f.name && d.size === f.size)) {
        error = `«${f.name}» уже добавлен`;
        continue;
      }
      if (!f.size) {
        error = `«${f.name}» — пустой файл`;
        continue;
      }
      if (saved.length + next.length >= MAX_DOCUMENTS) {
        error = `Не больше ${MAX_DOCUMENTS} документов`;
        break;
      }
      if (!docAllowed(f)) {
        error = `«${f.name}» — нужен PDF, JPG или PNG`;
        continue;
      }
      if (f.size > MAX_DOCUMENT_BYTES) {
        error = `«${f.name}» больше 10 МБ`;
        continue;
      }
      next.push(f);
    }
    setDocs(next);
    setDocError(error);
  };


  return (
      <div className="min-w-0">
        <p className="text-sm font-medium">Документы <span className="font-normal text-muted">· необязательно</span></p>
        <p className="mt-1 text-xs text-ink-2">
          До {MAX_DOCUMENTS} файлов PDF, JPG или PNG по 10 МБ.
        </p>
        <div className="mt-3 flex flex-col gap-2 empty:hidden">
          {docs.map((f, i) => (
            <div key={`${f.name}-${f.size}-${i}`} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2 text-sm">
              <span className="min-w-0 truncate">
                {f.name} <span className="text-muted">· {formatSize(f.size)}</span>
              </span>
              <Button type="button" variant="ghost" aria-label={`Убрать ${f.name}`} disabled={busy} onClick={() => { setDocError(null); setDocs(docs.filter((_, j) => j !== i)); }}>
                ✕
              </Button>
            </div>
          ))}
        </div>
        {docError && <p className="mt-2 text-sm text-danger">{docError}</p>}
        {saved.length + docs.length < MAX_DOCUMENTS && (
          <label className="mt-2 inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm font-medium text-indigo hover:underline focus-within:underline">
            <span aria-hidden>+</span>
            Добавить документ
            <input
              type="file"
              aria-label="Добавить документ"
              accept="application/pdf,image/jpeg,image/png"
              disabled={busy}
              multiple
              className="sr-only"
              onChange={(e) => {
                addDocs(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
  );
}

function PendingDocuments({ application, initial, refresh }: {
  application: BrandApplication;
  initial: File[];
  refresh: () => Promise<unknown>;
}) {
  const [docs, setDocs] = useState(initial);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const saved = application.documents ?? [];
  if (saved.length >= MAX_DOCUMENTS) return null;
  const upload = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const { failed, errors } = await sendDocuments(application.id, docs);
      setDocs(failed);
      if (errors.length) toast(errors.join(" "), { tone: "error" });
      else toast("Документы прикреплены");
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <DocumentPicker docs={docs} setDocs={setDocs} busy={busy} saved={saved} />
      {!!docs.length && <Button loading={busy} onClick={upload}>Прикрепить к анкете</Button>}
    </div>
  );
}

function Form({
  me,
  previous,
  defaultLogoId,
  initialKind,
  lockKind,
  onSent,
}: {
  me: Me;
  previous: BrandApplication | null;
  defaultLogoId: string | null;
  initialKind: Kind;
  lockKind: boolean;
  onSent: (id: string, files: File[]) => void;
}) {
  const toast = useToast();
  // Priority: the previous application > the profile > empty. Everything stays editable.
  const [v, setV] = useState(() => ({
    kind: lockKind ? ("BRAND" as Kind) : (previous?.kind ?? initialKind),
    shopSpecialization: previous?.shopSpecialization ?? "",
    brandName: previous?.brandName ?? (me.brandName?.trim() || me.username) ?? "",
    links: previous?.links.length ? previous.links : [""],
    email: previous?.email ?? me.notifyEmail ?? me.email ?? "",
    contactName: previous?.contactName ?? (me.authorName?.trim() || me.username) ?? "",
    phone: previous?.phone ?? me.phone ?? "",
    telegram: previous?.telegram ?? "",
    description: previous?.description ?? me.bio ?? "",
    legalForm: previous?.legalForm ?? ("PERSON" as LegalForm),
    legalName: previous?.legalName ?? "",
    unp: previous?.unp ?? "",
  }));
  const [legal, setLegal] = useState(!!previous && previous.legalForm !== "PERSON");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState<{ id: string; url: string } | null>(() => {
    if (previous?.logoMediaId) return { id: previous.logoMediaId, url: previous.logo?.m ?? "" };
    if (defaultLogoId && me.avatar) return { id: defaultLogoId, url: me.avatar.m };
    return null;
  });
  const [crop, setCrop] = useState<string | null>(null);
  useEffect(() => () => { if (crop) URL.revokeObjectURL(crop); }, [crop]);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [docs, setDocs] = useState<File[]>([]);

  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const shop = v.kind === "CATALOG";
  useEffect(() => { track("seller_form_open", {kind: v.kind}); }, [v.kind]);
  const needsUnp = v.legalForm === "IP" || v.legalForm === "LLC";
  const setLink = (i: number, value: string) => set({ links: v.links.map((l, j) => (j === i ? value : l)) });

  /** Логотип: загрузка через обычный media-флоу (POST /media?for=avatar), в заявку идёт его id. */
  const pickLogo = (file: File | undefined) => {
    if (!file || busy || logoBusy) return;
    setLogoError(null);
    if (!file.size || !LOGO_TYPES.includes(file.type)) {
      setLogoError("Логотип — JPG, PNG или WebP");
      return;
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      setLogoError("Логотип больше 10 МБ");
      return;
    }
    setCrop(URL.createObjectURL(file));
  };
  const uploadLogo = async (file: File) => {
    setCrop(null);
    setLogoBusy(true);
    try {
      const photo = await uploadPhoto(file, undefined, undefined, "avatar");
      setLogo({ id: photo.id, url: photo.urls.m });
    } catch (e) {
      setLogoError(e instanceof ApiError ? e.message : "Логотип не загрузился. Повторите");
    } finally {
      setLogoBusy(false);
    }
  };

  /** Формат полей проверяем сразу на клиенте: ссылки как адреса, почта с @ и точкой, телефон по числу цифр. */
  const validate = () => {
    const e: Record<string, string> = {};
    const links = v.links.map((l) => l.trim()).filter(Boolean);
    if (v.brandName.trim().length < 2) e.brandName = "Название — минимум 2 символа";
    if (v.contactName.trim().length < 2) e.contactName = "Имя — минимум 2 символа";
    if (v.description.trim().length < 20) e.description = "Расскажите о себе подробнее — минимум 20 символов";
    if (!links.length) e.links = "Укажите соцсеть или сайт — по ним мы проверяем бренд";
    else if (links.some((l) => !LINK_RE.test(l))) e.links = "Проверьте ссылки — нужен адрес сайта или соцсети, например instagram.com/brand";
    if (!EMAIL_RE.test(v.email.trim())) e.email = "Проверьте почту — на неё придёт ответ";
    if (v.phone.trim()) {
      const d = phoneDigits(v.phone);
      if (d.length < 7 || d.length > 15) e.phone = `Телефон — от 7 до 15 цифр (сейчас ${d.length})`;
    }
    if (v.telegram.trim() && !/^@?[\w]{3,32}$/.test(v.telegram.trim())) e.telegram = "Ник в Telegram — от 3 до 32 символов: буквы, цифры, _";
    return e;
  };

  const submit = async () => {
    if (busy || logoBusy) return;
    setErrors({});
    const local = validate();
    if (Object.keys(local).length) {
      setErrors(local);
      toast("Проверьте отмеченные поля", { tone: "error" });
      return;
    }
    setBusy(true);
    try {
      const created = await api<{ id: string }>("/brand-application", {
        body: { ...v, shopSpecialization: shop && v.shopSpecialization ? v.shopSpecialization : null, telegram: v.telegram ? "@" + v.telegram.replace(/^@+/, "") : "", links: v.links.map((l) => l.trim()).filter(Boolean), logoMediaId: logo?.id ?? null },
      });
      const { failed, errors } = await sendDocuments(created.id, docs);
      if (errors.length) toast(`Анкета отправлена. Повторите загрузку в анкете. ${errors.join(" ")}`, { tone: "error" });
      else toast(docs.length ? "Анкета и документы отправлены — ответ придёт на почту" : "Анкета отправлена — ответ придёт на почту");
      window.scrollTo({ top: 0, behavior: "smooth" });
      track("seller_application_sent", {kind: v.kind, specialization: shop ? v.shopSpecialization || "GENERAL" : "BRAND"});
      onSent(created.id, failed);
    } catch (e) {
      if (e instanceof ApiError) {
        // Zod reports a bad link as links.0 — shown under the links block.
        const fields = Object.fromEntries(Object.entries(e.fields).map(([k, m]) => [k.startsWith("links") ? "links" : k, m]));
        setErrors(fields);
        if (fields.unp || fields.legalName) setLegal(true);
        if (fields.logo) setLogoError(fields.logo);
        toast(Object.keys(fields).length ? "Проверьте отмеченные поля" : e.message, { tone: "error" });
      } else toast("Не удалось отправить анкету", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
    {crop && <AvatarCropper key={crop} src={crop} open onClose={() => setCrop(null)} onSave={uploadLogo} />}
    <form
      className="flex flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {!lockKind && (
        <fieldset className="min-w-0">
          <legend className="mb-3 text-sm font-medium text-ink-2">Кто вы</legend>
          <div role="radiogroup" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {KINDS.map((k) => (
              <button
                key={k.kind}
                type="button"
                role="radio"
                aria-checked={v.kind === k.kind}
                onClick={() => set({ kind: k.kind })}
                className={clsx(
                  "flex items-start gap-4 rounded-2xl p-4 text-left transition-shadow",
                  v.kind === k.kind ? "bg-paper shadow-[inset_0_0_0_2px_var(--ink)]" : "bg-paper shadow-[inset_0_0_0_1px_var(--line-strong)] hover:shadow-[inset_0_0_0_1px_var(--ink)]",
                )}
              >
                <span aria-hidden className="font-brush text-3xl leading-none text-shu">
                  {k.seal}
                </span>
                <span>
                  <span className="block font-semibold">{k.title}</span>
                  <span className="mt-0.5 block text-sm text-ink-2">{k.who}</span>
                </span>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {shop && (<Field label="Специализация" htmlFor="ba-specialty">
                <select id="ba-specialty" className="w-full rounded-xl border border-line-strong bg-paper px-3 py-3 text-base text-ink" value={v.shopSpecialization} onChange={e => set({ shopSpecialization: e.target.value })}>
                  <option value="">Магазин</option>
                  {Object.entries(specializations).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </Field>)}
      <Field label={shop ? "Название магазина" : "Название бренда"} required htmlFor="ba-name" error={errors.brandName}>
        <Input id="ba-name" value={v.brandName} onChange={(e) => set({ brandName: e.target.value })} error={errors.brandName} placeholder={shop ? "Например, ne net store" : "Например, MIRARWEAR"} maxLength={60} />
      </Field>

      <div>
        <p className="text-sm font-medium text-ink-2">Логотип бренда</p>
        <div className="mt-2 grid grid-cols-[5rem_minmax(0,11rem)] items-center gap-4">
          {logo?.url ? (
            <img src={logo.url} alt="Логотип бренда" className="size-20 rounded-full object-cover shadow-[inset_0_0_0_1px_var(--line)]" />
          ) : (
            <span className="grid size-20 place-items-center rounded-full bg-surface text-xs text-muted shadow-[inset_0_0_0_1px_var(--line)]">нет</span>
          )}
          <div className="flex flex-col gap-1.5">
            <label className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-indigo bg-indigo px-2 py-2 text-center text-sm font-medium text-white hover:brightness-110 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-indigo">
              {logo ? "Сменить логотип" : "Загрузить логотип"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={logoBusy || busy}
                onChange={(e) => {
                  void pickLogo(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {logoBusy && <span className="text-sm text-muted">Загружаем…</span>}
            {logo && !logoBusy && !busy && (
              <button type="button" onClick={() => setLogo(null)} className="min-h-10 rounded-xl border border-line-strong px-2 py-2 text-sm font-medium text-danger hover:border-danger">
                Убрать логотип
              </button>
            )}
          </div>
        </div>
        {logoError && <p className="mt-2 text-sm text-danger">{logoError}</p>}
      </div>

      {/* The one thing that must be there: the admin opens these to see the brand is real. */}
      <div className="rounded-2xl bg-surface p-4 md:p-5">
        <p className="font-semibold">
          Соцсеть или сайт <span className="text-danger">★</span>
        </p>
        <div className="mt-3 flex flex-col gap-2">
          {v.links.map((l, i) => (
            <div key={i} className="flex gap-2">
              <Input
                aria-label={`Ссылка ${i + 1}`}
                value={l}
                onChange={(e) => setLink(i, e.target.value)}
                placeholder={i === 0 ? "instagram.com/вашбренд" : "t.me/канал или сайт"}
                inputMode="url"
                autoCapitalize="off"
                error={i === 0 ? errors.links : undefined}
                className="flex-1"
              />
              {v.links.length > 1 && (
                <Button type="button" variant="ghost" aria-label="Убрать ссылку" onClick={() => set({ links: v.links.filter((_, j) => j !== i) })}>
                  ✕
                </Button>
              )}
            </div>
          ))}
        </div>
        {errors.links && <p className="mt-2 text-sm text-danger">{errors.links}</p>}
        {v.links.length < 5 && (
          <button type="button" onClick={() => set({ links: [...v.links, ""] })} className="mt-3 text-sm font-medium text-indigo hover:underline">
            + ещё ссылка
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <Field label="Почта для ответа" required htmlFor="ba-email" error={errors.email} hint="Сюда придёт решение по анкете">
          <Input id="ba-email" type="email" autoComplete="email" value={v.email} onChange={(e) => set({ email: e.target.value })} error={errors.email} />
        </Field>
        <Field label="Контактное лицо" required htmlFor="ba-contact" error={errors.contactName}>
          <Input id="ba-contact" autoComplete="name" value={v.contactName} onChange={(e) => set({ contactName: e.target.value })} error={errors.contactName} placeholder="Как к вам обращаться" />
        </Field>
        <Field label="Телефон" htmlFor="ba-phone" error={errors.phone}>
          <Input id="ba-phone" type="tel" autoComplete="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} error={errors.phone} placeholder="+375…" />
        </Field>
        <Field label="Telegram" htmlFor="ba-tg" error={errors.telegram}>
          <Input id="ba-tg" value={v.telegram ? "@" + v.telegram.replace(/^@+/, "") : ""} onChange={(e) => set({ telegram: e.target.value.trim().replace(/^@+/, "") })} error={errors.telegram} placeholder="@ник" autoCapitalize="off" />
        </Field>
      </div>

      <Field
        label={shop ? "О магазине" : "О бренде"}
        required
        htmlFor="ba-about"
        error={errors.description}
        hint={shop ? "Какие марки продаёте, откуда товар и чем подтверждаете оригинальность" : "Что шьёте или производите, с какого года, где"}
      >
        <Textarea id="ba-about" rows={4} value={v.description} onChange={(e) => set({ description: e.target.value })} error={errors.description} maxLength={2000} />
      </Field>

      <div>
        <button type="button" aria-expanded={legal} onClick={() => setLegal((x) => !x)} className="text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink">
          {legal ? "Скрыть юридические данные" : "Юридические данные и документы"}
        </button>
        {legal && (
          <div className="mt-4 flex flex-col gap-5">
            <div className="flex flex-wrap gap-2">
              {(Object.keys(LEGAL_FORM_LABEL) as LegalForm[]).map((f) => (
                <Chip key={f} active={v.legalForm === f} onClick={() => set({ legalForm: f })}>
                  {LEGAL_FORM_LABEL[f]}
                </Chip>
              ))}
            </div>
            {v.legalForm !== "PERSON" && (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <Field label="ФИО ИП или название организации" htmlFor="ba-legal" error={errors.legalName}>
                  <Input id="ba-legal" value={v.legalName} onChange={(e) => set({ legalName: e.target.value })} error={errors.legalName} />
                </Field>
                <Field label="УНП" required={needsUnp} htmlFor="ba-unp" error={errors.unp}>
                  <Input id="ba-unp" inputMode="numeric" value={v.unp} onChange={(e) => set({ unp: e.target.value.replace(/\D/g, "").slice(0, 9) })} error={errors.unp} placeholder="9 цифр" />
                </Field>
              </div>
            )}
            <DocumentPicker docs={docs} setDocs={setDocs} busy={busy} />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-2">
          Проверим за пару дней. {!shop && "После одобрения на профиле и вещах появится печать «Бренд»."} {!shop && logo && "Логотип станет фото профиля."}{" "}
          <Link href="/rules" className="underline underline-offset-4">
            Правила
          </Link>
        </p>
        <Button type="submit" size="lg" disabled={logoBusy} loading={busy} className="shrink-0">
          Отправить анкету
        </Button>
      </div>
    </form>
    </>
  );
}
