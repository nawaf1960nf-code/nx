/**
 * التقرير الأسبوعي والملخص الشهري.
 * الأسبوعي: وش تحسّن، وش ثبت، وأهم شي واحد للأسبوع الجاي (واحد فقط).
 */
import type { LoadType, MuscleId, SetLog } from "@/lib/domain/types";
import { comparisonKey, workSets } from "./history";
import { sessionPerformanceIndex } from "./performance";
import type { MuscleVolume } from "./volume";
import type { Reason } from "./types";

/** أكثر من +1% تحسّن، أقل من −2% تراجع، وما بينهما ثبات. */
export const IMPROVED_ABOVE = 0.01;
export const DECLINED_BELOW = -0.02;
export const ATTENDANCE_FOCUS_BELOW = 0.75;

export interface ExerciseWeekIndex {
  exerciseId: string;
  contextKey: string;
  loadType: LoadType;
  index: number;
}

/** أفضل مؤشر أداء في الأسبوع لكل تمرين/سياق. sets = مجموعات أسبوع واحد. */
export function weeklyExerciseIndices(sets: readonly SetLog[], bodyWeightG?: number | null): ExerciseWeekIndex[] {
  const groups = new Map<string, SetLog[]>();
  for (const s of workSets(sets)) {
    const key = `${comparisonKey(s)}#${s.sessionId}`;
    const list = groups.get(key);
    if (list) list.push(s);
    else groups.set(key, [s]);
  }
  const best = new Map<string, ExerciseWeekIndex>();
  for (const list of groups.values()) {
    const first = list[0];
    const index = sessionPerformanceIndex(first.loadType, list, bodyWeightG);
    if (index === null) continue;
    const contextKey = comparisonKey(first);
    const cur = best.get(contextKey);
    if (!cur || index > cur.index) best.set(contextKey, { exerciseId: first.exerciseId, contextKey, loadType: first.loadType, index });
  }
  return [...best.values()].sort((a, b) => a.contextKey.localeCompare(b.contextKey));
}

export interface ExerciseChange {
  exerciseId: string;
  contextKey: string;
  /** نسبة التغير عن الأسبوع السابق (0.03 = +3%). */
  change: number;
  status: "improved" | "stalled" | "declined";
}

export function compareWeeks(current: readonly ExerciseWeekIndex[], previous: readonly ExerciseWeekIndex[]): ExerciseChange[] {
  const prev = new Map(previous.map((p) => [p.contextKey, p]));
  const out: ExerciseChange[] = [];
  for (const c of current) {
    const p = prev.get(c.contextKey);
    if (!p || !(p.index > 0)) continue;
    const change = c.index / p.index - 1;
    const status = change > IMPROVED_ABOVE ? "improved" : change < DECLINED_BELOW ? "declined" : "stalled";
    out.push({ exerciseId: c.exerciseId, contextKey: c.contextKey, change, status });
  }
  return out;
}

export type WeeklyFocusKind = "attendance" | "recovery" | "volume_low" | "plateau" | "volume_high" | "keep_going";

export interface WeeklyReportInput {
  planned: number;
  done: number;
  changes: readonly ExerciseChange[];
  volume: readonly MuscleVolume[];
  prCount: number;
  /** تمارين كشف المحرك ثباتها 3 أسابيع (من plateau.ts). */
  plateauExerciseIds?: readonly string[];
  /** متوسط الجاهزية هذا الأسبوع (3–9) إن سُجّلت. */
  avgReadiness?: number | null;
}

export interface WeeklyReport {
  adherence: number | null;
  improved: ExerciseChange[];
  stalled: ExerciseChange[];
  declined: ExerciseChange[];
  lowVolume: MuscleId[];
  highVolume: MuscleId[];
  prCount: number;
  /** أهم شي واحد للأسبوع الجاي. */
  focus: { kind: WeeklyFocusKind; reason: Reason };
}

/**
 * أولوية «أهم شي»: الحضور (أقل من 75%) ← الاستشفاء (تراجع تمرينين، أو تمرين مع جاهزية أقل من 6)
 * ← عضلة حجمها قليل (الأبعد عن الحد الأدنى) ← تمرين ثابت ← عضلة حجمها زائد ← كمّل.
 */
export function weeklyReport(input: WeeklyReportInput): WeeklyReport {
  const improved = input.changes.filter((c) => c.status === "improved").sort((a, b) => b.change - a.change);
  const stalled = input.changes.filter((c) => c.status === "stalled");
  const declined = input.changes.filter((c) => c.status === "declined").sort((a, b) => a.change - b.change);
  const low = input.volume.filter((v) => v.status === "low").sort((a, b) => a.sets - a.range.min - (b.sets - b.range.min));
  const high = input.volume.filter((v) => v.status === "high").sort((a, b) => b.sets - a.sets);
  const adherence = input.planned > 0 ? Math.min(input.done, input.planned) / input.planned : null;

  let focus: WeeklyReport["focus"];
  if (adherence !== null && adherence < ATTENDANCE_FOCUS_BELOW) {
    focus = { kind: "attendance", reason: { key: "report.focus.attendance", vars: { done: input.done, planned: input.planned } } };
  } else if (declined.length >= 2 || (declined.length >= 1 && (input.avgReadiness ?? 9) < 6)) {
    focus = { kind: "recovery", reason: { key: "report.focus.recovery", vars: { count: declined.length } } };
  } else if (low.length > 0) {
    focus = { kind: "volume_low", reason: { key: "report.focus.volume_low", vars: { muscle: low[0].muscle, sets: low[0].sets, min: low[0].range.min } } };
  } else if (input.plateauExerciseIds && input.plateauExerciseIds.length > 0) {
    focus = { kind: "plateau", reason: { key: "report.focus.plateau", vars: { exerciseId: input.plateauExerciseIds[0] } } };
  } else if (high.length > 0) {
    focus = { kind: "volume_high", reason: { key: "report.focus.volume_high", vars: { muscle: high[0].muscle, sets: high[0].sets, max: high[0].range.max } } };
  } else {
    focus = { kind: "keep_going", reason: { key: "report.focus.keep_going" } };
  }

  return {
    adherence,
    improved,
    stalled,
    declined,
    lowVolume: low.map((v) => v.muscle),
    highVolume: high.map((v) => v.muscle),
    prCount: input.prCount,
    focus,
  };
}

export interface MonthlySummaryInput {
  weeks: readonly { planned: number; done: number; prCount: number; workSets: number; excused?: boolean }[];
  /** مؤشر أول وآخر أسبوع في الشهر لكل تمرين. */
  exercises: readonly { exerciseId: string; firstIndex: number; lastIndex: number }[];
  /** متوسط الوزن المتحرك أول وآخر الشهر (جرام)، إن وُجد. */
  weightAvgStartG?: number | null;
  weightAvgEndG?: number | null;
}

export interface MonthlySummary {
  sessionsDone: number;
  sessionsPlanned: number;
  adherence: number | null;
  totalWorkSets: number;
  prCount: number;
  bestImprovement: { exerciseId: string; change: number } | null;
  weightChangeG: number | null;
  highlight: Reason;
}

export function monthlySummary(input: MonthlySummaryInput): MonthlySummary {
  const counted = input.weeks.filter((w) => !w.excused);
  const sessionsPlanned = counted.reduce((a, w) => a + w.planned, 0);
  const sessionsDone = input.weeks.reduce((a, w) => a + w.done, 0);
  const capped = counted.reduce((a, w) => a + Math.min(w.done, w.planned), 0);
  const adherence = sessionsPlanned > 0 ? capped / sessionsPlanned : null;
  const prCount = input.weeks.reduce((a, w) => a + w.prCount, 0);
  const totalWorkSets = input.weeks.reduce((a, w) => a + w.workSets, 0);

  let bestImprovement: MonthlySummary["bestImprovement"] = null;
  for (const e of input.exercises) {
    if (!(e.firstIndex > 0)) continue;
    const change = e.lastIndex / e.firstIndex - 1;
    if (change > IMPROVED_ABOVE && (!bestImprovement || change > bestImprovement.change)) bestImprovement = { exerciseId: e.exerciseId, change };
  }
  const weightChangeG =
    input.weightAvgStartG && input.weightAvgEndG ? Math.round(input.weightAvgEndG - input.weightAvgStartG) : null;

  let highlight: Reason;
  if (sessionsDone === 0) highlight = { key: "report.month.empty" };
  else if (bestImprovement) highlight = { key: "report.month.best_improvement", vars: { exerciseId: bestImprovement.exerciseId, pct: Math.round(bestImprovement.change * 1000) / 10 } };
  else if (prCount > 0) highlight = { key: "report.month.prs", vars: { count: prCount } };
  else highlight = { key: "report.month.sessions", vars: { done: sessionsDone } };

  return { sessionsDone, sessionsPlanned, adherence, totalWorkSets, prCount, bestImprovement, weightChangeG, highlight };
}
