"use client";

import { useCallback } from "react";
import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import type { Resolve } from "@/lib/coach/answer";
import type { MuscleId } from "@/lib/domain/types";
import { formatReason, type Reason } from "@/lib/engine";
import { useT } from "@/lib/i18n/react";
import { useUnit } from "@/lib/session/settings";
import { formatWeight } from "@/lib/units";
import { dateForDisplay } from "@/lib/workout/dates";

const VARIANT = { "ar-m": "arM", "ar-f": "arF", en: "en" } as const;

/**
 * يحوّل سبب المحرك إلى نص بصيغة الخطاب الحالية، ويبدّل المعرّفات (تمرين/يوم/خانة) بأسمائها.
 * نفس فكرة useReasonText في شاشة التمرين، مع أسماء الأيام وتواريخ الخانات التي يحتاجها التقويم والمدرب.
 */
export function useCoachReason(): (reason: Reason, resolve?: Resolve) => string {
  const { voice, locale, date } = useT();
  const unit = useUnit();
  return useCallback(
    (reason: Reason, resolve?: Resolve) =>
      formatReason(reason, VARIANT[voice] ?? "arM", {
        formatWeight: (grams) => formatWeight(grams, unit, { withUnit: true, locale }),
        resolveVar: (name, value) => {
          const key = String(value);
          if (name === "muscle" && key in MUSCLE_NAMES) return MUSCLE_NAMES[key as MuscleId][locale];
          if (name === "index" && resolve?.dates?.[key]) return date(dateForDisplay(resolve.dates[key]), { weekday: "long", timeZone: "UTC" });
          const n = resolve?.names?.[key];
          if (n) return locale === "en" && n.en ? n.en : n.ar;
          return undefined;
        },
      }),
    [voice, locale, unit, date],
  );
}

/** سطر السبب: «ليش؟» ثم نص المحرك. */
export function ReasonLine({ reason, resolve, className }: { reason: Reason; resolve?: Resolve; className?: string }) {
  const { t } = useT();
  const text = useCoachReason();
  return (
    <p className={className ?? "text-sm text-muted"} data-testid="reason-line" data-reason={reason.key}>
      <span className="font-bold text-fg">{t("coach.why")}</span> <span dir="auto">{text(reason, resolve)}</span>
    </p>
  );
}
