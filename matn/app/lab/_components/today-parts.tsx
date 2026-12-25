"use client";

import { BatteryMedium, Check, MoonStar, Activity } from "lucide-react";
import type { ReactNode } from "react";
import type { Readiness } from "@/lib/domain/types";
import { Tag, cn } from "@/components/ui";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { DEMO_TODAY, DEMO_TOTAL_SETS } from "../_demo/data";
import { BodyFigure } from "./body-figure";

export type ReadinessKey = keyof Readiness;
export type Level = 1 | 2 | 3;
export type ReadinessDraft = Partial<Record<ReadinessKey, Level>>;

export const READINESS_QUESTIONS: ReadonlyArray<{ key: ReadinessKey; label: MessageKey; icon: ReactNode }> = [
  { key: "sleep", label: "readiness.sleep", icon: <MoonStar /> },
  { key: "fatigue", label: "readiness.fatigue", icon: <BatteryMedium /> },
  { key: "soreness", label: "readiness.soreness", icon: <Activity /> },
];

export const LEVELS: ReadonlyArray<Level> = [1, 2, 3];

export function levelKey(key: ReadinessKey, level: Level): MessageKey {
  return `readiness.${key}.${level}` as MessageKey;
}

export function answeredCount(draft: ReadinessDraft): number {
  return READINESS_QUESTIONS.filter((question) => draft[question.key] !== undefined).length;
}

const MUSCLE_LABEL = {
  chest: "muscle.chest",
  front_delts: "muscle.front_delts",
  side_delts: "muscle.side_delts",
  triceps: "muscle.triceps",
} as const satisfies Record<string, MessageKey>;

export function useDemoMuscles() {
  const { t } = useT();
  const primary = DEMO_TODAY.primary.map((id) => t(MUSCLE_LABEL[id]));
  const secondary = DEMO_TODAY.secondary.map((id) => t(MUSCLE_LABEL[id]));
  return { primary, secondary, alt: t("today.body.alt", { muscles: [...primary, ...secondary].join("، ") }) };
}

/** وسوم العضلات: الأساسية بلون مميز وعلامة، والمساعدة محايدة. */
export function MuscleTags({ className }: { className?: string }) {
  const { t } = useT();
  const { primary, secondary } = useDemoMuscles();
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)} aria-label={t("today.muscles")}>
      {primary.map((name) => (
        <li key={name}>
          <Tag tone="accent">{name}</Tag>
        </li>
      ))}
      {secondary.map((name) => (
        <li key={name}>
          <Tag>
            {name}
            <span className="sr-only"> ({t("today.muscles.secondary")})</span>
          </Tag>
        </li>
      ))}
    </ul>
  );
}

/** الرسمان (أمام وخلف) جنبًا إلى جنب. الارتفاع يحدده الأب. */
export function BodyPair({ className }: { className?: string }) {
  const { t } = useT();
  const { alt } = useDemoMuscles();
  return (
    <div role="img" aria-label={alt} className={cn("flex items-stretch justify-center gap-4", className)}>
      {(["front", "back"] as const).map((view) => (
        <div key={view} className="flex min-h-0 min-w-0 flex-col items-center gap-1">
          <BodyFigure view={view} primary={DEMO_TODAY.primary} secondary={DEMO_TODAY.secondary} className="min-h-0 max-w-full flex-1" />
          <span className="text-xs text-muted" aria-hidden="true">
            {t(view === "front" ? "today.body.front" : "today.body.back")}
          </span>
        </div>
      ))}
    </div>
  );
}

export interface StatsProps {
  className?: string;
  /** حجم الرقم. */
  size?: "md" | "lg";
}

/** المدة / التمارين / المجموعات: رقم كبير وعنوانه. */
export function Stats({ className, size = "md" }: StatsProps) {
  const { t } = useT();
  const stats = [
    { label: t("today.duration"), value: DEMO_TODAY.estMinutes, unit: t("unit.min.short") },
    { label: t("today.exercises"), value: DEMO_TODAY.exercises.length },
    { label: t("today.sets"), value: DEMO_TOTAL_SETS },
  ];
  return (
    <dl className={cn("flex", className)}>
      {stats.map((stat) => (
        <div key={stat.label} className="flex-1 border-s border-border ps-4 first:border-s-0 first:ps-0">
          <dt className="text-sm text-muted">{stat.label}</dt>
          <dd className={cn("font-display font-extrabold leading-tight", size === "lg" ? "text-3xl" : "text-2xl")}>
            <Num value={stat.value} />
            {stat.unit && <span className="ms-1 font-sans text-sm font-medium text-muted">{stat.unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** «الأسبوع 3 من 16» + المرحلة. */
export function WeekLine({ className }: { className?: string }) {
  const { t, pick, date } = useT();
  const today = new Date(DEMO_TODAY.dateISO);
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-muted", className)}>
      <time dateTime={DEMO_TODAY.dateISO.slice(0, 10)}>
        {date(today, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}
      </time>
      <span>
        {t("today.week", { week: DEMO_TODAY.week, total: DEMO_TODAY.totalWeeks })}
        <span className="mx-2 inline-block h-3 w-px bg-border-strong align-middle" aria-hidden="true" />
        {t("today.phase", { name: pick(DEMO_TODAY.phase) })}
      </span>
    </div>
  );
}

/** شريط الأسبوع من السبت للجمعة بحالة كل يوم (أيقونة/شكل + نص لقارئ الشاشة). */
export function WeekStrip({ className }: { className?: string }) {
  const { t, pick, date } = useT();
  const stateLabel = {
    done: t("today.day.done"),
    today: t("today.day.today"),
    planned: t("today.day.planned"),
    rest: t("today.day.rest"),
  };
  return (
    <ol aria-label={t("today.weekStrip")} className={cn("grid grid-cols-7 gap-1.5", className)}>
      {DEMO_TODAY.weekDays.map((day) => {
        const value = new Date(day.dateISO);
        const isToday = day.state === "today";
        return (
          <li
            key={day.dateISO}
            aria-current={isToday ? "date" : undefined}
            className={cn(
              "flex min-w-0 flex-col items-center gap-0.5 rounded-lg border py-2",
              isToday ? "border-fg bg-fg text-bg" : "border-transparent bg-sunken text-muted",
            )}
          >
            <span className="text-xs" aria-hidden="true">
              {date(value, { weekday: "narrow", timeZone: "UTC" })}
            </span>
            <span className="sr-only">{date(value, { weekday: "long", timeZone: "UTC" })}</span>
            <Num value={value.getUTCDate()} className={cn("font-display text-lg font-bold leading-none", !isToday && "text-fg")} />
            <span className="mt-1 flex h-4 items-center" aria-hidden="true">
              {day.state === "done" && <Check className="size-4 text-success" strokeWidth={3} />}
              {day.state === "today" && <span className="size-2 rounded-full bg-accent" />}
              {day.state === "planned" && <span className="size-2 rounded-full border border-border-strong" />}
              {day.state === "rest" && <span className="h-0.5 w-3 rounded-full bg-border-strong" />}
            </span>
            <span className="max-w-full truncate px-0.5 text-xs">
              {pick(day.name)}
              <span className="sr-only">، {stateLabel[day.state]}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
