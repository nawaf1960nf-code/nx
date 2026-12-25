"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";

export interface ToggleProps {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/** مفتاح تشغيل/إيقاف. السطر كله هدف لمس واحد، والمقبض ينتقل لجهة نهاية السطر. */
export function Toggle({ label, hint, checked, onChange, disabled = false, className }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "group flex min-h-touch-lg w-full select-none items-center justify-between gap-4 rounded-md py-2 text-start transition-ui",
        "disabled:pointer-events-none",
        className,
      )}
    >
      <span className="min-w-0">
        <span className={cn("block font-medium", disabled ? "text-subtle" : "text-fg")}>{label}</span>
        {hint && <span className={cn("block text-sm", disabled ? "text-subtle" : "text-muted")}>{hint}</span>}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border p-0.5 transition-ui",
          checked ? "border-transparent bg-accent" : "border-border-strong bg-sunken",
          disabled && "border-transparent bg-sunken opacity-60",
        )}
      >
        <span
          className={cn(
            "flex size-6 items-center justify-center rounded-full shadow-e1 transition-ui",
            checked
              ? "bg-on-accent text-accent ltr:translate-x-6 rtl:-translate-x-6"
              : "bg-border-strong text-transparent",
          )}
        >
          <Check className="size-4" strokeWidth={3.5} />
        </span>
      </span>
    </button>
  );
}
