"use client";

import { createContext, forwardRef, useContext, useId, useLayoutEffect, useRef } from "react";
import clsx from "clsx";

export const FieldCaption = createContext<{ label: string; required?: boolean; note?: string } | null>(null);

type Props = Pick<React.InputHTMLAttributes<HTMLInputElement>, "id" | "aria-label" | "aria-describedby" | "className" | "placeholder" | "required"> & { caption?: string };

export function useCaption(props: Props, enabled = true) {
  const field = useContext(FieldCaption);
  const id = useId();
  const labelRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!enabled) return;
    const label = labelRef.current!;
    const shell = label.parentElement!;
    // Follow font loading, the float animation and truncation in narrow fields.
    const measure = () => shell.style.setProperty("--caption-width", `${label.offsetWidth}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(label, { box: "border-box" });
    return () => observer.disconnect();
  }, [enabled]);
  const caption = props.caption || field?.label || props["aria-label"] || "Текст";
  const required = props.required ?? field?.required;
  const classes = (props.className ?? "").split(/\s+/);
  // Sizing and margins belong to the flex/grid item. Typography and padding stay on the native control.
  const layout = /^(?:flex-1|basis-\S+|max-w-\S+|m[blrtxy]?-\S+|col-start-\d+|row-start-\d+)$/;
  return {
    shell: clsx("floating-field", classes.filter(c => layout.test(c)), classes.includes("h-full") && "h-full"),
    control: {
      id: props.id ?? id,
      className: clsx("floating-control", classes.filter(c => !layout.test(c))),
      placeholder: props.placeholder || " ",
      "aria-label": props["aria-label"] || caption,
      "aria-required": required || undefined,
      "aria-describedby": props["aria-describedby"] ?? field?.note,
      "data-example": props.placeholder && props.placeholder !== caption ? "" : undefined,
    },
    label: <span ref={labelRef} aria-hidden="true" className="floating-caption" title={caption}>
      {required && <span className="text-danger">★ </span>}{caption}
    </span>,
  };
}

/** Native picker for forms that rely on the browser's option and change-event handling. */
export function FloatingSelect({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const { shell, control, label } = useCaption({
    id: props.id, "aria-label": props["aria-label"], "aria-describedby": props["aria-describedby"],
  });
  return (
    <span className={shell}>
      <select {...props} id={control.id} aria-label={control["aria-label"]} aria-describedby={control["aria-describedby"]}
        data-filled=""
        className={clsx("floating-control appearance-none rounded-xl border border-line-control pr-11 text-[15px] outline-none transition-[border-color,box-shadow] hover:border-ink-2 focus:border-ink", className)} />
      {label}
      <svg aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-ink-2" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m6 9 6 6 6-6" />
      </svg>
    </span>
  );
}

export const FloatingInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { caption?: string }>(function FloatingInput({ caption, ...props }, ref) {
  const { shell, control, label } = useCaption({ ...props, caption });
  return <span className={shell}><input {...props} {...control} ref={ref} />{label}</span>;
});

export const FloatingTextarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { caption?: string }>(function FloatingTextarea({ caption, ...props }, ref) {
  const { shell, control, label } = useCaption({ ...props, caption });
  return <span className={shell}><textarea {...props} {...control} ref={ref} />{label}</span>;
});
