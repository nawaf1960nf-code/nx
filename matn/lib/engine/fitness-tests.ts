/**
 * اختبارات اللياقة والمستوى ومقارنتها.
 *  - كل 4 أسابيع: تجديف 1000 م (وقت)، مشي المزارع (مسافة بنفس الوزن)، جري 3 كم (وقت).
 *  - كل 8 أسابيع (اختبار المستوى): ضغط، بلانك، سكوات بوزن الجسم، مشي سريع 6 دقائق.
 * المقارنة مع نتيجة المستخدم السابقة فقط.
 */
import type { ISODate } from "@/lib/domain/types";
import { addDays, diffDays } from "./dates";
import type { Reason } from "./types";

export type FitnessTestKind = "row_1000m" | "farmer_carry" | "run_3km" | "pushups" | "plank" | "bw_squat" | "walk_6min";

export interface FitnessTestMeta {
  better: "lower" | "higher";
  unit: "sec" | "m" | "reps";
  intervalWeeks: number;
  group: "fitness" | "level";
}

export const FITNESS_TESTS: Record<FitnessTestKind, FitnessTestMeta> = {
  row_1000m: { better: "lower", unit: "sec", intervalWeeks: 4, group: "fitness" },
  farmer_carry: { better: "higher", unit: "m", intervalWeeks: 4, group: "fitness" },
  run_3km: { better: "lower", unit: "sec", intervalWeeks: 4, group: "fitness" },
  pushups: { better: "higher", unit: "reps", intervalWeeks: 8, group: "level" },
  plank: { better: "higher", unit: "sec", intervalWeeks: 8, group: "level" },
  bw_squat: { better: "higher", unit: "reps", intervalWeeks: 8, group: "level" },
  walk_6min: { better: "higher", unit: "m", intervalWeeks: 8, group: "level" },
};

export interface FitnessTestResult {
  kind: FitnessTestKind;
  date: ISODate;
  value: number;
  /** لمشي المزارع: وزن كل يد. المقارنة فقط عند نفس الوزن. */
  weightG?: number | null;
}

export interface FitnessComparison {
  kind: FitnessTestKind;
  comparable: boolean;
  /** الفرق الخام (الحالي − السابق). */
  delta: number;
  /** نسبة التحسن: موجبة = أفضل، مهما كان اتجاه الاختبار. */
  improvementRatio: number;
  outcome: "improved" | "same" | "worse" | "first" | "not_comparable";
  reason: Reason;
}

export function compareFitnessTest(prev: FitnessTestResult | null, curr: FitnessTestResult): FitnessComparison {
  const meta = FITNESS_TESTS[curr.kind];
  if (!prev || prev.kind !== curr.kind || !(prev.value > 0)) {
    return { kind: curr.kind, comparable: false, delta: 0, improvementRatio: 0, outcome: "first", reason: { key: "test.first", vars: { kind: curr.kind } } };
  }
  if (curr.kind === "farmer_carry" && (prev.weightG ?? null) !== (curr.weightG ?? null)) {
    return { kind: curr.kind, comparable: false, delta: 0, improvementRatio: 0, outcome: "not_comparable", reason: { key: "test.not_comparable", vars: { kind: curr.kind } } };
  }
  const delta = curr.value - prev.value;
  const raw = delta / prev.value;
  const improvementRatio = meta.better === "lower" ? -raw : raw;
  const outcome = delta === 0 ? "same" : improvementRatio > 0 ? "improved" : "worse";
  const pct = Math.round(Math.abs(improvementRatio) * 1000) / 10;
  return {
    kind: curr.kind,
    comparable: true,
    delta,
    improvementRatio,
    outcome,
    reason: { key: `test.${outcome}` as Reason["key"], vars: { kind: curr.kind, pct, delta: Math.abs(delta) } },
  };
}

export function nextTestDue(kind: FitnessTestKind, lastDate: ISODate | null, today: ISODate): { due: boolean; dueDate: ISODate; daysLeft: number } {
  if (!lastDate) return { due: true, dueDate: today, daysLeft: 0 };
  const dueDate = addDays(lastDate, FITNESS_TESTS[kind].intervalWeeks * 7);
  const daysLeft = Math.max(0, diffDays(today, dueDate));
  return { due: daysLeft === 0, dueDate, daysLeft };
}
