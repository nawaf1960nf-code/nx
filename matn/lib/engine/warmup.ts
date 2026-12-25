/**
 * الإحماء: إحماء عام مخصص لعضلات ومفاصل اليوم + مجموعات إحماء تصاعدية لأول تمرين ثقيل.
 * النصوص مفاتيح ترجمة (warmup.*) موجودة في reasons.ts.
 */
import type { Joint, LoadType, MuscleId, Place, ProgramDay } from "@/lib/domain/types";
import { isWeighted, roundToAchievable } from "./load";
import type { ExerciseInfo, LoadSettings } from "./types";

export const MUSCLE_JOINTS: Record<MuscleId, Joint[]> = {
  chest: ["shoulder", "elbow"],
  front_delts: ["shoulder"],
  side_delts: ["shoulder"],
  rear_delts: ["shoulder", "upper_back"],
  biceps: ["elbow"],
  triceps: ["elbow"],
  forearms: ["wrist"],
  lats: ["shoulder", "upper_back"],
  upper_back: ["upper_back", "shoulder"],
  traps: ["neck", "shoulder"],
  lower_back: ["lower_back", "hip"],
  abs: ["lower_back"],
  obliques: ["lower_back"],
  glutes: ["hip"],
  quads: ["knee", "hip"],
  hamstrings: ["hip", "knee"],
  adductors: ["hip"],
  abductors: ["hip"],
  calves: ["ankle"],
  hip_flexors: ["hip"],
  neck: ["neck"],
};

type Region = "push" | "pull" | "legs" | "core";

const MUSCLE_REGION: Record<MuscleId, Region> = {
  chest: "push",
  front_delts: "push",
  side_delts: "push",
  triceps: "push",
  rear_delts: "pull",
  biceps: "pull",
  forearms: "pull",
  lats: "pull",
  upper_back: "pull",
  traps: "pull",
  neck: "pull",
  lower_back: "core",
  abs: "core",
  obliques: "core",
  glutes: "legs",
  quads: "legs",
  hamstrings: "legs",
  adductors: "legs",
  abductors: "legs",
  calves: "legs",
  hip_flexors: "legs",
};

export interface WarmupStep {
  kind: "pulse" | "mobility" | "activation";
  textKey: `warmup.${string}`;
  seconds?: number;
  reps?: number;
  joint?: Joint;
}

export interface WarmupPlan {
  steps: WarmupStep[];
  totalSec: number;
}

export const WARMUP_MAX_JOINTS = 3;
export const WARMUP_MOBILITY_REPS = 10;
/** تقدير زمن تمرين الحركة/التفعيل للحساب فقط. */
const DRILL_SEC = 40;

/**
 * 1) رفع النبض 2–5 دقائق. 2) حركة للمفاصل المستخدمة اليوم (حتى 3، الأكثر استخدامًا أولًا).
 * 3) تفعيل لمناطق اليوم (حتى منطقتين). المفصل المصاب يأخذ نسخة «بدون ألم».
 */
export function generalWarmup(input: {
  focus: readonly MuscleId[];
  /** مفاصل إضافية من تمارين اليوم (stressedJoints). */
  joints?: readonly Joint[];
  injuredJoints?: readonly Joint[];
  place?: Place;
  minutes?: number;
}): WarmupPlan {
  const minutes = input.minutes ?? 5;
  const steps: WarmupStep[] = [];
  const pulseSec = minutes >= 8 ? 300 : minutes >= 5 ? 180 : 120;
  steps.push({ kind: "pulse", textKey: input.place === "gym" || input.place === undefined ? "warmup.pulse.gym" : "warmup.pulse.no_equipment", seconds: pulseSec });

  const count = new Map<Joint, number>();
  const bump = (j: Joint, by: number) => count.set(j, (count.get(j) ?? 0) + by);
  input.focus.forEach((m, i) => MUSCLE_JOINTS[m].forEach((j, k) => bump(j, (input.focus.length - i) * (k === 0 ? 2 : 1))));
  (input.joints ?? []).forEach((j) => bump(j, 1));
  const joints = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, WARMUP_MAX_JOINTS);
  for (const [joint] of joints) {
    const injured = input.injuredJoints?.includes(joint);
    steps.push({ kind: "mobility", textKey: injured ? "warmup.mobility.pain_free" : `warmup.mobility.${joint}`, reps: WARMUP_MOBILITY_REPS, joint });
  }

  const regions: Region[] = [];
  for (const m of input.focus) if (!regions.includes(MUSCLE_REGION[m])) regions.push(MUSCLE_REGION[m]);
  for (const r of regions.slice(0, 2)) steps.push({ kind: "activation", textKey: `warmup.activation.${r}`, reps: 12 });

  const totalSec = steps.reduce((a, s) => a + (s.seconds ?? DRILL_SEC), 0);
  return { steps, totalSec };
}

export interface WarmupSet {
  weightG: number;
  reps: number;
  /** النسبة من وزن العمل قبل التقريب. */
  percent: number;
}

/** نسب وتكرارات مجموعات الإحماء. الرابعة تُضاف فقط للمجموعات الثقيلة (≤ 5 تكرارات). */
export const WARMUP_RAMP: readonly { percent: number; reps: number; heavyOnly?: boolean }[] = [
  { percent: 0.4, reps: 8 },
  { percent: 0.6, reps: 5 },
  { percent: 0.8, reps: 3 },
  { percent: 0.9, reps: 1, heavyOnly: true },
];

export const DEFAULT_BAR_G = 20_000;

/**
 * مجموعات إحماء لأول تمرين ثقيل: 40%×8، 60%×5، 80%×3 (+90%×1 إذا الهدف ≤ 5 تكرارات).
 * تُقرَّب لأسفل لوزن ممكن، تُحذف المكررة وكل ما يساوي أو يتجاوز وزن العمل،
 * وفي البار لا ننزل تحت وزن البار نفسه. الإحماء دائمًا أخف من وزن العمل.
 */
export function warmupSets(input: {
  workWeightG: number;
  /** أدنى تكرارات مستهدفة لمجموعة العمل. */
  targetReps: number;
  loadType: LoadType;
  settings?: LoadSettings;
  barWeightG?: number;
}): WarmupSet[] {
  const { workWeightG, loadType } = input;
  if (!isWeighted(loadType) || loadType === "assisted" || loadType === "bodyweight_plus" || !(workWeightG > 0)) return [];
  const floor = loadType === "barbell_total" ? (input.barWeightG ?? DEFAULT_BAR_G) : 0;
  const out: WarmupSet[] = [];
  for (const step of WARMUP_RAMP) {
    if (step.heavyOnly && input.targetReps > 5) continue;
    let w = roundToAchievable(workWeightG * step.percent, loadType, input.settings ?? {}, "down");
    if (w < floor) w = floor;
    if (w <= 0 || w >= workWeightG) continue;
    if (out.some((s) => s.weightG === w)) continue;
    out.push({ weightG: w, reps: step.reps, percent: step.percent });
  }
  return out;
}

const HEAVY_LOAD_TYPES: readonly LoadType[] = ["barbell_total", "dumbbell_each", "machine", "cable"];

/** أول بند في اليوم يستحق مجموعات إحماء: تمرين مركّب بوزن خارجي وهدفه تكرارات. */
export function firstHeavyItemId(day: ProgramDay, exercises: readonly ExerciseInfo[]): string | null {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  for (const block of day.blocks) {
    for (const item of block.items) {
      const ex = byId.get(item.exerciseId);
      if (!ex || item.target.kind !== "reps") continue;
      if (HEAVY_LOAD_TYPES.includes(ex.loadType) && ex.secondary.length > 0) return item.id;
    }
  }
  return null;
}
