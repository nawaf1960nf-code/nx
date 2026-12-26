"use client";

import { useId, type ReactNode } from "react";
import { cn } from "./cn";

export interface SegmentOption<V extends string | number> {
  value: V;
  label: string;
  icon?: ReactNode;
  /** يخفي النص بصريًا (أيقونة فقط) ويبقيه لقارئ الشاشة. */
  iconOnly?: boolean;
}

export interface SegmentedControlProps<V extends string | number> {
  /** اسم المجموعة لقارئ الشاشة. */
  label: string;
  options: ReadonlyArray<SegmentOption<V>>;
  /** null = لم يُختر شي بعد (سؤال بلا جواب). */
  value: V | null;
  onChange: (value: V) => void;
  size?: "md" | "lg";
  className?: string;
}

/**
 * اختيار واحد من 2-4 خيارات. مبني على أزرار راديو أصلية: الأسهم تتبع اتجاه
 * الكتابة تلقائيًا، وقارئ الشاشة يعلن «1 من 3».
 */
export function SegmentedControl<V extends string | number>({
  label,
  options,
  value,
  onChange,
  size = "md",
  className,
}: SegmentedControlProps<V>) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex gap-1 rounded-lg bg-sunken p-1", className)}>
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <label
            key={String(option.value)}
            className={cn(
              "relative flex min-w-0 flex-1 cursor-pointer select-none items-center justify-center gap-1.5 rounded-md border px-2 text-center transition-ui",
              "has-[:focus-visible]:outline-[0.1875rem] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring has-[:focus-visible]:outline-solid",
              size === "lg" ? "min-h-touch-lg text-base" : "min-h-touch text-sm",
              // الحالة المختارة لا تعتمد على اللون وحده: حد + ظل + خط أثقل.
              checked
                ? "border-border-strong bg-surface font-bold text-fg shadow-e1"
                : "border-transparent font-medium text-muted hover:text-fg active:bg-border",
            )}
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={checked}
              onChange={() => onChange(option.value)}
            />
            {option.icon && (
              <span className="size-5 shrink-0 [&>svg]:size-full" aria-hidden="true">
                {option.icon}
              </span>
            )}
            <span className={cn("min-w-0 truncate", option.iconOnly && "sr-only")}>{option.label}</span>
          </label>
        );
      })}
    </div>
  );
}
