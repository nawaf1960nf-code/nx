import type { MuscleId } from "@/lib/domain/types";

/**
 * محتوى عرض لمعمل التصميم فقط. ليس برنامج المالك ولا أرقامًا من سجله،
 * ولا يُستورد من أي مكان خارج app/lab.
 */

interface Localized {
  ar: string;
  en: string;
}

export interface DemoExercise {
  id: string;
  name: Localized;
  sets: number;
  repsMin: number;
  repsMax: number;
  restSec: number;
}

export type DemoDayState = "done" | "today" | "planned" | "rest";

export const DEMO_TODAY = {
  /** تاريخ ثابت حتى يتطابق رسم السيرفر والمتصفح. */
  dateISO: "2026-12-29T12:00:00Z",
  week: 3,
  totalWeeks: 16,
  phase: { ar: "البناء", en: "Build" } satisfies Localized,
  name: { ar: "دفع", en: "Push" } satisfies Localized,
  focus: { ar: "صدر وأكتاف وترايسبس", en: "Chest, shoulders and triceps" } satisfies Localized,
  estMinutes: 62,
  primary: ["chest", "front_delts", "triceps"] satisfies MuscleId[],
  secondary: ["side_delts"] satisfies MuscleId[],
  exercises: [
    { id: "bench", name: { ar: "ضغط بنش بالبار", en: "Barbell bench press" }, sets: 4, repsMin: 6, repsMax: 8, restSec: 150 },
    { id: "incline", name: { ar: "ضغط مائل بالدمبل", en: "Incline dumbbell press" }, sets: 3, repsMin: 8, repsMax: 10, restSec: 120 },
    { id: "ohp", name: { ar: "ضغط أكتاف بالدمبل", en: "Dumbbell shoulder press" }, sets: 3, repsMin: 8, repsMax: 10, restSec: 120 },
    { id: "lateral", name: { ar: "رفرفة جانبي", en: "Lateral raise" }, sets: 3, repsMin: 12, repsMax: 15, restSec: 75 },
    { id: "fly", name: { ar: "تفتيح بالكيبل", en: "Cable fly" }, sets: 3, repsMin: 12, repsMax: 15, restSec: 75 },
    { id: "pushdown", name: { ar: "ترايسبس بالحبل", en: "Rope pushdown" }, sets: 3, repsMin: 10, repsMax: 12, restSec: 90 },
  ] satisfies DemoExercise[],
  /** من السبت إلى الجمعة. */
  weekDays: [
    { dateISO: "2026-12-26T12:00:00Z", state: "done", name: { ar: "دفع", en: "Push" } },
    { dateISO: "2026-12-27T12:00:00Z", state: "done", name: { ar: "سحب", en: "Pull" } },
    { dateISO: "2026-12-28T12:00:00Z", state: "done", name: { ar: "أرجل", en: "Legs" } },
    { dateISO: "2026-12-29T12:00:00Z", state: "today", name: { ar: "دفع", en: "Push" } },
    { dateISO: "2026-12-30T12:00:00Z", state: "planned", name: { ar: "سحب", en: "Pull" } },
    { dateISO: "2026-12-31T12:00:00Z", state: "planned", name: { ar: "أرجل", en: "Legs" } },
    { dateISO: "2027-01-01T12:00:00Z", state: "rest", name: { ar: "راحة", en: "Rest" } },
  ] satisfies { dateISO: string; state: DemoDayState; name: Localized }[],
} as const;

export const DEMO_TOTAL_SETS = DEMO_TODAY.exercises.reduce((sum, exercise) => sum + exercise.sets, 0);
