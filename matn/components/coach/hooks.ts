"use client";

import { useEffect, useMemo, useState } from "react";
import { saveExtra } from "@/lib/coach/extra";
import { CALENDAR_EXTRA_KEY, readCalendar, type CalendarState, type ProgramRef } from "@/lib/coach/schedule";
import { LEVEL_EXTRA_KEY, readLevel, userLevel, type StoredLevel } from "@/lib/coach/level";
import type { ISODate, Joint, Level } from "@/lib/domain/types";
import { loadExerciseLibrary, type ExerciseLibrary } from "@/lib/exercises";
import { applyModes, type ModesResult } from "@/lib/modes/apply";
import { MODES_EXTRA_KEY, readModes, type ModesState } from "@/lib/modes/state";
import { useOnboardingProfile } from "@/lib/onboarding/store";
import { useSettings } from "@/lib/session/settings";
import type { PlanSourceDay } from "@/lib/workout/plan";
import type { ActiveProgram } from "@/lib/workout/program-state";

/** حالة الأوضاع من الإعدادات. undefined أثناء التحميل. */
export function useModes(): ModesState | undefined {
  const settings = useSettings();
  return useMemo(() => (settings === undefined ? undefined : readModes(settings.extra)), [settings]);
}

export function saveModes(userId: string, next: ModesState): Promise<void> {
  return saveExtra(userId, MODES_EXTRA_KEY, next);
}

/** تعديلات التقويم لهذا البرنامج. undefined أثناء التحميل. */
export function useCalendarState(recordId: string | null): CalendarState | undefined {
  const settings = useSettings();
  return useMemo(() => (settings === undefined ? undefined : readCalendar(settings.extra, recordId)), [settings, recordId]);
}

export function saveCalendar(userId: string, next: CalendarState): Promise<void> {
  return saveExtra(userId, CALENDAR_EXTRA_KEY, next);
}

export function programRef(active: ActiveProgram): ProgramRef {
  return { program: active.program, startedOn: (active.record.startedOn ?? "1970-01-01") as ISODate, weekOrder: active.record.weekOrder };
}

/** مكتبة التمارين (تُحمَّل مرة). null أثناء التحميل أو إذا تعذّر. */
export function useLibrary(): ExerciseLibrary | null {
  const [library, setLibrary] = useState<ExerciseLibrary | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadExerciseLibrary()
      .then((lib) => !cancelled && setLibrary(lib))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return library;
}

/** إصابات المستخدم من الإعداد الأولي (فارغة إن لم يجب). */
export function useInjuries(): readonly Joint[] {
  const profile = useOnboardingProfile();
  return useMemo(() => profile?.injuries ?? [], [profile]);
}

/**
 * تمرين اليوم بعد تطبيق الأوضاع. قبل تحميل المكتبة أو الإعدادات يرجع null
 * (الشاشة تعرض اليوم كما هو، وزر البدء ينتظر النتيجة).
 */
export function useEffectiveDay(day: PlanSourceDay | null, today: ISODate): ModesResult | null {
  const modes = useModes();
  const library = useLibrary();
  const injuries = useInjuries();
  return useMemo(() => {
    if (!day || !modes || !library) return null;
    return applyModes({ day, state: modes, today, pool: library.all(), injuries });
  }, [day, modes, library, today, injuries]);
}

/** المستوى المعتمد (اختبار المستوى + الإعداد الأولي). undefined أثناء التحميل. */
export function useUserLevel(): { level: Level | null; stored: StoredLevel | null } | undefined {
  const settings = useSettings();
  const profile = useOnboardingProfile();
  return useMemo(() => {
    if (settings === undefined || profile === undefined) return undefined;
    const stored = readLevel(settings.extra);
    return { level: userLevel(profile, stored, new Date().getFullYear()), stored };
  }, [settings, profile]);
}

export function saveLevel(userId: string, stored: StoredLevel): Promise<void> {
  return saveExtra(userId, LEVEL_EXTRA_KEY, stored);
}
