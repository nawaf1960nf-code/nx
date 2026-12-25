"use client";

import { CircleAlert } from "lucide-react";
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";

/* أنواع محتواها لاتيني دائمًا: نكتبها من اليسار حتى لا تنقلب العلامات (@ . +). */
const LTR_TYPES = new Set(["email", "url", "tel", "number", "password"]);

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  /** يخفي العنوان بصريًا ويبقيه لقارئ الشاشة. */
  hideLabel?: boolean;
  hint?: ReactNode;
  /** رسالة الخطأ: ماذا حصل وماذا يفعل المستخدم. */
  error?: ReactNode;
  /** عنصر في نهاية الحقل (زر إظهار كلمة السر، وحدة). */
  trailing?: ReactNode;
}

export function Input({ label, hideLabel, hint, error, trailing, className, type = "text", disabled, ...rest }: InputProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;
  const ltr = LTR_TYPES.has(type);

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className={cn("text-sm font-medium text-fg", hideLabel && "sr-only")}>
        {label}
      </label>
      <div
        className={cn(
          "flex min-h-touch-lg items-center gap-1 rounded-md border bg-surface pe-1 transition-ui",
          "has-[input:focus-visible]:outline-[0.1875rem] has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring has-[input:focus-visible]:outline-solid",
          error ? "border-danger" : "border-border-strong hover:border-fg",
          disabled && "border-transparent bg-sunken hover:border-transparent",
        )}
      >
        <input
          {...rest}
          id={id}
          type={type}
          disabled={disabled}
          dir={ltr ? "ltr" : rest.dir}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "min-h-touch-lg min-w-0 flex-1 rounded-md bg-transparent px-4 text-base text-fg outline-none placeholder:text-subtle disabled:text-subtle",
            // الحقل اللاتيني داخل واجهة عربية يصطف يمينًا مع عنوانه.
            ltr && "rtl:text-right",
          )}
        />
        {trailing}
      </div>
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 text-sm text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
