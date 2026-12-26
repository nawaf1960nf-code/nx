"use client";

import { useCallback, useMemo, useRef, type ReactNode } from "react";
import BodyFallback2D from "@/components/body/body-fallback-2d";
import { useBodyColors } from "@/components/body/body-colors";
import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import { cn } from "@/components/ui";
import type { Localized, MuscleId, SetLog, Sex, Target, Unit } from "@/lib/domain/types";
import { formatReason, type Reason, type ReasonVariant } from "@/lib/engine";
import type { Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { MAX_WEIGHT_G, formatSetWeight, formatWeight } from "@/lib/units";
import { formatClock } from "@/lib/workout/timer";

/** نص ثنائي اللغة مع رجوع للعربي: نصوص برنامج المالك عربية فقط. */
export function useText(): (text: Localized | undefined | null) => string {
  const { locale } = useT();
  return useCallback((text) => (text ? (locale === "en" && text.en ? text.en : text.ar || text.en) : ""), [locale]);
}

const VARIANT: Record<string, ReasonVariant> = { "ar-m": "arM", "ar-f": "arF", en: "en" };

/** سبب المحرك كنص بصيغة المستخدم ووحدته، والمعرّفات بأسمائها. */
export function useReasonText(unit: Unit, names?: (id: string) => Localized | undefined): (reason: Reason) => string {
  const { voice, locale } = useT();
  return useCallback(
    (reason: Reason) =>
      formatReason(reason, VARIANT[voice] ?? "arM", {
        formatWeight: (grams) => formatWeight(grams, unit, { withUnit: true, locale }),
        resolveVar: (name, value) => {
          if (typeof value !== "string") return undefined;
          if (name === "muscle" && value in MUSCLE_NAMES) return MUSCLE_NAMES[value as MuscleId][locale];
          if (name === "exerciseId" || name === "alternativeId") {
            const n = names?.(value);
            return n ? (locale === "en" && n.en ? n.en : n.ar) : undefined;
          }
          return undefined;
        },
      }),
    [voice, locale, unit, names],
  );
}

type T = Translator["t"];

/** «6–8 تكرار»، «30–45 ث لكل جهة»، «20–25 د»، «40 م لكل يد». */
export function targetText(t: T, target: Target): string {
  const side = "perSide" in target && target.perSide ? ` ${t(`workout.per.${target.perSide}`)}` : "";
  if (target.kind === "reps") {
    return (target.min === target.max ? t("workout.target.repsFixed", { n: target.min }) : t("workout.target.reps", { min: target.min, max: target.max })) + side;
  }
  if (target.kind === "time") {
    const minutes = target.seconds >= 120 && target.seconds % 60 === 0 && (target.maxSeconds ?? 0) % 60 === 0;
    const a = minutes ? target.seconds / 60 : target.seconds;
    const b = target.maxSeconds ? (minutes ? target.maxSeconds / 60 : target.maxSeconds) : null;
    const base = b ? t(minutes ? "workout.target.minRange" : "workout.target.secRange", { min: a, max: b }) : t(minutes ? "workout.target.min" : "workout.target.sec", { n: a });
    return (target.approx ? t("workout.target.approx", { text: base }) : base) + side;
  }
  if (target.kind === "distance") {
    return (target.maxMeters ? t("workout.target.metersRange", { min: target.meters, max: target.maxMeters }) : t("workout.target.meters", { n: target.meters })) + side;
  }
  return t("workout.target.amrap");
}

/** الراحة: «2–3 د» أو «60 ث». */
/** أقصى قيمة في خانة الوزن بوحدة العرض: نفس حد القاعدة (1000 كجم) في الوحدتين، أي 2204 رطل. */
export function maxWeightField(unit: Unit): number {
  return unit === "kg" ? MAX_WEIGHT_G / 1000 : Math.floor(MAX_WEIGHT_G / 453.59237);
}

/** سطر «خلّ بالخزان»: مدى فقط إذا اختلف الحدّان، وإلا رقم واحد («خلّ بالخزان: 3» لا «3 إلى 3»). */
export function rirText(t: T, item: { rir?: number; rirRange?: { min: number; max: number } }): string | null {
  if (item.rirRange && item.rirRange.max > item.rirRange.min) return t("workout.rirRange", { min: item.rirRange.min, max: item.rirRange.max });
  const single = item.rirRange ? item.rirRange.min : item.rir;
  return single !== undefined ? t("workout.rirTarget", { n: single }) : null;
}

export function restText(t: T, restSec: number, range?: { min: number; max: number }): string {
  const fmt = (sec: number) => (sec >= 120 && sec % 60 === 0 ? { minutes: true, n: sec / 60 } : { minutes: false, n: sec });
  if (range && range.max > range.min) {
    const a = fmt(range.min);
    const b = fmt(range.max);
    if (a.minutes && b.minutes) return t("workout.target.minRange", { min: a.n, max: b.n });
    return t("workout.target.secRange", { min: range.min, max: range.max });
  }
  const one = fmt(restSec);
  return t(one.minutes ? "workout.target.min" : "workout.target.sec", { n: one.n });
}

/** قيمة مجموعة مسجلة: «80 × 8»، «24 كجم · 40 م»، «0:45». */
export function SetValue({ set, unit, className, withUnit = true }: { set: Pick<SetLog, "weightG" | "enteredValue" | "enteredUnit" | "reps" | "durationSec" | "distanceM">; unit: Unit; className?: string; withUnit?: boolean }) {
  const { t, locale } = useT();
  const weight = set.weightG !== null && set.weightG > 0 ? formatSetWeight(set, unit, { withUnit: false, locale }) : null;
  const parts: ReactNode[] = [];
  if (weight) {
    parts.push(
      <span key="w" className="whitespace-nowrap">
        <bdi dir="ltr" data-num="" translate="no">
          {weight}
        </bdi>
        {withUnit && <span className="ms-1 text-[0.6em] font-medium text-muted">{t(unit === "kg" ? "unit.kg" : "unit.lb")}</span>}
      </span>,
    );
  }
  if (set.reps !== null) {
    parts.push(
      weight ? (
        <span key="r" className="whitespace-nowrap">
          <span aria-hidden="true" className="mx-1 font-medium text-muted">
            ×
          </span>
          <span className="sr-only"> × </span>
          <bdi dir="ltr" data-num="" translate="no">
            {set.reps}
          </bdi>
        </span>
      ) : (
        <span key="r">{t("workout.value.reps", { n: set.reps })}</span>
      ),
    );
  }
  if (set.distanceM !== null && set.distanceM > 0) {
    parts.push(
      <span key="d" className="whitespace-nowrap">
        {parts.length > 0 && <span className="mx-1.5 text-muted">·</span>}
        {t("workout.target.meters", { n: set.distanceM })}
      </span>,
    );
  }
  if (set.durationSec !== null && set.durationSec > 0) {
    parts.push(
      <span key="t" className="whitespace-nowrap">
        {parts.length > 0 && <span className="mx-1.5 text-muted">·</span>}
        <bdi dir="ltr" data-num="" translate="no">
          {formatClock(set.durationSec)}
        </bdi>
      </span>,
    );
  }
  return <span className={cn("tabular-nums", className)}>{parts.length ? parts : "–"}</span>;
}

/** ساعة مؤقت بأرقام ثابتة العرض. */
export function Clock({ seconds, className }: { seconds: number; className?: string }) {
  return (
    <bdi data-num="" dir="ltr" translate="no" className={cn("whitespace-nowrap font-display font-extrabold tabular-nums", className)}>
      {formatClock(seconds)}
    </bdi>
  );
}

/** رسمان صغيران (أمام وخلف) بالعضلات المستهدفة. للعرض فقط. */
export function MusclePair({ sex, primary, secondary, className, label }: { sex: Sex; primary: readonly MuscleId[]; secondary: readonly MuscleId[]; className?: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const colors = useBodyColors(ref);
  const highlight = useMemo(() => ({ primary, secondary }), [primary, secondary]);
  return (
    <div ref={ref} role="img" aria-label={label} className={cn("flex items-stretch justify-center gap-2", className)}>
      {(["front", "back"] as const).map((side) => (
        <BodyFallback2D key={side} sex={sex} side={side} colors={colors} highlight={highlight} interactive={false} label="" className="h-full min-h-0 w-auto min-w-0 max-w-[50%] flex-1" />
      ))}
    </div>
  );
}

export function muscleNames(ids: readonly MuscleId[], locale: "ar" | "en"): string {
  return ids.map((id) => MUSCLE_NAMES[id][locale]).join(locale === "ar" ? "، " : ", ");
}

/** سطر «تسمية: قيمة» صغير. */
export function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-display text-lg font-bold leading-snug">{children}</dd>
    </div>
  );
}
