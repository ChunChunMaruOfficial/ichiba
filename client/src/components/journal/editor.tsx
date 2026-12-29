"use client";

import { FloatingTextarea, FloatingInput } from "@/components/floating-field";
import { AvatarCropper } from "@/components/avatar-cropper";
import clsx from "clsx";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Byline } from "@/components/journal/author-card";
import { MdPreview } from "@/components/journal/md-preview";
import { RequireAuth } from "@/components/require-auth";
import { useSession } from "@/components/session";
import { useToast } from "@/components/toast";
import { HeadingAction, Badge, Button, ButtonLink, IconCamera, IconChevronDown, IconPlus, IconX, Spinner } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { AUTHOR_BIO_MAX, AUTHOR_BIO_MIN, AUTHOR_NAME_MAX, authorNameError, sameAsError, sameAsLabel, SAME_AS_MAX } from "@/lib/journal-author";
import { articleErrors, ARTICLE_LIMITS, ARTICLE_STATUS, editable, type MyArticle } from "@/lib/journal-drafts";
import { RUBRICS, rubricBySlug, rubricOrOwn } from "@/lib/journal-rubrics";
import { EDITORIAL_AUTHOR, type Author } from "@/lib/journal-authors";
import type { Me } from "@/lib/types";
import { uploadPhoto } from "@/lib/upload";

/**
 * The article editor (/journal/write, /journal/write?id=…). It saves by itself a second after the author stops
 * typing; the toolbar writes Markdown into the text; «Как увидят читатели» shows the page as it will be. Sending runs
 * the AI topic check right away and then waits for an admin (server/src/journal/journal.ts).
 */

type Fields = {
  rubric: string;
  title: string;
  description: string;
  body: string;
  coverId: string | null;
};
type Cover = MyArticle["cover"];
const EMPTY: Fields = {
  rubric: "",
  title: "",
  description: "",
  body: "",
  coverId: null,
};
const SAVE_AFTER_MS = 1200;

/** An author's own rubric: as the server takes it (server/src/journal/journal.ts, OWN_RUBRIC). */
const OWN_RUBRIC = [2, 40] as const;

const countWords = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** A textarea that grows with its text instead of scrolling inside the page. */
function useAutosize(value: string, visible: boolean) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !visible) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value, visible]);
  return ref;
}

export function JournalEditor({ editorial = false }: { editorial?: boolean }) {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-24 text-muted">
          <Spinner />
        </div>
      }
    >
      <RequireAuth reason="чтобы написать статью в журнал">{(me) => <Editor me={me} editorial={editorial} />}</RequireAuth>
    </Suspense>
  );
}

function Editor({ me, editorial }: { me: Me; editorial: boolean }) {
  const [later, setLater] = useState(false);
  const [publishAt, setPublishAt] = useState("");
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const idParam = params.get("id");
  const revision = editorial && !!idParam && params.get("edit") === "1";
  const drafts = revision ? "/admin/journal/revisions" : editorial ? "/admin/journal/drafts" : "/journal/mine";
  const [crop, setCrop] = useState<{ src: string; file?: File; photo?: NonNullable<Cover> } | null>(null);
  const cropSrc = crop?.src;
  useEffect(() => () => {
    if (cropSrc?.startsWith("blob:")) URL.revokeObjectURL(cropSrc);
  }, [cropSrc]);

  const [article, setArticle] = useState<MyArticle | null>(null);
  const [loading, setLoading] = useState(!!idParam);
  const [f, setF] = useState<Fields>(EMPTY);
  const [cover, setCover] = useState<Cover>(null);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [save, setSave] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setErrors] = useState<Record<string, string>>({});
  const [upload, setUpload] = useState<number | null>(null);
  /** «Своя рубрика» picked; the name typed there is kept while another rubric is tried. */
  const [ownOpen, setOwnOpen] = useState(false);
  const [ownName, setOwnName] = useState("");
  const ownInput = useRef<HTMLInputElement>(null);
  /** The SEO helper is thinking: the button waits, the text stays editable. */
  const [suggesting, setSuggesting] = useState(false);
  // ----- Шаг «Автор»: карточка из профиля, правится на месте, сохраняется в профиль для следующих статей. -----
  const { refresh } = useSession();
  const authorFromMe = (m: Me) => ({
    type: m.authorType ?? ("PERSON" as const),
    name: m.authorName?.trim() || (m.isBrand && m.brandName ? m.brandName : ""),
    jobTitle: m.jobTitle ?? "",
    bio: m.bio ?? "",
    sameAs: m.sameAs?.length ? [...m.sameAs] : [],
  });
  const [author, setAuthor] = useState(() => authorFromMe(me));
  const [authorEdit, setAuthorEdit] = useState(false);
  const [authorBusy, setAuthorBusy] = useState(false);
  const [authorError, setAuthorError] = useState("");
  const [avatarSrc, setAvatarSrc] = useState<string | null>(null);
  const avatarInput = useRef<HTMLInputElement>(null);
  /** The card as readers will see it — the same shape the article page builds from the profile. */
  const authorPreview: Author = editorial ? EDITORIAL_AUTHOR : {
    id: `u-${me.username}`,
    name: author.name.trim() || (me.isBrand && me.brandName ? me.brandName : `@${me.username}`),
    role: author.jobTitle.trim() || (me.isBrand ? "бренд на ichiba" : "автор ichiba"),
    bio: author.bio.trim() || "Пара слов о себе: кто вы и почему пишете об одежде.",
    kind: author.type === "ORGANIZATION" ? "team" : "person",
    photo: me.avatar ? me.avatar.s : undefined,
    href: `/u/${encodeURIComponent(me.username)}`,
    links: author.sameAs.filter((s) => s.trim()).map((href) => ({ href, label: sameAsLabel(href), rel: "ugc nofollow noopener" })),
  };
  const topRef = useRef<HTMLDivElement>(null);

  const id = useRef<string | null>(idParam);
  /** The article whose fields are in the form: opened by its id once, or created here (then nothing to load). */
  const loaded = useRef<string | null>(null);
  const dirty = useRef<Partial<Fields>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const titleRef = useAutosize(f.title, !loading && mode === "edit");
  const leadRef = useAutosize(f.description, !loading && mode === "edit");
  const bodyRef = useAutosize(f.body, !loading && mode === "edit");
  const fileInput = useRef<HTMLInputElement>(null);

  const status = article?.status ?? "DRAFT";
  const canEdit = revision ? !!article : editable(status);

  // An article opened by its id: the fields come from the server once.
  // Loaded once per id (not cancelled on cleanup: a second effect run in development must not lose the answer).
  useEffect(() => {
    if (!idParam || loaded.current === idParam) return;
    loaded.current = idParam;
    id.current = idParam;
    api<MyArticle>(`${drafts}/${idParam}`)
      .then((a) => {
        setArticle(a);
        setF({
          rubric: a.rubric,
          title: a.title,
          description: a.description,
          body: a.body ?? "",
          coverId: a.cover?.id ?? null,
        });
        setCover(a.cover);
        if (a.rubric && !rubricBySlug(a.rubric)) setOwnName(a.rubric);
      })
      .catch((e) =>
        toast(e instanceof ApiError ? e.message : "Не удалось открыть статью", {
          tone: "error",
        }),
      )
      .finally(() => setLoading(false));
  }, [drafts, idParam, toast]);

  /**
   * Sends what changed since the last save, one save at a time (what was typed during one goes out right after it);
   * the first save creates the article and puts its id in the address. A failed save keeps its changes for the next.
   */
  const flush = useCallback(async (): Promise<void> => {
    if (revision) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    for (;;) {
      if (running.current) {
        await running.current;
        continue;
      }
      const changes = dirty.current;
      if (!Object.keys(changes).length) return;
      dirty.current = {};
      setSave("saving");
      let ok = true;
      const job = (async () => {
        try {
          const saved = id.current
            ? await api<MyArticle>(`${drafts}/${id.current}`, {
                method: "PATCH",
                body: changes,
              })
            : await api<MyArticle>(drafts, { body: changes });
          if (!id.current) {
            id.current = saved.id;
            loaded.current = saved.id;
            router.replace(`${editorial ? "/admin" : ""}/journal/write?id=${saved.id}`, { scroll: false });
          }
          setArticle(saved);
          setSave("saved");
          setSavedAt(new Date());
        } catch (e) {
          ok = false;
          dirty.current = { ...changes, ...dirty.current };
          setSave("error");
          if (e instanceof ApiError && e.status !== 0) toast(e.message, { tone: "error" });
        }
      })();
      running.current = job;
      await job;
      running.current = null;
      if (!ok) return;
    }
  }, [drafts, editorial, revision, router, toast]);

  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => {
    setF((prev) => ({ ...prev, [k]: v }));
    dirty.current = { ...dirty.current, [k]: v };
    setErrors((e) => ({ ...e, [k]: "" }));
    setSave("idle");
    if (revision) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
  };

  // Leaving with unsaved words: the browser asks first; the save also goes out when the tab is hidden.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (Object.keys(dirty.current).length || running.current) e.preventDefault();
    };
    const onHide = () => document.visibilityState === "hidden" && void flush();
    window.addEventListener("beforeunload", onLeave);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flush]);

  const pickCover = async (file?: File) => {
    if (!file || upload !== null) return;
    // Browsers without HEIC decoding can use the JPEG returned by the media service.
    if (/^image\/hei[cf]$/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) {
      setUpload(0);
      try {
        const photo = await uploadPhoto(file, setUpload);
        setCrop({ src: photo.urls.l, photo });
      } catch (e) {
        toast(e instanceof Error ? e.message : "Не удалось открыть фото", { tone: "error" });
      } finally {
        setUpload(null);
      }
    } else {
      setCrop({ src: URL.createObjectURL(file), file });
    }
  };

  const uploadCover = async (file: File) => {
    setCrop(null);
    setUpload(0);
    try {
      const photo = await uploadPhoto(file, (share) => setUpload(share));
      setCover({
        id: photo.id,
        width: photo.width,
        height: photo.height,
        urls: photo.urls,
      });
      set("coverId", photo.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось загрузить фото", {
        tone: "error",
      });
    } finally {
      setUpload(null);
    }
  };

  // ---------- the toolbar: Markdown written around the selection ----------

  const edit = (next: string, start: number, end: number) => {
    set("body", next);
    requestAnimationFrame(() => {
      const el = bodyRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
    });
  };
  const wrap = (mark: string, placeholder: string) => {
    const el = bodyRef.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const inner = value.slice(a, b) || placeholder;
    edit(`${value.slice(0, a)}${mark}${inner}${mark}${value.slice(b)}`, a + mark.length, a + mark.length + inner.length);
  };
  const prefixLines = (prefix: (i: number) => string, placeholder: string) => {
    const el = bodyRef.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const from = value.lastIndexOf("\n", a - 1) + 1;
    const toRaw = value.indexOf("\n", b);
    const to = toRaw === -1 ? value.length : toRaw;
    const lines = (value.slice(from, to) || placeholder).split("\n");
    const block = lines.map((l, i) => `${prefix(i)}${l.replace(/^(#{2,3}\s+|>\s?|[-*]\s+|\d+[.)]\s+)/, "")}`).join("\n");
    // A heading, a list or a quote stands apart from the paragraphs around it.
    const before = value.slice(0, from);
    const after = value.slice(to);
    const lead = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
    const trail = after && !after.startsWith("\n\n") ? (after.startsWith("\n") ? "\n" : "\n\n") : "";
    const start = before.length + lead.length;
    edit(`${before}${lead}${block}${trail}${after}`, start, start + block.length);
  };
  const link = () => {
    const el = bodyRef.current;
    if (!el) return;
    const url = window.prompt("Ссылка (https://…)", "https://");
    if (!url || !/^https?:\/\/\S+$/i.test(url.trim())) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const text = value.slice(a, b) || "текст ссылки";
    edit(`${value.slice(0, a)}[${text}](${url.trim()})${value.slice(b)}`, a + 1, a + 1 + text.length);
  };
  const onBodyKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "b" || k === "и") {
      e.preventDefault();
      wrap("**", "жирный текст");
    } else if (k === "i" || k === "ш") {
      e.preventDefault();
      wrap("*", "курсив");
    } else if (k === "k" || k === "л") {
      e.preventDefault();
      link();
    }
  };

  // ---------- sending ----------

  const problems = articleErrors(f);
  if (!editorial) {
    if (authorEdit) problems.authorName = "Сохраните изменения в карточке автора.";
    else if (!me.authorName?.trim() || authorNameError(author.name)) problems.authorName = "Укажите имя автора и сохраните карточку.";
    else if (author.bio.trim().length < AUTHOR_BIO_MIN) problems.bio = "Расскажите о себе — минимум 50 символов.";
    else if (author.sameAs.some((link) => sameAsError(link))) problems.authorName = "Проверьте ссылки в карточке автора.";
  }
  const errors = attempted ? { ...serverErrors, ...problems } : serverErrors;

  function showProblem(fields: Record<string, string>) {
    const first = Object.keys(fields).find((key) => fields[key]);
    if (!first) return;
    setMode("edit");
    requestAnimationFrame(() => {
      const selectors: Record<string, string> = {
        rubric: ownOpen || (!!f.rubric && !rubricBySlug(f.rubric)) ? "#a-rubric-own" : '[aria-labelledby="rubric-label"] button',
        title: "#a-title", description: "#a-lead", body: "#a-body",
      };
      const target = document.querySelector<HTMLElement>(selectors[first] ?? "#author-step");
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: first === "body" ? "start" : "center", behavior: "instant" });
    });
  }

  const submit = async () => {
    setAttempted(true);
    if (Object.keys(problems).length) {
      showProblem(problems);
      return;
    }
    setSubmitting(true);
    try {
      if (revision && article) {
        await api(`${drafts}/${article.id}`, { method: "PATCH", body: { ...f, updatedAt: article.updatedAt } });
        dirty.current = {};
        toast("Изменения сохранены");
        const scheduled = article.publishedAt && Date.parse(article.publishedAt) > Date.now();
        router.replace("/admin/journal?tab=" + (scheduled ? "SCHEDULED" : status));
        return;
      }
      await flush();
      if (!id.current || Object.keys(dirty.current).length) {
        toast("Не удалось сохранить статью. Проверьте соединение и попробуйте снова.", { tone: "error" });
        return;
      }
      if (editorial) {
        const date = new Date(publishAt);
        if (later && !(date.getTime() > Date.now())) {
          toast("Выберите время в будущем", { tone: "error" });
          return;
        }
        await api(`${drafts}/${id.current}/release`, { body: later ? { publishAt: date.toISOString() } : {} });
        toast(later ? "Публикация запланирована" : "Статья опубликована");
        router.replace(later ? "/admin/journal?tab=SCHEDULED" : "/admin/journal?tab=PUBLISHED");
        return;
      }
      const a = await api<MyArticle>(`${drafts}/${id.current}/submit`, {
        method: "POST",
      });
      setArticle(a);
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (a.status === "PENDING") toast("Тема подходит — статья ушла редактору");
    } catch (e) {
      if (e instanceof ApiError) {
        setErrors(e.fields);
        showProblem(e.fields);
        toast(e.message, { tone: "error" });
      } else toast("Не удалось отправить статью", { tone: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * The SEO helper: a title and a lead offered by the AI from the text itself. They land in the fields for the
   * author to read and edit — nothing is published without the author keeping them (and the server never adds
   * facts: the prompt only allows what the text says).
   */
  const suggestSeo = async () => {
    if (!f.body.trim()) {
      toast("Сначала напишите текст — предложения строятся по нему", { tone: "error" });
      return;
    }
    setSuggesting(true);
    try {
      await flush();
      if (!id.current) return;
      const s = await api<{ title: string; description: string }>(`${drafts}/${id.current}/seo-suggest`, { method: "POST" });
      set("title", s.title);
      set("description", s.description);
      toast("Готово — прочитайте и поправьте под свой голос");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Не получилось предложить — заполните сами", { tone: "error" });
    } finally {
      setSuggesting(false);
    }
  };

  /** The author card goes into the profile: every next article is prefilled from it, the published ones show it. */
  const saveAuthor = async () => {
    const problem = authorNameError(author.name) || (author.bio.trim().length < AUTHOR_BIO_MIN ? `О себе — от ${AUTHOR_BIO_MIN} символов (сейчас ${author.bio.trim().length})` : "") || author.sameAs.map((s) => sameAsError(s)).find(Boolean) || "";
    if (problem) {
      setAuthorError(problem);
      return;
    }
    setAuthorBusy(true);
    setAuthorError("");
    try {
      await api("/users/me", {
        method: "PATCH",
        body: { authorType: author.type, authorName: author.name.trim(), jobTitle: author.jobTitle.trim() || null, bio: author.bio.trim(), sameAs: author.sameAs.map((s) => s.trim()).filter(Boolean) },
      });
      await refresh();
      setErrors((prev) => ({ ...prev, authorName: "", bio: "" }));
      setAuthorEdit(false);
      toast("Профиль автора сохранён — он подставится и в следующие статьи");
    } catch (e) {
      if (e instanceof ApiError && e.fields && Object.keys(e.fields).length) setAuthorError(Object.values(e.fields)[0]);
      else toast(e instanceof ApiError ? e.message : "Не получилось сохранить профиль", { tone: "error" });
    } finally {
      setAuthorBusy(false);
    }
  };

  const closeAvatarCropper = () => {
    if (avatarSrc) URL.revokeObjectURL(avatarSrc);
    setAvatarSrc(null);
  };

  const uploadAvatar = async (file: File) => {
    setAuthorBusy(true);
    try {
      const photo = await uploadPhoto(file, undefined, undefined, "avatar");
      await api("/users/me", { method: "PATCH", body: { avatarId: photo.id } });
      await refresh();
      toast("Фото автора обновлено");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Не получилось загрузить фото", { tone: "error" });
    } finally {
      setAuthorBusy(false);
      closeAvatarCropper();
    }
  };

  const cancelAuthor = () => {
    setAuthor(authorFromMe(me));
    setAuthorEdit(false);
    setAuthorError("");
  };

  const withdraw = async () => {
    if (!id.current) return;
    try {
      setArticle(
        await api<MyArticle>(`${drafts}/${id.current}/withdraw`, {
          method: "POST",
        }),
      );
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Не получилось", {
        tone: "error",
      });
    }
  };

  if (!loading && idParam && !article) return <p role="alert" className="py-10 text-center text-danger">Не удалось открыть статью. Обновите страницу.</p>;

  if (loading) {
    return (
      <div className="flex justify-center py-24 text-muted">
        <Spinner />
      </div>
    );
  }

  const words = countWords(f.body);
  const rubric = rubricOrOwn(f.rubric);
  const switchMode = (m: typeof mode) => {
    if (m === mode) return;
    setMode(m);
    requestAnimationFrame(() => {
      const top = topRef.current?.getBoundingClientRect().top ?? 0;
      if (top < 0) window.scrollBy({ top: top - 96, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  };
  const own = ownOpen || (!!f.rubric && !rubricBySlug(f.rubric));
  const pickOwn = () => {
    setOwnOpen(true);
    if (f.rubric !== ownName) set("rubric", ownName);
    requestAnimationFrame(() => ownInput.current?.focus());
  };

  return (
    <div className={clsx("pb-16 pt-4", editorial ? "w-full min-w-0" : "page-standard")}>
      {crop && (
        <AvatarCropper
          key={crop.src}
          cover
          src={crop.src}
          open
          onClose={() => setCrop(null)}
          onOriginal={() => {
            if (crop.file) return void uploadCover(crop.file);
            if (crop.photo) {
              setCover(crop.photo);
              set("coverId", crop.photo.id);
            }
            setCrop(null);
          }}
          onSave={(file) => void uploadCover(file)}
        />
      )}
      <nav aria-label="Хлебные крошки" className="mb-4 text-sm text-muted">
        <Link href="/journal" className="hover:text-ink">
          Журнал
        </Link>{" "}
        /{" "}
        <Link href={revision ? "/admin/journal?tab=" + status : editorial ? "/admin/journal?tab=DRAFT" : "/journal/mine"} className="hover:text-ink">
          {revision ? "Статьи" : editorial ? "Черновики редакции" : "Мои статьи"}
        </Link>{" "}
        / <span className="text-ink-2">{article ? "Статья" : "Новая статья"}</span>
      </nav>

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
        <div className="min-w-0">
          <div ref={topRef} />
          {revision ? (
            <p className="mb-4 text-sm text-indigo">Изменения применятся только после нажатия «Сохранить изменения».</p>
          ) : <StatusBanner article={article} onWithdraw={withdraw} />}
          <div role="radiogroup" aria-label="Вид" className="mb-5 flex w-fit max-w-full rounded-full bg-surface p-0.5 text-sm shadow-[inset_0_0_0_1px_var(--line-strong)]">
            {(
              [
                ["edit", "Текст"],
                ["preview", "Как увидят читатели"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => switchMode(m)}
                className={clsx("min-h-9 rounded-full px-3 font-medium transition-colors", mode === m ? "ink-choice is-on text-accent-ink" : "ink-choice text-ink-2 hover:text-ink")}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === "preview" ? (
            <article className="mx-auto max-w-[42rem] [overflow-wrap:anywhere]">
              {rubric && <p className="text-sm font-medium text-indigo">{rubric.name}</p>}
              <h1 className="mt-2 text-3xl font-semibold leading-[1.1] tracking-tight [text-wrap:balance] md:text-[2.75rem]">
                {f.title || "Заголовок статьи"}
              </h1>
              <p className="mt-4 text-lg leading-relaxed text-ink-2 md:text-[19px]">{f.description || "Подводка: о чём статья, в двух-трёх предложениях."}</p>
              {cover && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cover.urls.l} alt="" className="mt-8 block h-auto w-full rounded-3xl" />
              )}
              <div className="mt-8">
                <MdPreview source={f.body} />
              </div>
              <p className="mt-5 text-sm text-muted">
                {revision && !article?.editorial ? "Автор статьи" : editorial ? [authorPreview.name, authorPreview.role].join(" · ") : "@"+me.username} · {Math.max(1, Math.round(words / 180))} мин чтения
              </p>
            </article>
          ) : (
            <fieldset disabled={!canEdit || submitting || upload !== null} className="flex min-w-0 flex-col gap-7 disabled:opacity-80">
              {/* The cover: one photo, shown at its saved ratio at the top of the article and on its card. */}
              <div>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                  className="sr-only"
                  onChange={(e) => { void pickCover(e.target.files?.[0]); e.target.value = ""; }}
                  tabIndex={-1}
                  aria-hidden
                />
                {cover ? (
                  <div className="group relative overflow-hidden rounded-3xl">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={cover.urls.l} alt="Обложка статьи" className="block h-auto w-full" />
                    {canEdit && (
                      <div className="absolute right-3 top-3 flex flex-wrap justify-end gap-2">
                        <button type="button" onClick={() => setCrop({ src: cover.urls.l, photo: cover })} className="on-photo rounded-full px-3 py-1.5 text-sm font-medium text-ink">
                          Кадрировать
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInput.current?.click()}
                          className="on-photo rounded-full px-3 py-1.5 text-sm font-medium text-ink"
                        >
                          Заменить
                        </button>
                        <button
                          type="button"
                          aria-label="Убрать обложку"
                          onClick={() => {
                            setCover(null);
                            set("coverId", null);
                          }}
                          className="on-photo grid size-8 place-items-center rounded-full text-ink"
                        >
                          <IconX className="size-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      void pickCover(e.dataTransfer.files?.[0]);
                    }}
                    className="waves flex aspect-[3/1] w-full flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-line-strong text-ink-2 transition-colors hover:border-ink hover:text-ink"
                  >
                    {upload !== null ? (
                      <>
                        <Spinner />
                        <span className="text-sm">Загружаем… {Math.round(upload * 100)}%</span>
                      </>
                    ) : (
                      <>
                        <IconCamera className="size-7" />
                        <span className="text-sm font-medium">Обложка — нажмите или перетащите фото</span>
                        <span className="text-xs text-muted">Фото любого формата можно вписать целиком или кадрировать</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* The rubric: one of the six sections, or the author's own name for it (a label on the article, no hub). */}
              <div>
                <p id="rubric-label" className="mb-2 text-sm font-medium text-ink-2">
                  Рубрика
                </p>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-invalid={!!errors.rubric} aria-describedby={errors.rubric ? "error-rubric" : undefined} aria-labelledby="rubric-label">
                  {RUBRICS.map((r) => {
                    const on = !own && f.rubric === r.slug;
                    return (
                      <button
                        key={r.slug}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => {
                          setOwnOpen(false);
                          set("rubric", r.slug);
                        }}
                        className="chip inline-flex h-9 items-center gap-2 px-4 text-sm font-medium"
                      >
                        <span aria-hidden className={clsx("font-brush text-xs transition-colors", on ? "text-current opacity-70" : "text-shu")}>
                          {r.kanji}
                        </span>
                        {r.name}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={own}
                    aria-controls="a-rubric-own"
                    onClick={pickOwn}
                    className="chip inline-flex h-9 items-center gap-1.5 px-4 text-sm font-medium"
                  >
                    <IconPlus className={clsx("size-3.5", own ? "opacity-70" : "text-shu")} aria-hidden />
                    Своя рубрика
                  </button>
                </div>
                <div className={clsx("grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none", own ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                  <div className="min-h-0 overflow-hidden" inert={!own}>
                    <div className="pt-3">
                      <label htmlFor="a-rubric-own" className="sr-only">
                        Название своей рубрики
                      </label>
                      <div className="adorned-field relative rounded-2xl bg-surface [--field-end:4rem]">
                        <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-brush text-sm text-shu">
                          読
                        </span>
                        <FloatingInput caption="Название рубрики"
                          id="a-rubric-own"
                          aria-invalid={!!errors.rubric}
                          aria-describedby={errors.rubric ? "error-rubric" : undefined}
                          ref={ownInput}
                          value={ownName}
                          maxLength={OWN_RUBRIC[1]}
                          onChange={(e) => {
                            setOwnName(e.target.value);
                            set("rubric", e.target.value);
                          }}
                          placeholder="Например: Обувь своими руками"
                          className="rounded-2xl border text-[15px] outline-none transition-colors"
                        />
                        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs text-muted tabular">
                          {ownName.length}/{OWN_RUBRIC[1]}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-muted">Подпись над статьёй. Отдельного раздела у неё не будет — статья появится в общей ленте журнала.</p>
                    </div>
                  </div>
                </div>
                {errors.rubric && <p id="error-rubric" role="alert" className="mt-2 w-fit rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{errors.rubric}</p>}
              </div>

              {/* The sizes sit on the wrappers: on touch screens a field's own size is max(16px, 1em) of its parent
                  (globals.css, against iOS zoom), so a text-3xl on the textarea itself would shrink to 16px. */}
              <div>
                <label htmlFor="a-title" className="mb-2 flex items-center justify-between text-sm font-medium">
                  Заголовок статьи
                  <span className="text-xs font-normal text-muted tabular">{f.title.length}/{ARTICLE_LIMITS.title[1]}</span>
                </label>
                <div className="rounded-2xl bg-surface px-5 py-4 text-2xl shadow-[var(--shadow-paper)] ring-1 ring-line-strong transition-shadow focus-within:ring-2 focus-within:ring-indigo has-[[aria-invalid=true]]:ring-danger md:text-3xl">
                  <textarea
                    id="a-title"
                    aria-invalid={!!errors.title}
                    aria-describedby={errors.title ? "error-title" : undefined}
                    ref={titleRef}
                    rows={1}
                    maxLength={ARTICLE_LIMITS.title[1]}
                    value={f.title}
                    onChange={(e) => set("title", e.target.value.replace(/\n/g, " "))}
                    placeholder="Как называется статья?"
                    className="block min-h-0 w-full resize-none overflow-hidden bg-transparent text-[length:inherit] font-semibold leading-[1.1] tracking-tight outline-none placeholder:text-muted placeholder:font-normal"
                  />
                </div>
                {errors.title && <p id="error-title" role="alert" className="mt-2 w-fit rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{errors.title}</p>}
                <label htmlFor="a-lead" className="mt-5 mb-2 block text-sm font-medium">
                  Подводка
                </label>
                <div className="rounded-2xl bg-surface px-5 py-4 text-[17px] shadow-[var(--shadow-paper)] ring-1 ring-line-strong transition-shadow focus-within:ring-2 focus-within:ring-indigo has-[[aria-invalid=true]]:ring-danger">
                  <textarea
                    id="a-lead"
                    aria-invalid={!!errors.description}
                    aria-describedby={errors.description ? "error-description" : undefined}
                    ref={leadRef}
                    rows={2}
                    maxLength={ARTICLE_LIMITS.description[1]}
                    value={f.description}
                    onChange={(e) => set("description", e.target.value.replace(/\n/g, " "))}
                    placeholder="О чём статья и кому она пригодится?"
                    className="block min-h-0 w-full resize-none overflow-hidden bg-transparent text-[length:inherit] leading-relaxed text-ink-2 outline-none placeholder:text-muted"
                  />
                </div>
                <p className="mt-2 text-right text-xs text-muted tabular">
                  {f.description.length}/{ARTICLE_LIMITS.description[1]}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                  {errors.description ? <p id="error-description" role="alert" className="mt-2 w-fit rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{errors.description}</p> : <span />}
                  {!revision && <button
                    type="button"
                    onClick={() => void suggestSeo()}
                    disabled={suggesting || !canEdit}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-ink-2 ring-1 ring-line-strong transition-colors hover:text-ink disabled:opacity-50"
                  >
                    {suggesting ? <Spinner className="size-3.5" /> : <span aria-hidden>✨</span>}
                    {suggesting ? "Придумываем…" : "Предложить заголовок и подводку (ИИ)"}
                  </button>}
                </div>
              </div>

              <div className="rounded-3xl bg-surface shadow-[var(--shadow-paper)] ring-1 ring-line has-[[aria-invalid=true]]:ring-danger">
                {/* Stays under the site header (which slides away on the way down) through a long text. `top`, not the chips
                    row's transform: a transform moved the toolbar up off the text block while it was not stuck yet, leaving a
                    gap; an unstuck sticky element ignores `top`. */}
                <div
                  role="toolbar"
                  aria-label="Оформление текста"
                  className="no-scrollbar sticky z-10 flex items-center gap-1 overflow-x-auto rounded-t-3xl border-b border-line bg-surface px-3 py-2"
                  style={{ top: "var(--header-offset, var(--header-h, 57px))", transition: "top var(--chrome-duration) var(--chrome-easing)" }}
                >
                  <Tool label="Заголовок раздела" onClick={() => prefixLines(() => "## ", "Заголовок раздела")}>
                    H2
                  </Tool>
                  <Tool label="Подзаголовок" onClick={() => prefixLines(() => "### ", "Подзаголовок")}>
                    H3
                  </Tool>
                  <span aria-hidden className="mx-1 h-5 w-px bg-line" />
                  <Tool label="Жирный (Ctrl+B)" onClick={() => wrap("**", "жирный текст")}>
                    <b>Ж</b>
                  </Tool>
                  <Tool label="Курсив (Ctrl+I)" onClick={() => wrap("*", "курсив")}>
                    <i className="font-serif">К</i>
                  </Tool>
                  <span aria-hidden className="mx-1 h-5 w-px bg-line" />
                  <Tool label="Список" onClick={() => prefixLines(() => "- ", "пункт списка")}>
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
                      <path d="M9 6h11M9 12h11M9 18h11" />
                      <circle cx="4.5" cy="6" r="1" fill="currentColor" />
                      <circle cx="4.5" cy="12" r="1" fill="currentColor" />
                      <circle cx="4.5" cy="18" r="1" fill="currentColor" />
                    </svg>
                  </Tool>
                  <Tool label="Нумерованный список" onClick={() => prefixLines((i) => `${i + 1}. `, "первый шаг")}>
                    <span className="text-xs font-semibold tabular">1.</span>
                  </Tool>
                  <Tool label="Цитата" onClick={() => prefixLines(() => "> ", "цитата")}>
                    <span className="font-serif text-lg leading-none">«»</span>
                  </Tool>
                  <Tool label="Ссылка (Ctrl+K)" onClick={link}>
                    <svg
                      viewBox="0 0 24 24"
                      className="size-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
                      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
                    </svg>
                  </Tool>
                  <span className="ml-auto shrink-0 whitespace-nowrap pl-2 pr-1 text-xs text-muted tabular">
                    {words}{" "}
                    {words % 10 === 1 && words % 100 !== 11
                      ? "слово"
                      : words % 10 >= 2 && words % 10 <= 4 && (words % 100 < 10 || words % 100 >= 20)
                        ? "слова"
                        : "слов"}{" "}
                    · {Math.max(1, Math.round(words / 180))} мин
                  </span>
                </div>
              {errors.body && <p id="error-body" role="alert" className="mx-5 mt-2 w-fit rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{errors.body}</p>}
                <label htmlFor="a-body" className="sr-only">
                  Текст статьи
                </label>
                <div className="text-[17px]">
                  <textarea
                    id="a-body"
                    aria-invalid={!!errors.body}
                    aria-describedby={errors.body ? "error-body" : undefined}
                    ref={bodyRef}
                    value={f.body}
                    maxLength={ARTICLE_LIMITS.body[1]}
                    onChange={(e) => set("body", e.target.value)}
                    onKeyDown={onBodyKey}
                    placeholder={
                      "Начните с главного: что случилось, что вы узнали, чем это поможет читателю.\n\nРазделы отмечайте кнопкой H2, списки — кнопкой списка. Пустая строка начинает новый абзац."
                    }
                    className="block scroll-mt-36 min-h-[24rem] w-full resize-none overflow-hidden rounded-b-3xl bg-transparent px-5 py-5 text-[length:inherit] leading-relaxed outline-none placeholder:text-muted md:px-7"
                  />
                </div>
              </div>
            </fieldset>
          )}

          {/* Шаг «Автор»: карточка из профиля, живой предпросмотр байлайна и сниппета; без имени и био статья
              не уходит на проверку, а её страница не индексируется (профиль — то, чему читатель верит). */}
          {canEdit && (
            <section aria-labelledby="author-step" className="mt-8 rounded-3xl bg-surface p-5 ring-1 ring-line md:p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 id="author-step" tabIndex={-1} className="text-lg font-semibold tracking-tight">
                  Автор
                </h2>
                {!editorial && !authorEdit && (
                  <HeadingAction icon="write" label="Изменить" onClick={() => { setAuthor(authorFromMe(me)); setAuthorEdit(true); setAuthorError(""); }} />
                )}
              </div>

              {(errors.authorName || errors.bio) && <p role="alert" className="mt-3 rounded-xl bg-danger-soft px-4 py-2 text-sm text-danger">{errors.authorName || errors.bio}</p>}
              {!authorEdit ? (
                <>
                  <div className="mt-3">
                    <Byline author={authorPreview} />
                    <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-ink-2">{authorPreview.bio}</p>
                    {authorPreview.links?.length ? (
                      <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
                        {authorPreview.links.map((l) => (
                          <a key={l.href} href={l.href} target="_blank" rel="ugc nofollow noopener" className="text-indigo hover:underline">
                            {l.label}
                          </a>
                        ))}
                      </p>
                    ) : null}
                  </div>
                  {/* Сниппет: то же, что увидит Google — заголовок, подводка и байлайн из одних данных. */}
                  <div className="mt-5 rounded-2xl bg-paper px-4 py-3" aria-label="Как статью увидят в поиске">
                    <p className="truncate text-xs text-muted">{`ichiba.by › journal${article?.slug ? ` › ${article.slug}` : ""}`}</p>
                    <p className="mt-1 truncate text-[17px] font-medium text-indigo">{f.title.trim() || "Заголовок статьи"}</p>
                    <p className="mt-0.5 line-clamp-2 text-sm text-ink-2">{f.description.trim() || "Подводка — то, что поисковик покажет под заголовком"}</p>
                    <div className="mt-3">
                      <Byline author={authorPreview} />
                    </div>
                  </div>
                </>
              ) : (
                <form
                  className="mt-4 flex flex-col gap-5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveAuthor();
                  }}
                >
                  <div>
                    <p className="text-sm font-medium">Кто автор</p>
                    <div role="radiogroup" aria-label="Тип автора" className="mt-2 inline-flex rounded-full bg-paper p-0.5 text-sm">
                      {(
                        [
                          ["PERSON", "Я (человек)"],
                          ["ORGANIZATION", "Организация или бренд"],
                        ] as const
                      ).map(([v, label]) => (
                        <button key={v} type="button" role="radio" aria-checked={author.type === v} onClick={() => setAuthor({ ...author, type: v })} className={clsx("h-9 rounded-full px-4 font-medium transition-colors", author.type === v ? "ink-choice is-on text-accent-ink" : "ink-choice text-ink-2 hover:text-ink")}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    {me.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the photo host, already square and small
                      <img src={me.avatar.s} alt="" width={56} height={56} className="size-14 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-surface text-xl font-semibold text-ink">
                        {(me.brandName || me.username).slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <button type="button" onClick={() => avatarInput.current?.click()} className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo hover:underline" disabled={authorBusy}>
                        <IconCamera className="size-4" />
                        {me.avatar ? "Сменить фото" : "Загрузить фото"}
                      </button>
                      <p className="mt-0.5 text-xs text-muted">Квадрат от 200×200, обрежется сам. Станет аватаром профиля.</p>
                    </div>
                    <input ref={avatarInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) setAvatarSrc(URL.createObjectURL(file));
                    }} />
                  </div>

                  <div className="text-base">
                    <FloatingInput
                      caption="Имя автора"
                      id="a-author-name"
                      required
                      maxLength={AUTHOR_NAME_MAX}
                      value={author.name}
                      onChange={(e) => setAuthor({ ...author, name: e.target.value })}
                      placeholder="Как подписать статью"
                      className="h-12 w-full rounded-2xl bg-paper px-4 outline-none"
                    />
                    <p className="mt-1 text-xs text-muted">Только имя или название — без должностей и слов «Автор».</p>
                  </div>

                  <div className="text-base">
                    <FloatingInput
                      caption="Должность или специализация (необязательно)"
                      id="a-author-job"
                      maxLength={60}
                      value={author.jobTitle}
                      onChange={(e) => setAuthor({ ...author, jobTitle: e.target.value })}
                      placeholder="Например: коллекционер винтажа"
                      className="h-12 w-full rounded-2xl bg-paper px-4 outline-none"
                    />
                  </div>

                  <div>
                    <div className="text-[15px]">
                      <FloatingTextarea
                        caption="О себе"
                        id="a-author-bio"
                        required
                        rows={3}
                        maxLength={AUTHOR_BIO_MAX}
                        value={author.bio}
                        onChange={(e) => setAuthor({ ...author, bio: e.target.value })}
                        placeholder="Кто вы и почему пишете об одежде"
                        className="min-h-24 w-full resize-none rounded-2xl bg-paper px-4 py-3 outline-none"
                      />
                    </div>
                    <p className={clsx("mt-1 text-right text-xs", author.bio.trim().length >= AUTHOR_BIO_MIN ? "text-muted" : "text-warn")}>
                      {author.bio.trim().length}/{AUTHOR_BIO_MAX} · минимум {AUTHOR_BIO_MIN}
                    </p>
                  </div>

                  <fieldset>
                    <legend className="text-sm font-medium">
                      Профили в соцсетях <span className="font-normal text-muted">(до {SAME_AS_MAX}, только разрешённые соцсети по https)</span>
                    </legend>
                    <ul className="mt-2 flex flex-col gap-2">
                      {author.sameAs.map((s, i) => (
                        <li key={i} className="flex items-center gap-2">
                          <input
                            value={s}
                            onChange={(e) => setAuthor({ ...author, sameAs: author.sameAs.map((x, j) => (j === i ? e.target.value : x)) })}
                            placeholder="https://t.me/…"
                            aria-label={`Ссылка на профиль ${i + 1}`}
                            className={clsx("h-10 min-w-0 flex-1 rounded-xl bg-paper px-3 text-sm outline-none ring-1", sameAsError(s) ? "ring-danger" : "ring-line")}
                          />
                          <button type="button" aria-label="Убрать ссылку" onClick={() => setAuthor({ ...author, sameAs: author.sameAs.filter((_, j) => j !== i) })} className="grid size-9 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-ink/5 hover:text-ink">
                            <IconX className="size-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    {author.sameAs.length < SAME_AS_MAX && (
                      <button type="button" onClick={() => setAuthor({ ...author, sameAs: [...author.sameAs, ""] })} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-indigo hover:underline">
                        <IconPlus className="size-4" />
                        Добавить ссылку
                      </button>
                    )}
                  </fieldset>

                  {authorError && <p className="text-sm text-danger" role="alert">{authorError}</p>}

                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" loading={authorBusy}>
                      Сохранить в профиль
                    </Button>
                    <Button type="button" variant="ghost" onClick={cancelAuthor} disabled={authorBusy}>
                      Отмена
                    </Button>
                  </div>
                </form>
              )}
              <AvatarCropper src={avatarSrc ?? ""} open={!!avatarSrc} onClose={closeAvatarCropper} onSave={(file) => void uploadAvatar(file)} />
            </section>
          )}

          {/* Save status */}
          <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
            {status !== "DRAFT" && <Badge tone={ARTICLE_STATUS[status].tone}>{ARTICLE_STATUS[status].label}</Badge>}
            <span className="text-xs text-muted" aria-live="polite">
              {revision ? "Сохранение вручную" : save === "saving"
                ? "Сохраняем…"
                : save === "error"
                  ? "Не сохранилось — попробуем ещё раз"
                  : savedAt
                    ? `Сохранено в ${savedAt.toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" })}`
                    : article
                      ? "Сохранено"
                      : null}
            </span>
          </div>

          {canEdit && (
            <div className="mt-6 flex min-w-0 max-w-full flex-col items-stretch gap-3 md:items-end">
                {editorial && !revision && (
                  <>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" className="wa-switch" checked={later} disabled={submitting} onChange={(e) => setLater(e.target.checked)} />
                      Отложить публикацию
                    </label>
                    {later && (
                      <label className="flex min-w-0 max-w-full flex-col gap-1.5 text-sm text-ink-2">
                        Дата и время · {Intl.DateTimeFormat().resolvedOptions().timeZone}
                        <input type="datetime-local" value={publishAt} disabled={submitting} onChange={(e) => setPublishAt(e.target.value)}
                          className="w-full min-w-0 rounded-2xl bg-surface px-4 py-3 text-ink ring-1 ring-line-strong outline-none focus:ring-2 focus:ring-indigo" />
                      </label>
                    )}
                  </>
                )}
                <Button size="lg" loading={submitting} disabled={authorBusy || suggesting || upload !== null || (editorial && later && !publishAt)} onClick={() => void submit()}>
                  {revision ? "Сохранить изменения" : editorial ? (later ? "Запланировать" : "Опубликовать сейчас") : submitting ? "Отправляем…" : status === "DRAFT" ? "Отправить на проверку" : "Отправить снова"}
                </Button>
            </div>
          )}
        </div>

        <aside className="mt-10 lg:mt-0">
          <div className="flex flex-col gap-3 lg:sticky lg:top-24">
            <Tip id="topics" title="О чём писать" kanji="題">
              <ul className="list-disc space-y-1 pl-4">
                <li>Как вы продали или нашли вещь и что поняли</li>
                <li>Гид по бренду, материалу, посадке</li>
                <li>Уход, ремонт, хранение</li>
                <li>Винтаж: как отличить, где искать</li>
              </ul>
              <p className="mt-3">Пишите от себя и по делу. Ссылки можно, рекламу чужих сервисов — нельзя.</p>
            </Tip>
            <Tip id="markdown" title="Разметка руками" kanji="記">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[13px]">
                <dt>## Раздел</dt>
                <dd className="font-sans">заголовок</dd>
                <dt>**слово**</dt>
                <dd className="font-sans">жирный</dd>
                <dt>*слово*</dt>
                <dd className="font-sans">курсив</dd>
                <dt>- пункт</dt>
                <dd className="font-sans">список</dd>
                <dt>&gt; текст</dt>
                <dd className="font-sans">цитата</dd>
                <dt>[текст](https://…)</dt>
                <dd className="font-sans">ссылка</dd>
              </dl>
              <p className="mt-3 text-xs text-muted">Или кнопки над текстом: Ctrl+B — жирный, Ctrl+I — курсив, Ctrl+K — ссылка.</p>
            </Tip>
          </div>
        </aside>
      </div>
    </div>
  );
}

const TIPS_KEY = "journal-write-tips";

/**
 * A note beside the editor that folds away. The head is a real button (aria-expanded), the body slides open on a grid
 * row from 0fr to 1fr and is inert while closed, so neither its links nor its text are reached by Tab or a reader.
 * What the author opened or closed is remembered on this device.
 */
function Tip({ id, title, kanji, defaultOpen = false, children }: { id: string; title: string; kanji: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const bodyId = useId();
  const [open, setOpen] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(TIPS_KEY) ?? "{}") as Record<string, boolean>;
      return typeof saved[id] === "boolean" ? saved[id] : defaultOpen;
    } catch {
      return defaultOpen;
    }
  });
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      const saved = JSON.parse(localStorage.getItem(TIPS_KEY) ?? "{}") as Record<string, boolean>;
      localStorage.setItem(TIPS_KEY, JSON.stringify({ ...saved, [id]: next }));
    } catch {
      // Private mode: the note simply forgets.
    }
  };
  return (
    <section className={clsx("rounded-3xl bg-surface transition-shadow duration-300", open && "shadow-[var(--shadow-paper)]")}>
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={toggle}
          className="group flex w-full items-center gap-3 rounded-3xl px-5 py-4 text-left"
        >
          <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface font-brush text-sm text-shu transition-colors duration-200 group-hover:text-ink">
            {kanji}
          </span>
          <span className="flex-1 text-base font-semibold text-ink">{title}</span>
          <IconChevronDown className={clsx("size-4 shrink-0 text-muted transition-transform duration-300 group-hover:text-ink motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </button>
      </h2>
      <div id={bodyId} className={clsx("grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
        <div className="min-h-0 overflow-hidden" inert={!open}>
          <div className="px-5 pb-5 text-sm text-ink-2">{children}</div>
        </div>
      </div>
    </section>
  );
}

function Tool({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      // The textarea keeps its selection: a mousedown on the button would take the focus first.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="grid h-9 min-w-9 place-items-center rounded-xl px-2 text-sm font-semibold text-ink-2 transition-colors hover:bg-ink/[0.06] hover:text-ink"
    >
      {children}
    </button>
  );
}

/** Where the article stands, said in words, with the one thing the author can do about it. */
function StatusBanner({ article, onWithdraw }: { article: MyArticle | null; onWithdraw: () => void }) {
  if (!article || article.status === "DRAFT") return null;
  const box = "mb-6 rounded-2xl px-5 py-4 text-[15px] leading-relaxed";
  switch (article.status) {
    case "PENDING":
      return (
        <div className={clsx(box, "bg-ai-soft text-ink")}>
          <p className="font-semibold">Статья у редактора</p>
          <p className="mt-1 text-ink-2">
            Тема подходит журналу
            {article.aiTopic ? ` («${article.aiTopic}»)` : ""}. Редактор прочитает текст и опубликует его или вернёт с комментарием — придёт уведомление.
          </p>
          <button type="button" onClick={onWithdraw} className="mt-2 text-sm font-medium underline underline-offset-4">
            Вернуть в черновики, чтобы поправить
          </button>
        </div>
      );
    case "AI_REJECTED":
      return (
        <div className={clsx(box, "bg-danger-soft text-ink")}>
          <p className="font-semibold">Тема не подошла журналу</p>
          <p className="mt-1 text-ink-2">{article.rejectReason}</p>
          <p className="mt-1 text-sm text-ink-2">Журнал — про одежду, моду, покупку и продажу вещей. Поправьте статью и отправьте снова.</p>
        </div>
      );
    case "REJECTED":
      return (
        <div className={clsx(box, "bg-warn-soft text-ink")}>
          <p className="font-semibold">Редактор вернул статью</p>
          <p className="mt-1 text-ink-2">{article.rejectReason}</p>
          <p className="mt-1 text-sm text-ink-2">Поправьте текст и отправьте снова.</p>
        </div>
      );
    case "PUBLISHED":
      return (
        <div className={clsx(box, "bg-ok-soft text-ink")}>
          <p className="font-semibold">Статья опубликована</p>
          <p className="mt-1 text-ink-2">Опубликованный текст не правится. Нашли ошибку — напишите нам через «Контакты».</p>
          <ButtonLink href={`/journal/${article.slug}`} size="sm" variant="secondary" className="mt-3">
            Открыть в журнале
          </ButtonLink>
        </div>
      );
  }
}
