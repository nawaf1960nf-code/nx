"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useMemo } from "react";
import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import { useUserLevel } from "@/components/coach/hooks";
import { useExerciseLibrary } from "@/components/library/use-library";
import { useExerciseNames } from "@/components/workout/names";
import { useReasonText } from "@/components/workout/shared";
import { getRepo } from "@/lib/db";
import type { BodyMetric, FitnessTest, ISODate, Level, MuscleId, ReadinessLog, SetLog, Unit, UserSettings, WorkoutSession } from "@/lib/domain/types";
import type { Reason } from "@/lib/engine";
import type { ExerciseLibrary } from "@/lib/exercises";
import { useT } from "@/lib/i18n/react";
import { frameFor, latestBodyWeightG, type MuscleSource, type ToLocalDate, type WeekFrame } from "@/lib/progress";
import { useSettings } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { formatWeight } from "@/lib/units";
import { dateForDisplay, localDate } from "@/lib/workout/dates";
import { planFor, useActiveProgram, useToday, type ActiveProgram, type TodayPlan } from "@/lib/workout/program-state";

const toLocalDate: ToLocalDate = (at) => localDate(new Date(at));

/** مستوى المستخدم (اختبار المستوى/الإعداد الأولي) ثم مستوى البرنامج؛ «متوسط» فقط إذا لم يُعرف أي منهما. */
const DEFAULT_LEVEL: Level = "intermediate";

export interface ProgressData {
  userId: string;
  today: ISODate;
  settings: UserSettings;
  unit: Unit;
  active: ActiveProgram | null;
  plan: TodayPlan | null;
  frame: WeekFrame;
  level: Level;
  sessions: WorkoutSession[];
  sets: SetLog[];
  bodyMetrics: BodyMetric[];
  fitnessTests: FitnessTest[];
  readinessLogs: ReadinessLog[];
  library: ExerciseLibrary | null;
  exercises: readonly MuscleSource[];
  bodyWeightG: number | null;
  toLocalDate: ToLocalDate;
}

/** كل ما يحتاجه قسم التطور، حيًّا من القاعدة المحلية. undefined أثناء أول تحميل. */
export function useProgressData(): ProgressData | undefined {
  const userId = useUserId();
  const today = useToday();
  const settings = useSettings();
  const active = useActiveProgram(userId);
  const lib = useExerciseLibrary();
  const user = useUserLevel();
  const sessions = useLiveQuery(() => getRepo().listRecords("sessions", userId), [userId], undefined);
  const sets = useLiveQuery(() => getRepo().listRecords("sets", userId), [userId], undefined);
  const bodyMetrics = useLiveQuery(() => getRepo().listRecords("bodyMetrics", userId), [userId], undefined);
  const fitnessTests = useLiveQuery(() => getRepo().listRecords("fitnessTests", userId), [userId], undefined);
  const readinessLogs = useLiveQuery(() => getRepo().listRecords("readinessLogs", userId), [userId], undefined);
  const library = lib.status === "ready" ? lib.library : null;
  const libraryPending = lib.status === "loading";

  return useMemo(() => {
    if (today === null || settings === undefined || active === undefined || libraryPending || user === undefined) return undefined;
    if (sessions === undefined || sets === undefined || bodyMetrics === undefined || fitnessTests === undefined || readinessLogs === undefined) return undefined;
    const plan = active ? planFor(active, today) : null;
    const plannedPerWeek = plan ? plan.plan.days.filter((d) => d.day !== null).length : 0;
    return {
      userId,
      today,
      settings,
      unit: settings.unit,
      active,
      plan,
      frame: frameFor(active ? { startedOn: active.record.startedOn as ISODate, plannedPerWeek } : null, today),
      level: user.level ?? active?.program.level ?? DEFAULT_LEVEL,
      sessions,
      sets,
      bodyMetrics,
      fitnessTests,
      readinessLogs,
      library,
      exercises: library ? library.all() : [],
      bodyWeightG: latestBodyWeightG(bodyMetrics),
      toLocalDate,
    };
  }, [userId, today, settings, active, libraryPending, sessions, sets, bodyMetrics, fitnessTests, readinessLogs, library, user]);
}

export interface Fmt {
  unit: Unit;
  unitLabel: string;
  /** وزن تمرين بوحدة المستخدم (رقم فقط). */
  weight: (grams: number) => string;
  /** وزن الجسم والحد الأقصى التقديري: خانة عشرية واحدة بلا تقريب لخطوة الأوزان (رقم فقط). */
  bodyWeight: (grams: number) => string;
  bodyWeightValue: (grams: number) => number;
  day: (date: ISODate) => string;
  dayLong: (date: ISODate) => string;
  muscle: (id: MuscleId) => string;
  exercise: (id: string) => string;
  reason: (reason: Reason) => string;
}

/** تنسيقات العرض الموحدة للقسم: الوحدة، التواريخ، أسماء العضلات والتمارين، ونص سبب المحرك. */
export function useFmt(unit: Unit, library: ExerciseLibrary | null): Fmt {
  const { t, date, num, locale } = useT();
  const { name } = useExerciseNames();
  const names = useCallback((id: string) => library?.get(id)?.name, [library]);
  const reason = useReasonText(unit, names);
  return useMemo(() => {
    const bodyWeightValue = (grams: number) => Math.round((grams / (unit === "kg" ? 1000 : 453.59237)) * 10) / 10;
    return {
      unit,
      unitLabel: t(unit === "kg" ? "unit.kg" : "unit.lb"),
      weight: (grams) => formatWeight(grams, unit, { locale }),
      bodyWeight: (grams) => num(bodyWeightValue(grams), { maxFraction: 1 }),
      bodyWeightValue,
      day: (d) => date(dateForDisplay(d), { day: "numeric", month: "short", timeZone: "UTC" }),
      dayLong: (d) => date(dateForDisplay(d), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
      muscle: (id) => MUSCLE_NAMES[id][locale],
      exercise: name,
      reason,
    };
  }, [unit, t, date, num, locale, name, reason]);
}
