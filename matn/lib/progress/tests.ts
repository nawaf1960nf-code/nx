/** اختبارات اللياقة: تعريفات المحرك، سجل كل اختبار، والمقارنة مع المرة السابقة. */
import type { FitnessTest, ISODate, PhaseTestRule } from "@/lib/domain/types";
import { compareFitnessTest, FITNESS_TESTS, nextTestDue, type FitnessComparison, type FitnessTestKind, type FitnessTestMeta, type FitnessTestResult } from "@/lib/engine";
import type { ToLocalDate } from "./common";

export const TEST_KINDS = Object.keys(FITNESS_TESTS) as FitnessTestKind[];

export function isTestKind(value: string): value is FitnessTestKind {
  return (TEST_KINDS as string[]).includes(value);
}

/**
 * قاعدة البرنامج ← اختبارات المحرك. نص البرنامج يقول «اختبار اللياقة» بلا تفصيل،
 * ويذكر جري 3 كم كاختبار مستقل في أسبوعه؛ فاختبار اللياقة هنا = تجديف 1000 م + مشي المزارع.
 */
export const RULE_KINDS: Record<PhaseTestRule["test"], FitnessTestKind[]> = {
  fitness: ["row_1000m", "farmer_carry"],
  run_3k: ["run_3km"],
};

export function scheduledKinds(rules: readonly PhaseTestRule[]): FitnessTestKind[] {
  return [...new Set(rules.flatMap((r) => RULE_KINDS[r.test]))];
}

export function toResult(rec: FitnessTest, toLocalDate: ToLocalDate): FitnessTestResult | null {
  if (!isTestKind(rec.testId)) return null;
  const w = rec.details?.weightG;
  return { kind: rec.testId, date: toLocalDate(rec.performedAt), value: rec.value, weightG: typeof w === "number" ? w : null };
}

export interface TestEntry {
  record: FitnessTest;
  result: FitnessTestResult;
  /** مقارنة مع النتيجة التي قبلها مباشرة. */
  comparison: FitnessComparison;
}

/** سجل اختبار واحد من الأقدم للأحدث، كل نتيجة مقارنة بما قبلها. */
export function testHistory(tests: readonly FitnessTest[], kind: FitnessTestKind, toLocalDate: ToLocalDate): TestEntry[] {
  const rows = tests.filter((t) => t.deletedAt === null && t.testId === kind).sort((a, b) => a.performedAt.localeCompare(b.performedAt));
  const out: TestEntry[] = [];
  let prev: FitnessTestResult | null = null;
  for (const record of rows) {
    const result = toResult(record, toLocalDate);
    if (!result) continue;
    out.push({ record, result, comparison: compareFitnessTest(prev, result) });
    prev = result;
  }
  return out;
}

export interface TestCard {
  kind: FitnessTestKind;
  meta: FitnessTestMeta;
  history: TestEntry[];
  latest: TestEntry | null;
  /** مطلوب في أسبوع البرنامج الحالي. */
  scheduled: boolean;
  /** موعد الإعادة حسب المحرك؛ null إذا لم يُسجَّل الاختبار من قبل. */
  due: { due: boolean; dueDate: ISODate; daysLeft: number } | null;
}

export function testCards(tests: readonly FitnessTest[], today: ISODate, toLocalDate: ToLocalDate, scheduled: readonly FitnessTestKind[] = []): TestCard[] {
  return TEST_KINDS.map((kind) => {
    const history = testHistory(tests, kind, toLocalDate);
    const latest = history.length ? history[history.length - 1] : null;
    return { kind, meta: FITNESS_TESTS[kind], history, latest, scheduled: scheduled.includes(kind), due: latest ? nextTestDue(kind, latest.result.date, today) : null };
  });
}

/** مدخل وقت (دقائق + ثوانٍ) ← ثوانٍ؛ null إذا غير صالح. */
export function clockToSeconds(minutes: number | null, seconds: number | null): number | null {
  const m = minutes ?? 0;
  const s = seconds ?? 0;
  if (!Number.isInteger(m) || !Number.isInteger(s) || m < 0 || s < 0 || s > 59) return null;
  const total = m * 60 + s;
  return total > 0 ? total : null;
}
