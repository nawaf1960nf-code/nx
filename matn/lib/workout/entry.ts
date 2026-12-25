/**
 * ماذا يُسجَّل لكل تمرين وكيف يُسمّى حمله. دوال صافية.
 */
import type { LoadType, SetLog, Target, Unit, UserSettings } from "@/lib/domain/types";
import { isWeighted, resolveIncrementG, type LoadSettings } from "@/lib/engine";
import { displayValue, fromGrams, toGrams } from "@/lib/units";
import type { ExerciseFacts, PlanItem } from "./plan";

export type LoadLabelKey =
  | "workout.load.barbell_total"
  | "workout.load.smith_total"
  | "workout.load.dumbbell_each"
  | "workout.load.implement"
  | "workout.load.machine"
  | "workout.load.cable"
  | "workout.load.bodyweight_plus"
  | "workout.load.assisted"
  | "workout.load.carry"
  | "workout.load.sled";

export interface EntryFields {
  weight: boolean;
  reps: boolean;
  rir: boolean;
  duration: boolean;
  distance: boolean;
  /** تسمية خانة الوزن الظاهرة دائمًا بجانبها. */
  loadLabel: LoadLabelKey | null;
  /** بار (أو سميث): حاسبة الصفائح متاحة. */
  usesBar: boolean;
}

const CARRIED: readonly string[] = ["dumbbell", "kettlebell", "plate", "medicine_ball", "barbell", "ez_bar"];

/** الحقول المطلوبة حسب هدف البند ونوع حمل التمرين. */
export function entryFields(target: Target, facts: Pick<ExerciseFacts, "loadType" | "equipment"> | undefined, hasRir: boolean): EntryFields {
  const loadType: LoadType = facts?.loadType ?? "machine";
  const equipment = facts?.equipment ?? [];
  const weighted = isWeighted(loadType);
  const carried = !weighted && (loadType === "distance" || loadType === "time") && equipment.some((e) => CARRIED.includes(e));
  const sled = !weighted && equipment.includes("sled");
  const usesBar = loadType === "barbell_total";
  let loadLabel: LoadLabelKey | null = null;
  if (weighted) {
    if (loadType === "barbell_total") loadLabel = equipment.includes("smith") ? "workout.load.smith_total" : "workout.load.barbell_total";
    else if (loadType === "dumbbell_each") loadLabel = equipment.includes("dumbbell") ? "workout.load.dumbbell_each" : "workout.load.implement";
    else if (loadType === "machine") loadLabel = "workout.load.machine";
    else if (loadType === "cable") loadLabel = "workout.load.cable";
    else if (loadType === "bodyweight_plus") loadLabel = "workout.load.bodyweight_plus";
    else if (loadType === "assisted") loadLabel = "workout.load.assisted";
  } else if (sled) loadLabel = "workout.load.sled";
  else if (carried) loadLabel = equipment.includes("dumbbell") ? "workout.load.carry" : "workout.load.implement";

  return {
    weight: loadLabel !== null,
    reps: target.kind === "reps" || target.kind === "amrap",
    rir: hasRir && (target.kind === "reps" || target.kind === "amrap"),
    duration: target.kind === "time",
    distance: target.kind === "distance",
    loadLabel,
    usesBar,
  };
}

export interface WorkoutPrefs {
  sound: boolean;
  vibrate: boolean;
  /** قفزة مخصصة لكل تمرين بالجرام. */
  increments: Record<string, number>;
}

export const WORKOUT_EXTRA_KEY = "workout";
export const DEFAULT_PREFS: WorkoutPrefs = { sound: true, vibrate: true, increments: {} };

export function workoutPrefs(settings: Pick<UserSettings, "extra"> | undefined): WorkoutPrefs {
  const raw = settings?.extra?.[WORKOUT_EXTRA_KEY];
  if (!raw || typeof raw !== "object") return DEFAULT_PREFS;
  const r = raw as Partial<WorkoutPrefs>;
  const increments: Record<string, number> = {};
  if (r.increments && typeof r.increments === "object") {
    for (const [k, v] of Object.entries(r.increments)) if (typeof v === "number" && v > 0) increments[k] = v;
  }
  return { sound: r.sound !== false, vibrate: r.vibrate !== false, increments };
}

/** قفزات العدّاد المتاحة للاختيار بوحدة العرض. */
export const STEP_CHOICES: Record<Unit, readonly number[]> = { kg: [0.5, 1, 1.25, 2.5, 5], lb: [1, 2.5, 5, 10] };

/** قفزة العدّاد بوحدة العرض: المخصصة لهذا التمرين، وإلا قفزة المحرك (2.5 كجم، والجهاز 5). بالرطل 5 (والدمبل 2.5... نبقيها 5). */
export function stepFor(loadType: LoadType, unit: Unit, customG?: number): number {
  if (customG && customG > 0) {
    const v = fromGrams(customG, unit);
    return Math.round(v * 100) / 100;
  }
  if (unit === "lb") return 5;
  const g = resolveIncrementG(isWeighted(loadType) ? loadType : "dumbbell_each");
  return (g || 2500) / 1000;
}

export function loadSettingsFor(loadType: LoadType, unit: Unit, customG?: number): LoadSettings {
  if (customG && customG > 0) return { incrementG: customG };
  if (unit === "lb" && isWeighted(loadType)) return { incrementG: toGrams(5, "lb") };
  return {};
}

/** قيمة أولية لخانة الوزن بوحدة العرض من وزن بالجرام (مقرّبة لخطوة العرض). */
export function gramsToField(grams: number | null | undefined, unit: Unit): number {
  if (grams === null || grams === undefined) return 0;
  return displayValue(grams, unit, unit === "kg" ? 0.25 : 0.5);
}

/** وصف مختصر لمجموعة مسجلة حسب ما فيها. */
export interface SetParts {
  weightG: number | null;
  reps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  rir: number | null;
}
export function setParts(set: Pick<SetLog, "weightG" | "reps" | "durationSec" | "distanceM" | "rir">): SetParts {
  return { weightG: set.weightG, reps: set.reps, durationSec: set.durationSec, distanceM: set.distanceM, rir: set.rir };
}

/** هدف البند كقيم أولية للخانات. */
export function targetDefaults(item: Pick<PlanItem, "target">): { reps: number; durationSec: number; distanceM: number } {
  const t = item.target;
  return {
    reps: t.kind === "reps" ? t.min : 0,
    durationSec: t.kind === "time" ? t.seconds : 0,
    distanceM: t.kind === "distance" ? t.meters : 0,
  };
}
