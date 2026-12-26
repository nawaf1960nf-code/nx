/**
 * تطور تمرين واحد داخل «سياق المقارنة» (نفس التمرين، وللأجهزة نفس الجهاز والنادي):
 * اتجاه الحد الأقصى التقديري، أفضل المجموعات، آخر الجلسات، وكشف الثبات.
 */
import type { ISODate, LoadType, SetLog, Target } from "@/lib/domain/types";
import {
  comparisonKey,
  detectPlateau,
  estimate1RMForSet,
  MACHINE_BOUND_LOAD_TYPES,
  sessionPerformanceIndex,
  sessionsInContext,
  weekStart,
  type LoadSettings,
  type PlateauChangeKind,
  type PlateauResult,
} from "@/lib/engine";
import { trainingSets, type ToLocalDate } from "./common";

export interface ExerciseContext {
  key: string;
  exerciseId: string;
  loadType: LoadType;
  /** للأجهزة والكيبل فقط؛ غير ذلك null. */
  gymId: string | null;
  machineLabel: string | null;
  machineBound: boolean;
  sessions: number;
  lastAt: string;
  /** عيّنة من السياق تُمرَّر لدوال المحرك. */
  sample: SetLog;
}

/** كل السياقات التي لها سجل، الأحدث تمرينًا أولًا. */
export function listExerciseContexts(sets: readonly SetLog[]): ExerciseContext[] {
  const map = new Map<string, { sample: SetLog; sessions: Set<string>; lastAt: string }>();
  for (const s of trainingSets(sets)) {
    const key = comparisonKey(s);
    const cur = map.get(key);
    if (cur) {
      cur.sessions.add(s.sessionId);
      if (s.performedAt > cur.lastAt) cur.lastAt = s.performedAt;
    } else map.set(key, { sample: s, sessions: new Set([s.sessionId]), lastAt: s.performedAt });
  }
  return [...map.entries()]
    .map(([key, v]) => {
      const machineBound = MACHINE_BOUND_LOAD_TYPES.includes(v.sample.loadType);
      return {
        key,
        exerciseId: v.sample.exerciseId,
        loadType: v.sample.loadType,
        gymId: machineBound ? v.sample.gymId : null,
        machineLabel: machineBound ? v.sample.machineLabel : null,
        machineBound,
        sessions: v.sessions.size,
        lastAt: v.lastAt,
        sample: v.sample,
      };
    })
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt) || a.key.localeCompare(b.key));
}

/** ما يُرسم في المنحنى: الحد الأقصى التقديري حيث يصح، وإلا مقياس نوع التمرين. */
export type TrendMetric = "e1rm" | "weight" | "reps" | "duration" | "distance";

export interface SessionPoint {
  sessionId: string;
  at: string;
  date: ISODate;
  sets: SetLog[];
  /** قيمة المقياس المختار لهذه الجلسة؛ null إذا لا تصلح (مثل كل المجموعات فوق 10 تكرارات). */
  value: number | null;
}

export interface BestSet {
  set: SetLog;
  date: ISODate;
  /** للحد الأقصى التقديري فقط. */
  e1rmG?: number;
}

export interface ExerciseProgress {
  context: ExerciseContext;
  metric: TrendMetric;
  /** كل الجلسات من الأقدم للأحدث. */
  points: SessionPoint[];
  /** آخر 5 جلسات، الأحدث أولًا. */
  recent: SessionPoint[];
  best: { heaviest: BestSet | null; e1rm: BestSet | null; mostReps: BestSet | null };
  /** التغير بين أول وآخر نقطة صالحة (نسبة)، أو null إذا أقل من نقطتين. */
  change: { first: number; last: number; ratio: number } | null;
  /** أفضل مؤشر أداء لكل أسبوع تدرّب فيه (أسبوع يبدأ السبت)، من الأقدم. */
  weeklyBest: { weekStart: ISODate; index: number }[];
}

function metricFor(loadType: LoadType, anyE1rm: boolean): TrendMetric {
  if (loadType === "time") return "duration";
  if (loadType === "distance") return "distance";
  if (loadType === "bodyweight" || loadType === "band") return "reps";
  return anyE1rm ? "e1rm" : "weight";
}

function max(values: number[]): number | null {
  const v = values.filter((x) => x > 0);
  return v.length ? Math.max(...v) : null;
}

export function buildExerciseProgress(
  sets: readonly SetLog[],
  context: ExerciseContext,
  toLocalDate: ToLocalDate,
  opts: { bodyWeightG?: number | null } = {},
): ExerciseProgress {
  const groups = sessionsInContext(sets, context.sample);
  const e1rmOf = (s: SetLog) => estimate1RMForSet(s, opts.bodyWeightG)?.valueG ?? 0;
  const anyE1rm = groups.some((g) => g.sets.some((s) => e1rmOf(s) > 0));
  const metric = metricFor(context.loadType, anyE1rm);
  const valueOf = (list: SetLog[]): number | null => {
    switch (metric) {
      case "e1rm":
        return max(list.map(e1rmOf));
      case "weight":
        return max(list.filter((s) => (s.reps ?? 0) > 0).map((s) => s.weightG ?? 0));
      case "reps":
        return max(list.map((s) => s.reps ?? 0));
      case "duration":
        return max(list.map((s) => s.durationSec ?? 0));
      case "distance":
        return max(list.map((s) => s.distanceM ?? 0));
    }
  };
  const points: SessionPoint[] = groups.map((g) => ({ sessionId: g.sessionId, at: g.at, date: toLocalDate(g.at), sets: g.sets, value: valueOf(g.sets) }));

  const all = groups.flatMap((g) => g.sets);
  const withReps = all.filter((s) => (s.reps ?? 0) > 0);
  const pick = (list: SetLog[], better: (a: SetLog, b: SetLog) => boolean): SetLog | null => list.reduce<SetLog | null>((best, s) => (best === null || better(s, best) ? s : best), null);
  const weighted = withReps.filter((s) => (s.weightG ?? 0) > 0);
  const assisted = context.loadType === "assisted";
  // في الأجهزة المساعدة الرقم الأقل هو الأصعب.
  const heaviest = pick(weighted, (a, b) => {
    const wa = a.weightG ?? 0;
    const wb = b.weightG ?? 0;
    return wa === wb ? (a.reps ?? 0) > (b.reps ?? 0) : assisted ? wa < wb : wa > wb;
  });
  const bestE = pick(
    all.filter((s) => e1rmOf(s) > 0),
    (a, b) => e1rmOf(a) > e1rmOf(b),
  );
  const mostReps = pick(withReps, (a, b) => ((a.reps ?? 0) === (b.reps ?? 0) ? (a.weightG ?? 0) > (b.weightG ?? 0) : (a.reps ?? 0) > (b.reps ?? 0)));
  const wrap = (s: SetLog | null): BestSet | null => (s ? { set: s, date: toLocalDate(s.performedAt) } : null);

  const valid = points.filter((p) => p.value !== null);
  const change = valid.length >= 2 ? { first: valid[0].value as number, last: valid[valid.length - 1].value as number, ratio: (valid[valid.length - 1].value as number) / (valid[0].value as number) - 1 } : null;

  const perWeek = new Map<ISODate, number>();
  for (const g of groups) {
    const idx = sessionPerformanceIndex(context.loadType, g.sets, opts.bodyWeightG);
    if (idx === null) continue;
    const ws = weekStart(toLocalDate(g.at));
    perWeek.set(ws, Math.max(perWeek.get(ws) ?? 0, idx));
  }
  const weeklyBest = [...perWeek.entries()].map(([ws, index]) => ({ weekStart: ws, index })).sort((a, b) => a.weekStart.localeCompare(b.weekStart));

  return {
    context,
    metric,
    points,
    recent: points.slice(-5).reverse(),
    best: { heaviest: wrap(heaviest), e1rm: bestE ? { set: bestE, date: toLocalDate(bestE.performedAt), e1rmG: e1rmOf(bestE) } : null, mostReps: wrap(mostReps) },
    change,
    weeklyBest,
  };
}

export interface Prescription {
  target: Target;
  sets: number;
  /** program = من بند البرنامج النشط؛ inferred = مأخوذ من آخر جلسة لأن التمرين خارج البرنامج. */
  source: "program" | "inferred";
}

/** وصفة تقريبية من آخر جلسة: عدد مجموعاتها ومدى تكراراتها الفعلي. */
export function inferPrescription(last: readonly SetLog[]): Prescription {
  const reps = last.map((s) => s.reps ?? 0).filter((r) => r > 0);
  const sets = Math.max(1, last.length);
  if (reps.length > 0) return { target: { kind: "reps", min: Math.min(...reps), max: Math.max(...reps) }, sets, source: "inferred" };
  const dur = Math.max(0, ...last.map((s) => s.durationSec ?? 0));
  if (dur > 0) return { target: { kind: "time", seconds: dur }, sets, source: "inferred" };
  const dist = Math.max(0, ...last.map((s) => s.distanceM ?? 0));
  if (dist > 0) return { target: { kind: "distance", meters: dist }, sets, source: "inferred" };
  return { target: { kind: "amrap" }, sets, source: "inferred" };
}

export interface PlateauOptions {
  prescription: Prescription;
  settings?: LoadSettings;
  muscleVolumeHigh?: boolean;
  alternativeIds?: readonly string[];
  tried?: readonly PlateauChangeKind[];
}

/** كشف الثبات من محرك المدرب. يحتاج 3 أسابيع تمرين على الأقل، وإلا plateau = false. */
export function plateauFor(progress: ExerciseProgress, opts: PlateauOptions): PlateauResult {
  return detectPlateau({
    weeklyBest: progress.weeklyBest.map((w) => w.index),
    loadType: progress.context.loadType,
    target: opts.prescription.target,
    sets: opts.prescription.sets,
    settings: opts.settings,
    muscleVolumeHigh: opts.muscleVolumeHigh,
    alternativeIds: opts.alternativeIds,
    tried: opts.tried,
  });
}
