"use client";

import { FieldCaption, FloatingInput, FloatingTextarea } from "./floating-field";
import clsx from "clsx";
import Link from "next/link";
import { cloneElement, forwardRef, isValidElement, useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { DEAL_STATUS, LISTING_BADGE } from "@/lib/labels";
import { usePresence } from "@/lib/presence";
import { usePageScrollLock } from "@/lib/scroll-lock";
import type { ListingStatus, RequestStatus } from "@/lib/types";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "shu" | "link";

// Brand buttons (design/brand · Button): sumi ink for the main action, cinnabar only for «Продать вещь».
const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-[background-color,box-shadow,filter,transform,scale] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap";
// Wa buttons (globals.css · .btn-wa): flat, nearly square, a double hairline frame.
const buttonVariants: Record<ButtonVariant, string> = {
  primary: "btn-wa btn-wa-ink",
  secondary: "btn-wa btn-wa-paper",
  ghost: "text-ink hover:bg-ink/5 active:scale-[0.98]",
  danger: "btn-wa btn-wa-danger",
  shu: "btn-wa btn-wa-shu",
  link: "text-ink ink-link px-0 py-0 h-auto",
};
// lgTight: the large height without side padding, for icon-only buttons that get their width from the caller.
const buttonSizes = { sm: "h-9 px-3 text-sm", md: "h-11 px-5 text-[15px]", lg: "h-13 px-6 text-base", lgTight: "h-13 text-base" };

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: keyof typeof buttonSizes;
  loading?: boolean;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, block, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={clsx(buttonBase, buttonVariants[variant], variant !== "link" && buttonSizes[size], block && "w-full", className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
});

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  block,
  className,
  children,
}: {
  href: string;
  variant?: ButtonVariant;
  size?: keyof typeof buttonSizes;
  block?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={clsx(buttonBase, buttonVariants[variant], buttonSizes[size], block && "w-full", className)}>
      {children}
    </Link>
  );
}

/** Header actions keep one focus target and the same accessible name at every width. */
export function HeadingAction({ label, icon, variant = "secondary", className, ...target }: {
  label: string;
  icon: "orders" | "shipping" | "stats" | "following" | "write" | "read" | "add" | "deals" | "looks" | "search" | "delete" | "store" | "more" | "journal";
  variant?: "primary" | "secondary" | "shu" | "danger";
  className?: string;
} & ({ href: string } | { onClick: () => void; disabled?: boolean })) {
  const Icon = {
    orders: IconReceipt, shipping: IconTruck, stats: IconChart, following: IconUsers,
    write: IconPencil, read: IconCheckCircle, add: IconPlus, deals: IconHandshake,
    looks: IconHanger, search: IconSearch, delete: IconTrash, store: IconHome, more: IconChevronRight, journal: IconBook,
  }[icon];
  const prominent = variant === "primary" || variant === "shu";
  const props = {
    title: label,
    "aria-label": label,
    className: clsx(buttonBase, "shrink-0 size-11 sm:size-auto sm:px-4 sm:text-sm", className,
      prominent ? [buttonVariants[variant], "sm:h-11"] :
        variant === "danger" ? "text-danger hover:bg-danger-soft sm:h-9" :
        "text-indigo hover:bg-ink/5 sm:h-9 sm:border sm:border-line-strong sm:bg-surface"),
  };
  const content = <><Icon className="size-6 sm:hidden" /><span className="hidden sm:inline">{label}</span></>;
  return "href" in target ? <Link {...props} href={target.href}>{content}</Link> :
    <button type="button" {...props} {...target}>{content}</button>;
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={clsx("inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent", className)} />;
}

/** Filter chip. Selected = indigo 藍 (design/brand · Chip). */
export function Chip({
  active,
  onClick,
  children,
  className,
  ...rest
}: { active?: boolean; onClick?: () => void; children: React.ReactNode; className?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={clsx(
        "chip inline-flex h-9 shrink-0 items-center gap-1.5 px-4 text-sm font-medium",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

const toneClass = {
  warn: "bg-warn-soft text-warn",
  dark: "bg-ink text-accent-ink",
  muted: "bg-ink/5 text-ink-2",
  danger: "bg-danger-soft text-danger",
  outline: "border border-dashed border-line-control text-ink-2 bg-surface",
  ok: "bg-ok-soft text-ok",
  ai: "bg-ai-soft text-ai",
  sale: "bg-shu-soft text-shu",
} as const;

/** Status badge: always a word, colour only supports it (design/brand · Badge). */
export function Badge({ tone, children, className }: { tone: keyof typeof toneClass; children: React.ReactNode; className?: string }) {
  return <span className={clsx("inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium tracking-[0.02em]", toneClass[tone], className)}>{children}</span>;
}

/**
 * Hanko 判子 seal stamped on a photo: brush kanji + the Russian word (design/brand · Hanko). Decorative kanji,
 * the meaning is in the Russian word and the aria-label.
 */
const HANKO = {
  sold: { kanji: "売約済", ru: "продано", ink: false },
  reserved: { kanji: "予約", ru: "бронь", ink: true },
  sale: { kanji: "値下", ru: "скидка", ink: false },
  new: { kanji: "新", ru: "", ink: false },
  listed: { kanji: "出品", ru: "в продаже", ink: false },
} as const;

/** The seals a brand puts on its items (server: listings.dto LISTING_LABELS), with their kanji and word. */
export const SEALS = {
  brand: { kanji: "銘柄", ru: "бренд", label: "Бренд" },
  new: { kanji: "新作", ru: "новинка", label: "Новинка" },
  hit: { kanji: "人気", ru: "хит", label: "Хит" },
  original: { kanji: "正規", ru: "оригинал", label: "Оригинал" },
} as const;
export type SealKind = keyof typeof SEALS;

/**
 * A seal pressed in ink (globals.css .seal): each kind its own shape and colour — «бренд» tall cinnabar, «новинка»
 * wide sumi black, «хит» round indigo, «оригинал» cinnabar on white. `tilt` sets its lean; `stuck` adds a strip of
 * tape, as if stuck on by hand.
 */
export function Seal({ kind, className, tilt, stuck }: { kind: SealKind; className?: string; tilt?: number; stuck?: boolean }) {
  const s = SEALS[kind];
  return (
    <span
      role="img"
      aria-label={s.label}
      className={clsx("seal pointer-events-none select-none", stuck && "seal-stuck", className)}
      style={tilt != null ? ({ "--seal-tilt": `${tilt}deg` } as React.CSSProperties) : undefined}
    >
      <span className={`seal-face seal-face-${kind}`} aria-hidden>
        <span className="seal-kanji">{s.kanji}</span>
        <span className="seal-ru">{s.ru}</span>
      </span>
    </span>
  );
}

/** Inline verification badge for a brand name. */
export function VerifiedBrand() {
  return (
    <svg role="img" aria-label="Подтверждённый бренд" viewBox="0 0 24 24" className="size-[0.86em] shrink-0 text-indigo">
      <path fill="currentColor" d="M12 1a4 4 0 0 1 3.2 1.6 4 4 0 0 1 5.2 4 4 4 0 0 1 1 6.4 4 4 0 0 1-3.1 5.7 4 4 0 0 1-6.3 2.2 4 4 0 0 1-6.3-2.2A4 4 0 0 1 2.6 13a4 4 0 0 1 1-6.4 4 4 0 0 1 5.2-4A4 4 0 0 1 12 1Z" />
      <path d="m7.7 11.9 2.9 3 5.9-6.3" stroke="var(--surface)" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BrandSeal({ className }: { className?: string }) {
  return <Seal kind="brand" className={className} />;
}

export function Hanko({ kind, className }: { kind: keyof typeof HANKO; className?: string }) {
  const h = HANKO[kind];
  return (
    <span role="img" aria-label={h.ru || "Новое"} className={clsx("hanko pointer-events-none select-none", h.ink && "hanko-ink", !h.ru && "hanko-round", className)}>
      <span className="hanko-kanji" aria-hidden>
        {h.kanji}
      </span>
      {h.ru && (
        <span className="hanko-ru" aria-hidden>
          {h.ru}
        </span>
      )}
    </span>
  );
}

export function StatusBadge({ status, className }: { status: ListingStatus; className?: string }) {
  const b = LISTING_BADGE[status];
  return b ? (
    <Badge tone={b.tone} className={className}>
      {b.label}
    </Badge>
  ) : null;
}

export function DealBadge({ status, role }: { status: RequestStatus; role: "buyer" | "seller" }) {
  const s = DEAL_STATUS[status];
  return <Badge tone={s.tone}>{s[role]}</Badge>;
}

/**
 * A big choice tile in the style of the condition cards: a seal with a kanji, a title and a line of explanation;
 * the chosen one is dyed indigo. `fixed` shows the only option there is, as a fact rather than a choice.
 */
export function OptionCard({
  name,
  checked,
  onChange,
  seal,
  title,
  hint,
  aside,
  disabled,
  fixed,
  className,
}: {
  name?: string;
  checked?: boolean;
  onChange?: () => void;
  seal: string;
  title: React.ReactNode;
  hint?: React.ReactNode;
  /** Top-right corner: a scale, a count, a note. */
  aside?: React.ReactNode;
  disabled?: boolean;
  fixed?: boolean;
  className?: string;
}) {
  const on = fixed || checked;
  const body = (
    <>
      <span className="flex items-start justify-between gap-3">
        <span key={on ? "on" : "off"} aria-hidden className={clsx("cond-seal", on && !fixed && "stamp")}>
          {seal}
        </span>
        {aside && <span className="mt-1 text-xs opacity-75">{aside}</span>}
      </span>
      <span className="mt-3 block font-semibold leading-snug">{title}</span>
      {hint && <span className="mt-0.5 block text-sm leading-snug opacity-70">{hint}</span>}
    </>
  );
  if (fixed) return <div className={clsx("cond-card is-on cursor-default", className)}>{body}</div>;
  return (
    <label className={clsx("cond-card", on && "is-on", disabled && "cursor-not-allowed opacity-60", className)}>
      <input type="radio" name={name} disabled={disabled} className="sr-only" checked={!!checked} onChange={onChange} />
      {body}
    </label>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div aria-hidden className={clsx("skeleton rounded-lg", className)} style={style} />;
}

/**
 * Empty state on seigaiha waves with a vertical brush label (design/brand · EmptyState). Never an error where it's
 * simply empty. `kanji`: 古着 second-hand (wardrobe), 新着 new arrivals, お気に入り favourites, 市場 market.
 */
export function EmptyState({ title, hint, children, kanji = "古着", art }: { title: string; hint?: string; children?: React.ReactNode; kanji?: string; art?: React.ReactNode }) {
  return (
    <div className="waves my-4 flex flex-col items-center rounded-[28px] px-6 py-14 text-center">
      {art ?? (
        <span className="font-brush text-[15px] leading-none tracking-[0.2em] text-shu [writing-mode:vertical-rl]" aria-hidden>
          {kanji}
        </span>
      )}
      <p className="mt-4 max-w-md font-display text-2xl font-bold leading-tight tracking-[-0.005em] [text-wrap:balance]">{title}</p>
      {hint && <p className="mt-2 max-w-sm text-[15px] text-ink-2">{hint}</p>}
      {children && <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-16 text-center">
      <p className="font-display text-xl font-bold">{message}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>
          Повторить
        </Button>
      )}
    </div>
  );
}

/**
 * A labelled form row. The label is tied to the control even when the caller gives no `htmlFor`: an id is generated
 * and handed to the single child element (unless it has its own), and the error or hint is wired as its
 * aria-describedby, so screen readers read the label and the message with the field.
 */
export function Field({ label, error, hint, required, children, htmlFor }: {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  const auto = useId();
  const child = isValidElement<{ id?: string; "aria-describedby"?: string }>(children) ? children : null;
  const id = htmlFor ?? child?.props.id ?? auto;
  const noteId = `${auto}-note`;
  const note = error || hint ? noteId : undefined;
  const control =
    child && (child.props.id !== id || note)
      ? cloneElement(child, {
          id: child.props.id ?? (htmlFor ? undefined : id),
          "aria-describedby": [child.props["aria-describedby"], note].filter(Boolean).join(" ") || undefined,
        })
      : children;
  return (
    <div className="field flex flex-col gap-1.5" data-error={error ? "" : undefined}>
      <label htmlFor={child || htmlFor ? id : undefined} className="text-sm font-medium text-ink">
        {label}
        {required && <span className="text-danger"> ★</span>}
      </label>
      <FieldCaption.Provider value={{ label, required, note }}>{control}</FieldCaption.Provider>
      {error ? (
        <p id={noteId} className="text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        // The hint unfolds only while the field is being used, so a form at rest is just labels and inputs.
        <div className="field-hint">
          <p id={noteId} className="overflow-hidden text-sm text-muted">
            {hint}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Phones and tablets get 16 px: iOS Safari zooms the whole page into any field set smaller than that as soon as it is
 * focused (the sign-in sheet blew up past the screen edges). Фокус — как в Telegram: без свечения-кольца, просто
 * рамка на оттенок заметнее и чуть жирнее (1.5px).
 */
export const inputClass = (error?: string) =>
  clsx(
    // Толщина рамки постоянна: фокус подсвечивается цветом + полупиксельной внутренней тенью (без reflow внутри поля),
    // поэтому текст не «дёргается» при входе/выходе из поля.
    "h-11 w-full rounded-xl border bg-transparent px-3.5 text-[15px] outline-none pointer-coarse:text-base transition-[border-color,box-shadow] placeholder:text-muted hover:border-ink-2 focus-visible:border-ink focus-visible:shadow-[inset_0_0_0_0.5px_var(--ink)]",
    error ? "border-danger border-2" : "border-line-control",
  );

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { error?: string; caption?: string; plain?: boolean }>(function Input(
  { error, className, plain, caption, ...rest },
  ref,
) {
  if (plain || rest.type === "search") return <input ref={ref} className={clsx(inputClass(error), className)} aria-invalid={!!error || undefined} {...rest} />;
  return <FloatingInput caption={caption} ref={ref} className={clsx(inputClass(error), className)} aria-invalid={!!error || undefined} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: string; caption?: string }>(function Textarea(
  { error, className, ...rest },
  ref,
) {
  return (
    <FloatingTextarea
      ref={ref}
      // Геометрия многострочного поля (min-height, отступы, межстрочник) — в дефолтах компонента (globals.css):
      // здесь остаются только классы-коррекции конкретного места.
      className={clsx(inputClass(error), "h-auto", className)}
      aria-invalid={!!error || undefined}
      {...rest}
    />
  );
});

/** Modal on desktop, bottom sheet on mobile. Closes on Esc and backdrop click. */
/**
 * Bottom sheets on phones: a grab handle on top, and pulling the top part down closes the sheet (iOS style).
 * Spread `grab` on the handle + header area and put `panel` on the sheet itself. Mouse and wide screens are left alone.
 */
/**
 * Drag-to-dismiss physics for bottom sheets (phones): the sheet follows the finger 1:1, scrubs the scrim through
 * `--veil` on its overlay, and on release either flies out with the swipe's own speed or springs back. Capturing
 * mid-entrance freezes the running animation into the transform, so the sheet never telegraphs to the finger.
 *
 * Consumers put a dedicated scrim child inside their overlay:
 *   <div aria-hidden className="pointer-events-none absolute inset-0 bg-black/40 transition-opacity duration-300"
 *        style={{ opacity: "calc(1 - var(--veil, 0) * 0.6)" }} />
 * `--veil` (0…1) rises as the sheet travels down; the scrim breathes with the finger.
 */
export function useSheetDrag(onClose: () => void, open = true) {
  const panel = useRef<HTMLDivElement>(null);
  // Один жест: где палец стартовал, какой translateY был у панели в момент захвата, след скорости.
  const drag = useRef<{ pointer: number; y0: number; base: number; h: number; samples: Array<{ y: number; t: number }> } | null>(null);
  const closing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const closeRef = useRef(onClose);
  useLayoutEffect(() => { closeRef.current = onClose; });
  /** Скрим дышит прогрессом жеста: 0 — как открыто, 1 — как при закрытии. */
  const veil = (k: number) => {
    const ov = panel.current?.closest<HTMLElement>("[data-sheet-layer]") ?? panel.current?.parentElement;
    if (ov) ov.style.setProperty("--veil", Math.min(1, Math.max(0, k)).toFixed(3));
  };

  // Some sheets stay mounted between openings, including during their exit animation.
  useLayoutEffect(() => {
    const el = panel.current;
    closing.current = false;
    drag.current = null;
    if (open && el) {
      el.style.removeProperty("transition");
      el.style.removeProperty("transform");
      el.style.removeProperty("animation");
      veil(0);
    }
    return () => clearTimeout(timer.current);
  }, [open]);

  /** Резинка при подтягивании вверх: чем дальше, тем сопротивление сильнее. */
  const rubber = (d: number) => d / (1 + d / 140);

  /** Закончить жест: улететь со своей скоростью или вернуться. */
  const finish = (e: React.PointerEvent, cancelled = false) => {
    const el = panel.current;
    const d = drag.current;
    if (!el || !d || e.pointerId !== d.pointer) return;
    drag.current = null;
    const dy = cancelled ? 0 : Math.max(0, e.clientY - d.y0);
    const now = performance.now();
    const first = d.samples.find(sample => now - sample.t <= 110);
    const v = first ? (e.clientY - first.y) / Math.max(16, now - first.t) : 0;
    const dismiss = !cancelled && (dy > Math.min(140, d.h * 0.28) || (dy >= 24 && v > 0.6));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ms = reduced ? 0 : dismiss ? Math.round(Math.min(280, Math.max(120, (d.h - dy) / Math.max(v, 1)))) : 220;
    closing.current = dismiss;
    el.style.transition = "transform " + ms + "ms cubic-bezier(.22,.8,.32,1)";
    el.style.transform = "translateY(" + (dismiss ? d.h + 32 : 0) + "px)";
    veil(dismiss ? 1 : 0);
    timer.current = setTimeout(() => {
      if (panel.current !== el) return;
      if (dismiss) {
        closeRef.current();
        // A busy form may reject dismissal. Restore it if it is still open.
        timer.current = setTimeout(() => {
          if (panel.current !== el || !closing.current) return;
          closing.current = false;
          el.style.transform = "translateY(0)";
          veil(0);
        }, 60);
      } else {
        el.style.transition = "";
        el.style.transform = "";
      }
    }, ms);
  };

  const grab = {
    onPointerDown: (e: React.PointerEvent) => {
      const el = panel.current;
      if (!el || e.pointerType === "mouse" || window.matchMedia("(min-width: 768px)").matches) return;
      if (!open || closing.current || drag.current) return;
      if ((e.target as HTMLElement).closest("button, a, input, textarea, select")) return;
      // Захват посреди анимации входа: замораживаем текущее положение в инлайн-стилях, палец продолжает его.
      const m = getComputedStyle(el).transform;
      const base = m && m !== "none" ? new DOMMatrixReadOnly(m).f : 0;
      clearTimeout(timer.current);
      drag.current = { pointer: e.pointerId, y0: e.clientY, base, h: el.offsetHeight || 1, samples: [{ y: e.clientY, t: performance.now() }] };
      e.currentTarget.setPointerCapture(e.pointerId);
      el.style.animation = "none";
      el.style.transition = "none";
      el.style.transform = `translateY(${base}px)`;
    },
    onPointerMove: (e: React.PointerEvent) => {
      const el = panel.current;
      const d = drag.current;
      if (!el || !d || d.pointer !== e.pointerId) return;
      const raw = e.clientY - d.y0;
      const dy = raw > 0 ? raw : rubber(raw);
      const displaced = d.base + dy;
      el.style.transform = `translateY(${displaced.toFixed(1)}px)`;
      veil(displaced / d.h);
      // След скорости: держим последнее ~110 мс.
      const now = performance.now();
      d.samples.push({ y: e.clientY, t: now });
      while (d.samples.length > 2 && now - d.samples[0].t > 110) d.samples.shift();
    },
    onPointerUp: (e: React.PointerEvent) => finish(e),
    onPointerCancel: (e: React.PointerEvent) => finish(e, true),
    onLostPointerCapture: (e: React.PointerEvent) => finish(e, true),
  };
  return { panel, grab };
}

/** The light grey pill on top of a bottom sheet (phones only). */
export function SheetHandle() {
  return <div aria-hidden className="mx-auto mb-3 h-1.5 w-10 shrink-0 rounded-full bg-ink/15 md:hidden" />;
}

const FOCUSABLE =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), iframe, audio[controls], video[controls], [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"])';

/** The elements Tab can reach inside `root`, in document order (hidden ones left out). */
function focusables(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest("[inert]") && el.getClientRects().length > 0);
}

/**
 * Makes everything outside an open overlay inert and keeps Tab inside it. Each ancestor of the panel up to <body>
 * gets its siblings set `inert`, so it works the same for a portal at the end of <body> and for an overlay rendered
 * inside the page; screen readers and Tab then see only the overlay. Elements marked `data-modal-keep` (the toasts
 * with «Отменить») stay live. Only the elements this call made inert are restored, so a modal over a modal unwinds
 * cleanly. With `autoFocus`, focus moves in on open (see `initialFocus`) and returns to the opener on close.
 */
export function useModalFocus(open: boolean, panelRef: React.RefObject<HTMLElement | null>, { autoFocus = true }: { autoFocus?: boolean } = {}) {
  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    const opener = document.activeElement as HTMLElement | null;
    const made: HTMLElement[] = [];
    for (let node: HTMLElement = panel; node.parentElement && node !== document.body; node = node.parentElement) {
      for (const sib of node.parentElement.children) {
        if (sib === node || !(sib instanceof HTMLElement) || sib.inert || sib.hasAttribute("data-modal-keep")) continue;
        // Next's route announcer must keep announcing page changes.
        if (sib.tagName === "SCRIPT" || sib.tagName === "STYLE" || sib.tagName === "LINK" || sib.tagName === "NEXT-ROUTE-ANNOUNCER") continue;
        sib.setAttribute("inert", "");
        made.push(sib);
      }
    }
    if (autoFocus && !panel.contains(document.activeElement)) initialFocus(panel)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // A modal opened over this one makes this panel inert: then the top one keeps Tab, not this one.
      if (e.key !== "Tab" || !panel.isConnected || panel.closest("[inert]")) return;
      const list = focusables(panel);
      if (!list.length) {
        e.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      for (const el of made) el.removeAttribute("inert");
      if (autoFocus && opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, panelRef, autoFocus]);
}

/**
 * Where focus lands when a modal opens: an element marked autofocus, else the form's first field (so typing starts
 * right away), else the first focusable that is not the close ✕, else the ✕ itself.
 */
function initialFocus(panel: HTMLElement): HTMLElement | null {
  // A touch screen opens its keyboard for a focused field, and the keys covered half of the sheet before it was even
  // read (sign-in). There the sheet itself takes focus — screen readers still land in it — and the keyboard waits for
  // a tap on a field.
  if (window.matchMedia("(pointer: coarse)").matches) {
    if (!panel.hasAttribute("tabindex")) panel.tabIndex = -1;
    return panel;
  }
  const marked = panel.querySelector<HTMLElement>("[autofocus], [data-autofocus]");
  if (marked) return marked;
  const field = [...panel.querySelectorAll<HTMLElement>("form input, form textarea, form select")].find((el) => focusables(panel).includes(el));
  if (field) return field;
  const list = focusables(panel);
  return list.find((el) => !el.hasAttribute("data-modal-close")) ?? list[0] ?? null;
}

export function Modal({
  open,
  onClose,
  onBack,
  backLabel,
  headerAction,
  title,
  children,
  width = "max-w-md",
}: {
  open: boolean;
  onClose: () => void;
  onBack?: () => void;
  backLabel?: string;
  headerAction?: React.ReactNode;
  title?: string;
  children: React.ReactNode;
  width?: string;
}) {
  // Parents pass a fresh arrow each render; the effects below must not re-run for it (that used to steal focus from a
  // field after every keystroke), so they read the latest onClose through a ref.
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const { panel, grab } = useSheetDrag(onClose, open);
  const { mounted, closing } = usePresence(open);
  usePageScrollLock(mounted);
  useModalFocus(open, panel);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // Only the topmost dialog closes: one under another modal sits in an inert subtree (useModalFocus).
      if (e.key !== "Escape" || e.defaultPrevented || panel.current?.closest("[inert]")) return;
      e.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // panel is a stable ref object from useSheetDrag.
  }, [open, panel]);

  if (!mounted) return null;
  // Rendered at the end of <body>: a modal opened from inside a positioned panel (the chat, a deal card) must not be
  // painted under that panel's own layers.
  return createPortal(
    <div data-closing={closing || undefined} data-sheet-layer className="fade-in fixed inset-0 z-[60]" onMouseDown={onClose}>
      {/* Скрим отдельным слоем: useSheetDrag дышит им через --veil, пока палец тащит панель. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[var(--scrim)] transition-opacity duration-300 ease-out" style={{ opacity: "calc(1 - var(--veil, 0) * 0.6)" }} />
      <div data-sheet-viewport className="flex items-end justify-center md:items-center md:p-6">
        <div
          ref={panel}
          data-sheet-scroll
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          onMouseDown={(e) => e.stopPropagation()}
          className={clsx(
            "sheet-up relative isolate max-h-[90%] w-full overflow-y-auto overscroll-contain rounded-t-[28px] bg-surface p-6 pt-3 pb-[calc(1.5rem+var(--sheet-safe-bottom))] shadow-[var(--shadow-float)] md:rounded-[28px] md:pb-6 md:pt-6",
            width,
          )}
        >
          <div {...grab} className="-mx-6 touch-none bg-surface px-6 pb-4 max-md:sticky max-md:-top-3 max-md:z-10 max-md:-mt-3 max-md:pt-3 md:touch-auto">
            <SheetHandle />
            <div className="relative flex items-center justify-between gap-3">
              {onBack && <BackControl label={backLabel || "Назад"} onBack={onBack} className="-ml-2" />}
              {title ? <h2 id={titleId} className="flex-1 text-[22px] font-bold leading-tight">{title}</h2> : <span />}
              {headerAction}
              <button type="button" data-modal-close aria-label="Закрыть" onClick={onClose} className="-m-2 hidden shrink-0 rounded-full p-2 text-ink-2 hover:bg-ink/5 md:block">
                <IconX />
              </button>
            </div>
          </div>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---------- icons (inline, 1.6 stroke, round joins: design/brand · Iconography) ----------

const icon = (path: React.ReactNode, viewBox = "0 0 24 24") =>
  function Icon({ className = "size-5", filled }: { className?: string; filled?: boolean }) {
    return (
      <svg viewBox={viewBox} className={className} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {path}
      </svg>
    );
  };

const ArrowUpRight = icon(<path d="M5 19 19 5M6 5h13v13" />);
export function IconArrowUpRight() {
  return <ArrowUpRight className="inline-block size-[0.95em] shrink-0 align-[-0.1em]" />;
}

export const IconHeart = icon(<path d="M12 20s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 10c0 5.65-7 10-7 10Z" />);
export const IconBell = icon(<><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z" /><path d="M10 20a2 2 0 0 0 4 0" /></>);
export const IconSearch = icon(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>);
export const IconPlus = icon(<path d="M12 5v14M5 12h14" />);
export const IconPin = icon(<><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.4" /></>);
export const IconLocate = icon(<><circle cx="12" cy="12" r="6.5" /><circle cx="12" cy="12" r="2" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" /></>);
export const IconHome = icon(<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1Z" />);
export const IconHanger = icon(<><path d="M12 7.5a2 2 0 1 1 2-2c0 1-.8 1.5-2 2.3v1.2" /><path d="m12 9-8.5 6.2A1 1 0 0 0 4 17h16a1 1 0 0 0 .5-1.8Z" /></>);
export const IconTruck = icon(<><path d="M2.5 6.5h11v9.5h-11Z" /><path d="M13.5 9.5h4l3 3.5v3h-7" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>);
export const IconWallet = icon(<><path d="M17 5.5H6.5a2.5 2.5 0 0 0 0 5" /><path d="M4 8v9.5a2 2 0 0 0 2 2h14v-9H6.5" /><circle cx="16.2" cy="15" r="1.1" /></>);
export const IconBag = icon(<><path d="M5 8h14l-1 12H6Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>);
export const IconX = icon(<path d="M6 6l12 12M18 6 6 18" />);
const IconBook = icon(<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14" />);
const IconTrash = icon(<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />);
export const IconChevronLeft = icon(<path d="m15 5-7 7 7 7" />);

type Destination = { href: string; onBack?: never } | { href?: never; onBack: () => void };

export type BackProps = Destination & { label: string; className?: string };

export function BackControl({ label, href, onBack, className = "" }: BackProps) {
  const hint = label === "Назад" ? label : "Назад · " + label;
  const props = {
    title: hint,
    "aria-label": label,
    className: className + " grid size-11 shrink-0 place-items-center rounded-full bg-transparent text-ink transition-colors hover:bg-ink/5 hover:text-indigo focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo",
  };
  return onBack ? (
    <button type="button" {...props} onClick={onBack}><IconChevronLeft className="size-6" /></button>
  ) : (
    <Link {...props} href={href}><IconChevronLeft className="size-6" /></Link>
  );
}

export const IconChevronRight = icon(<path d="m9 5 7 7-7 7" />);
export const IconChevronDown = icon(<path d="m6 9 6 6 6-6" />);
export const IconEye = icon(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>);
export const IconEyeOff = icon(<path d="M3 3l18 18M9 5.5A10 10 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-3 4M6 7C3.4 9 2 12 2 12s3.5 7 10 7c1.8 0 3.5-.6 5-1.5M10 10a3 3 0 0 0 4 4" />);
export const IconPencil = icon(<><path d="M4 20h4L19 9l-4-4L4 16Z" /><path d="m13.5 6.5 4 4" /></>);
export const IconPhone = icon(<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />);
export const IconCamera = icon(<><path d="M4 8h3l2-2.5h6L17 8h3v11H4Z" /><circle cx="12" cy="13" r="3.5" /></>);
export const IconExpand = icon(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />);
export const IconShare = icon(<><path d="M12 4v11" /><path d="m7.5 8.5 4.5-4.5 4.5 4.5" /><path d="M5 13v6h14v-6" /></>);
export const IconCheck = icon(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const IconCheckCircle = icon(<><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.4 2.4 4.6-4.9" /></>);
export const IconFilter = icon(<path d="M4 6h16M7 12h10M10 18h4" />);
export const IconSort = icon(<><path d="M7 4v16M7 20l-3.5-3.5M7 20l3.5-3.5" /><path d="M17 20V4M17 4l-3.5 3.5M17 4l3.5 3.5" /></>);
export const IconMore = icon(<><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>);
/** Маленький флажок — «пожаловаться на отзыв». */
export const IconFlag = icon(<><path d="M5 21V4" /><path d="M5 4h13l-2.5 4L18 12H5" /></>);
/** Рукопожатие — завершённая сделка через ichiba. */
export const IconHandshake = icon(<><path d="m11 17-2.5 2.5a2 2 0 0 1-2.8-2.8L11 11.5l2.5 2.5" /><path d="m13.5 14 3-3a2.1 2.1 0 0 0-3-3l-1 1-3-1-4 4a2 2 0 0 0 0 2.8L8 17.5" /><path d="m14 7 3.5-3.5c.8-.8 2-.8 2.8 0L22 5.2l-4.5 4.6" /></>);
export const IconSparkle = icon(<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.9L12 18.5l-1.8-5.8L4.5 10.8 10.2 9Z" />);
export const IconMessage = icon(<path d="M5 5h14v10H9l-4 4Z" />);
export const IconReceipt = icon(<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z" /><path d="M9 8h6M9 12h6" /></>);
export const IconChart = icon(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>);
/** A price tag on a string: «Вторичка», the second-hand market. */
export const IconTag = icon(<><path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1a1 1 0 0 1 .7.3l7.3 7.3a1 1 0 0 1 0 1.4l-8.1 8.1a1 1 0 0 1-1.4 0l-7.3-7.3a1 1 0 0 1-.3-.7Z" /><circle cx="8.2" cy="8.2" r="1.4" /></>);
export const IconUsers = icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></>);
export const IconSettings = icon(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></>);
