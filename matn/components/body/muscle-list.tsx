"use client";

import { MUSCLES, type MuscleId } from "@/lib/domain/types";
import { useBodyT } from "./body-messages";
import { MUSCLE_NAMES } from "./muscle-names";
import type { BodyHighlight } from "./body-types";

export interface MuscleListProps {
  selected: readonly MuscleId[];
  highlight?: BodyHighlight;
  onToggle?: (muscle: MuscleId) => void;
  /** sr-only: مخفية بصريًا وتظهر عند التركيز بلوحة المفاتيح. visible: ظاهرة دائمًا. */
  mode?: "sr-only" | "visible";
  className?: string;
}

/**
 * قائمة نصية بكل العضلات كأزرار، متزامنة مع الاختيار في المجسم.
 * هي الطريق لقارئ الشاشة ولوحة المفاتيح، فالمجسم نفسه (canvas) لا يُقرأ.
 */
export function MuscleList({ selected, highlight, onToggle, mode = "sr-only", className }: MuscleListProps) {
  const { t, locale } = useBodyT();
  const hidden = mode === "sr-only";
  return (
    <ul
      aria-label={t("body.list.label")}
      data-body-list=""
      className={[
        hidden
          ? "sr-only focus-within:not-sr-only focus-within:absolute focus-within:inset-x-2 focus-within:top-2 focus-within:z-10 focus-within:max-h-[80%] focus-within:overflow-auto focus-within:rounded-lg focus-within:border focus-within:border-border focus-within:bg-surface focus-within:p-2 focus-within:shadow-e2"
          : "",
        "flex flex-wrap gap-2",
        className ?? "",
      ].join(" ")}
    >
      {MUSCLES.map((id) => {
        const pressed = selected.includes(id);
        const role = highlight?.primary.includes(id) ? t("body.list.primary") : highlight?.secondary.includes(id) ? t("body.list.secondary") : null;
        const name = MUSCLE_NAMES[id][locale];
        return (
          <li key={id}>
            {onToggle ? (
              <button
                type="button"
                aria-pressed={pressed}
                data-muscle={id}
                onClick={() => onToggle(id)}
                className={[
                  "min-h-touch rounded-full border px-4 text-sm transition-ui",
                  pressed ? "border-border-strong bg-accent-soft font-bold text-fg" : "border-border bg-surface font-medium text-muted hover:text-fg",
                ].join(" ")}
              >
                {name}
                {role && <span className="ms-1 text-subtle">({role})</span>}
              </button>
            ) : (
              <span data-muscle={id} className="inline-flex min-h-[2rem] items-center rounded-full border border-border px-3 text-sm text-muted">
                {name}
                {role && <span className="ms-1 text-subtle">({role})</span>}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
