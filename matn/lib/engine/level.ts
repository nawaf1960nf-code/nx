/**
 * المستوى = 4 مكونات منفصلة (قوة، لياقة، التزام، أداء)، كل واحد بتفصيل «كيف انحسب».
 * لا يوجد رقم واحد مجمّع عمدًا: الرقم الواحد يخفي أن شخصًا قويًّا قد يكون ضعيف الالتزام.
 *
 * سلّم النقاط لكل بند: 0 عند الصفر، 50 عند معيار «متوسط»، 100 عند معيار «متقدم»، خطي بينها.
 * التصنيف: أقل من 50 مبتدئ، 50 إلى أقل من 85 متوسط، 85 فأعلى متقدم.
 * معايير القوة واللياقة تقريبية (مجمّعة من جداول شائعة) وتُعرض كذلك؛ الجنس يغيّر المعيار فقط لا الخطة.
 */
import type { Level, Sex } from "@/lib/domain/types";
import type { Reason } from "./types";

export type LevelComponentId = "strength" | "fitness" | "consistency" | "performance";

export interface LevelBreakdownItem {
  labelKey: `level.item.${string}`;
  value: number;
  unit: "ratio" | "sec" | "m" | "pct" | "weeks";
  /** نقاط البند من 100. */
  points: number;
  /** وزن البند داخل المكوّن؛ مجموع الأوزان المتاحة يُطبَّع إلى 1. */
  weight: number;
  /** معيارا «متوسط» و«متقدم» المستخدمان، ليعرضهما شرح الحساب. */
  standards?: { intermediate: number; advanced: number };
}

export interface LevelComponent {
  id: LevelComponentId;
  /** null = بيانات غير كافية (والسبب يقول ماذا ينقص). */
  score: number | null;
  tier: Level | null;
  breakdown: LevelBreakdownItem[];
  formulaKey: `level.formula.${LevelComponentId}`;
  reason: Reason;
}

export const TIER_INTERMEDIATE = 50;
export const TIER_ADVANCED = 85;

export function tierOf(score: number): Level {
  return score >= TIER_ADVANCED ? "advanced" : score >= TIER_INTERMEDIATE ? "intermediate" : "beginner";
}

/** الأعلى أفضل: (0→0)، (متوسط→50)، (متقدم→100). */
export function scoreHigher(value: number, intermediate: number, advanced: number): number {
  if (value <= 0) return 0;
  if (value >= advanced) return 100;
  if (value <= intermediate) return (value / intermediate) * 50;
  return 50 + ((value - intermediate) / (advanced - intermediate)) * 50;
}

/** الأقل أفضل (أزمنة): نقطة الصفر = متوسط + (متوسط − متقدم). */
export function scoreLower(value: number, intermediate: number, advanced: number): number {
  const zero = intermediate + (intermediate - advanced);
  if (value >= zero) return 0;
  if (value <= advanced) return 100;
  if (value >= intermediate) return ((zero - value) / (zero - intermediate)) * 50;
  return 50 + ((intermediate - value) / (intermediate - advanced)) * 50;
}

function component(id: LevelComponentId, breakdown: LevelBreakdownItem[], missing: Reason): LevelComponent {
  const formulaKey = `level.formula.${id}` as const;
  const totalWeight = breakdown.reduce((a, b) => a + b.weight, 0);
  if (breakdown.length === 0 || totalWeight <= 0) {
    return { id, score: null, tier: null, breakdown: [], formulaKey, reason: missing };
  }
  const score = Math.round((breakdown.reduce((a, b) => a + b.points * b.weight, 0) / totalWeight) * 10) / 10;
  const tier = tierOf(score);
  return { id, score, tier, breakdown, formulaKey, reason: { key: `level.${id}.${tier}` as Reason["key"], vars: { score } } };
}

/* ---------- القوة ---------- */

export type StrengthLift = "squat" | "bench" | "deadlift" | "ohp";

/** نسبة e1RM إلى وزن الجسم: [متوسط، متقدم]. تقريبية. */
export const STRENGTH_STANDARDS: Record<Sex, Record<StrengthLift, [number, number]>> = {
  male: { squat: [1.25, 1.75], bench: [1.0, 1.5], deadlift: [1.5, 2.25], ohp: [0.65, 0.9] },
  female: { squat: [0.9, 1.4], bench: [0.6, 0.9], deadlift: [1.1, 1.75], ohp: [0.4, 0.6] },
};

export interface StrengthInput {
  sex: Sex;
  bodyWeightG: number | null;
  /** أفضل e1RM (تقديري، من مجموعات ≤ 10 تكرارات) لكل رفعة بار حر متاحة. */
  lifts: Partial<Record<StrengthLift, number | null>>;
}

export function strengthLevel(input: StrengthInput): LevelComponent {
  const items: LevelBreakdownItem[] = [];
  if (input.bodyWeightG && input.bodyWeightG > 0) {
    for (const lift of ["squat", "bench", "deadlift", "ohp"] as const) {
      const e1rm = input.lifts[lift];
      if (!e1rm || e1rm <= 0) continue;
      const ratio = Math.round((e1rm / input.bodyWeightG) * 100) / 100;
      const [intermediate, advanced] = STRENGTH_STANDARDS[input.sex][lift];
      items.push({
        labelKey: `level.item.${lift}`,
        value: ratio,
        unit: "ratio",
        points: Math.round(scoreHigher(ratio, intermediate, advanced) * 10) / 10,
        weight: 1,
        standards: { intermediate, advanced },
      });
    }
  }
  return component("strength", items, { key: "level.strength.no_data" });
}

/* ---------- اللياقة ---------- */

export const FITNESS_STANDARDS: Record<Sex, { run_3km: [number, number]; row_1000m: [number, number]; walk_6min: [number, number] }> = {
  male: { run_3km: [990, 780], row_1000m: [230, 200], walk_6min: [600, 720] },
  female: { run_3km: [1140, 900], row_1000m: [270, 235], walk_6min: [600, 720] },
};

export interface FitnessInput {
  sex: Sex;
  run3kmSec?: number | null;
  row1000mSec?: number | null;
  walk6minM?: number | null;
}

export function fitnessLevel(input: FitnessInput): LevelComponent {
  const std = FITNESS_STANDARDS[input.sex];
  const items: LevelBreakdownItem[] = [];
  const add = (labelKey: LevelBreakdownItem["labelKey"], value: number | null | undefined, unit: "sec" | "m", s: [number, number]) => {
    if (!value || value <= 0) return;
    const pts = unit === "sec" ? scoreLower(value, s[0], s[1]) : scoreHigher(value, s[0], s[1]);
    items.push({ labelKey, value, unit, points: Math.round(pts * 10) / 10, weight: 1, standards: { intermediate: s[0], advanced: s[1] } });
  };
  add("level.item.run_3km", input.run3kmSec, "sec", std.run_3km);
  add("level.item.row_1000m", input.row1000mSec, "sec", std.row_1000m);
  add("level.item.walk_6min", input.walk6minM, "m", std.walk_6min);
  return component("fitness", items, { key: "level.fitness.no_data" });
}

/* ---------- الالتزام ---------- */

export const CONSISTENCY_MIN_WEEKS = 2;
export const CONSISTENCY_STREAK_CAP = 12;

export interface ConsistencyInput {
  /** الالتزام في آخر 12 أسبوعًا (0..1). */
  adherence: number | null;
  streakWeeks: number;
  weeksTracked: number;
}

/** 70% نسبة الالتزام + 30% السلسلة (بسقف 12 أسبوعًا). */
export function consistencyLevel(input: ConsistencyInput): LevelComponent {
  if (input.adherence === null || input.weeksTracked < CONSISTENCY_MIN_WEEKS) {
    return component("consistency", [], { key: "level.consistency.no_data", vars: { weeks: CONSISTENCY_MIN_WEEKS } });
  }
  const adherencePct = Math.round(Math.min(1, Math.max(0, input.adherence)) * 1000) / 10;
  const streak = Math.max(0, input.streakWeeks);
  return component(
    "consistency",
    [
      { labelKey: "level.item.adherence", value: adherencePct, unit: "pct", points: adherencePct, weight: 0.7 },
      {
        labelKey: "level.item.streak",
        value: streak,
        unit: "weeks",
        points: Math.round((Math.min(streak, CONSISTENCY_STREAK_CAP) / CONSISTENCY_STREAK_CAP) * 1000) / 10,
        weight: 0.3,
      },
    ],
    { key: "level.consistency.no_data", vars: { weeks: CONSISTENCY_MIN_WEEKS } },
  );
}

/* ---------- الأداء (الالتزام بالمدى و RIR) ---------- */

export const PERFORMANCE_MIN_SETS = 20;
export const RIR_TOLERANCE = 1;

export interface PerformanceSet {
  reps: number | null;
  rir: number | null;
  targetMin: number;
  targetMax: number;
  targetRir: number | null;
}

/**
 * 50% نسبة المجموعات داخل مدى التكرارات (من الحد الأدنى إلى الأعلى + 1)
 * + 50% نسبة المجموعات التي RIR المسجل فيها ضمن ±1 من الهدف.
 * إذا لم يُسجَّل RIR يُحسب المكوّن من بند المدى فقط.
 */
export function performanceLevel(sets: readonly PerformanceSet[]): LevelComponent {
  const withReps = sets.filter((s) => s.reps !== null && s.reps > 0);
  if (withReps.length < PERFORMANCE_MIN_SETS) {
    return component("performance", [], { key: "level.performance.no_data", vars: { sets: PERFORMANCE_MIN_SETS } });
  }
  const inRange = withReps.filter((s) => (s.reps as number) >= s.targetMin && (s.reps as number) <= s.targetMax + 1).length;
  const items: LevelBreakdownItem[] = [];
  const rangePct = Math.round((inRange / withReps.length) * 1000) / 10;
  items.push({ labelKey: "level.item.in_range", value: rangePct, unit: "pct", points: rangePct, weight: 0.5 });
  const withRir = withReps.filter((s) => s.rir !== null && s.targetRir !== null);
  if (withRir.length > 0) {
    const onTarget = withRir.filter((s) => Math.abs((s.rir as number) - (s.targetRir as number)) <= RIR_TOLERANCE).length;
    const rirPct = Math.round((onTarget / withRir.length) * 1000) / 10;
    items.push({ labelKey: "level.item.rir_on_target", value: rirPct, unit: "pct", points: rirPct, weight: 0.5 });
  }
  return component("performance", items, { key: "level.performance.no_data", vars: { sets: PERFORMANCE_MIN_SETS } });
}

export interface LevelProfile {
  strength: LevelComponent;
  fitness: LevelComponent;
  consistency: LevelComponent;
  performance: LevelComponent;
}

export function computeLevels(input: {
  strength: StrengthInput;
  fitness: FitnessInput;
  consistency: ConsistencyInput;
  performance: readonly PerformanceSet[];
}): LevelProfile {
  return {
    strength: strengthLevel(input.strength),
    fitness: fitnessLevel(input.fitness),
    consistency: consistencyLevel(input.consistency),
    performance: performanceLevel(input.performance),
  };
}

/* ---------- اختبار المستوى (نقطة البداية) ---------- */

export interface LevelTestInput {
  sex: Sex;
  /** أقصى ضغط متواصل بأداء صحيح. */
  pushups?: number | null;
  plankSec?: number | null;
  /** أقصى سكوات بوزن الجسم متواصل (يوقف عند 50). */
  squats?: number | null;
  /** مسافة مشي سريع 6 دقائق بالمتر. */
  walk6minM?: number | null;
}

/** حدّا النقطة والنقطتين لكل اختبار. الضغط فقط يختلف حسب الجنس (نقطة بداية لا أكثر). */
export const LEVEL_TEST_THRESHOLDS = {
  pushups: { male: [10, 25], female: [5, 15] },
  plankSec: [30, 90],
  squats: [15, 40],
  walk6minM: [450, 600],
} as const;

export interface LevelTestResult {
  /** null إذا أُجري أقل من 3 اختبارات. */
  startingLevel: Level | null;
  items: { test: "pushups" | "plank" | "bw_squat" | "walk_6min"; value: number; points: 0 | 1 | 2 }[];
  totalPoints: number;
  maxPoints: number;
  reason: Reason;
}

function points(value: number, t: readonly [number, number]): 0 | 1 | 2 {
  return value >= t[1] ? 2 : value >= t[0] ? 1 : 0;
}

/**
 * كل اختبار 0–2 نقطة. المتوسط < 0.75 مبتدئ، ≥ 1.5 متقدم، وما بينهما متوسط.
 * (بأربعة اختبارات: 0–2 مبتدئ، 3–5 متوسط، 6–8 متقدم.)
 */
export function levelFromTest(input: LevelTestInput): LevelTestResult {
  const items: LevelTestResult["items"] = [];
  const T = LEVEL_TEST_THRESHOLDS;
  if (input.pushups !== null && input.pushups !== undefined) items.push({ test: "pushups", value: input.pushups, points: points(input.pushups, T.pushups[input.sex]) });
  if (input.plankSec !== null && input.plankSec !== undefined) items.push({ test: "plank", value: input.plankSec, points: points(input.plankSec, T.plankSec) });
  if (input.squats !== null && input.squats !== undefined) items.push({ test: "bw_squat", value: input.squats, points: points(input.squats, T.squats) });
  if (input.walk6minM !== null && input.walk6minM !== undefined) items.push({ test: "walk_6min", value: input.walk6minM, points: points(input.walk6minM, T.walk6minM) });
  const totalPoints = items.reduce((a, b) => a + b.points, 0);
  const maxPoints = items.length * 2;
  if (items.length < 3) {
    return { startingLevel: null, items, totalPoints, maxPoints, reason: { key: "leveltest.incomplete", vars: { done: items.length } } };
  }
  const avg = totalPoints / items.length;
  const startingLevel: Level = avg >= 1.5 ? "advanced" : avg >= 0.75 ? "intermediate" : "beginner";
  return { startingLevel, items, totalPoints, maxPoints, reason: { key: `leveltest.${startingLevel}` as Reason["key"], vars: { points: totalPoints, max: maxPoints } } };
}

const ORDER: Level[] = ["beginner", "intermediate", "advanced"];

/** نقطة البداية المحافظة: الأدنى بين خبرة المستخدم المعلنة ونتيجة الاختبار. */
export function conservativeStart(experience: Level, tested: Level | null): Level {
  if (!tested) return experience;
  return ORDER[Math.min(ORDER.indexOf(experience), ORDER.indexOf(tested))];
}
