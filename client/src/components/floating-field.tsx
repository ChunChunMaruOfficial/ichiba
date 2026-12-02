"use client";

import { createContext, forwardRef, useContext, useId } from "react";
import clsx from "clsx";

export const FieldCaption = createContext<{ label: string; required?: boolean; note?: string } | null>(null);

type Props = Pick<React.InputHTMLAttributes<HTMLInputElement>, "id" | "aria-label" | "aria-describedby" | "className" | "placeholder" | "required"> & { caption?: string };

function useCaption(props: Props) {
  const field = useContext(FieldCaption);
  const id = useId();
  const caption = props.caption || field?.label || props["aria-label"] || "Текст";
  const required = props.required || field?.required;
  const classes = (props.className ?? "").split(/\s+/);
  // Sizing and margins belong to the flex/grid item. Typography and padding stay on the native control.
  const layout = /^(?:flex-1|basis-\S+|max-w-\S+|m[blrtxy]?-\S+|col-start-\d+|row-start-\d+)$/;
  const inset = classes.filter(c => /^(?:px|pl|pr)-/.test(c));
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
    label: <span aria-hidden="true" className={clsx("floating-caption", inset)} title={caption}>
      {required && <span className="text-danger">★ </span>}{caption}
    </span>,
  };
}

export const FloatingInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { caption?: string }>(function FloatingInput({ caption, ...props }, ref) {
  const { shell, control, label } = useCaption({ ...props, caption });
  return <span className={shell}><input {...props} {...control} ref={ref} />{label}</span>;
});

export const FloatingTextarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { caption?: string }>(function FloatingTextarea({ caption, ...props }, ref) {
  const { shell, control, label } = useCaption({ ...props, caption });
  return <span className={shell}><textarea {...props} {...control} ref={ref} />{label}</span>;
});
