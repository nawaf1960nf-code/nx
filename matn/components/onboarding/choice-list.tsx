"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/components/ui";

export interface ChoiceOption<V extends string | number> {
  value: V;
  label: string;
  description?: string;
  icon?: ReactNode;
}

export interface ChoiceListProps<V extends string | number> {
  /** اسم المجموعة لقارئ الشاشة (نص السؤال). */
  label: string;
  options: ReadonlyArray<ChoiceOption<V>>;
  selected: ReadonlyArray<V>;
  onPick: (value: V) => void;
  /** بادئة data-testid لكل خيار. */
  testId: string;
  columns?: 1 | 2;
  disabled?: boolean;
}

/** خيارات كبيرة، سؤال واحد في الشاشة. المختار يتميّز بحد وعلامة لا باللون وحده. */
export function ChoiceList<V extends string | number>({ label, options, selected, onPick, testId, columns = 1, disabled }: ChoiceListProps<V>) {
  return (
    <div role="group" aria-label={label} className={cn("grid gap-2.5", columns === 2 ? "grid-cols-2" : "grid-cols-1")}>
      {options.map((option) => {
        const on = selected.includes(option.value);
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            data-testid={`${testId}-${option.value}`}
            onClick={() => onPick(option.value)}
            className={cn(
              "flex min-h-touch-xl w-full select-none items-center gap-3 rounded-2xl border px-4 py-3 text-start transition-ui active:scale-[0.99]",
              on ? "border-fg bg-surface shadow-e1" : "border-border-strong bg-surface hover:bg-sunken active:bg-border",
            )}
          >
            {option.icon && (
              <span className="size-7 shrink-0 text-muted [&>svg]:size-full" aria-hidden="true">
                {option.icon}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block font-display text-lg font-bold">{option.label}</span>
              {option.description && <span className="mt-0.5 block text-sm text-muted">{option.description}</span>}
            </span>
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border", on ? "border-fg bg-fg text-bg" : "border-border-strong text-transparent")} aria-hidden="true">
              <Check className="size-4" strokeWidth={3} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
