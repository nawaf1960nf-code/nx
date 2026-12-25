"use client";

import { Check } from "lucide-react";
import { useRef } from "react";
import BodyFallback2D from "@/components/body/body-fallback-2d";
import { useBodyColors } from "@/components/body/body-colors";
import { cn } from "@/components/ui";
import type { Sex } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";

const OPTIONS: readonly Sex[] = ["male", "female"];

/** أول سؤال: بطاقتان كبيرتان بمجسم كل جنس (نفس الرسم المستخدم في باقي التطبيق). */
export function SexCards({ value, onPick, disabled }: { value: Sex | null; onPick: (sex: Sex) => void; disabled?: boolean }) {
  const { t } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const colors = useBodyColors(ref);
  return (
    <div ref={ref} role="group" aria-label={t("onb.sex.q")} className="grid grid-cols-2 gap-3">
      {OPTIONS.map((sex) => {
        const on = value === sex;
        return (
          <button
            key={sex}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            data-testid={`sex-${sex}`}
            onClick={() => onPick(sex)}
            className={cn(
              "relative flex min-w-0 select-none flex-col items-center gap-2 rounded-2xl border px-2 pb-4 pt-5 transition-ui active:scale-[0.98]",
              on ? "border-fg bg-surface shadow-e1" : "border-border-strong bg-surface hover:bg-sunken active:bg-border",
            )}
          >
            <span className={cn("absolute end-3 top-3 flex size-7 items-center justify-center rounded-full border", on ? "border-fg bg-fg text-bg" : "border-border-strong text-transparent")} aria-hidden="true">
              <Check className="size-4" strokeWidth={3} />
            </span>
            <BodyFallback2D sex={sex} side="front" colors={colors} interactive={false} label={t(sex === "male" ? "onb.sex.figure.male" : "onb.sex.figure.female")} className="h-44 w-full sm:h-56" />
            <span className="font-display text-xl font-extrabold">{t(sex === "male" ? "onb.sex.male" : "onb.sex.female")}</span>
          </button>
        );
      })}
    </div>
  );
}
