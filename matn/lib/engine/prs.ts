/**
 * الأرقام القياسية (PR). المقارنة دائمًا داخل نفس «سياق المقارنة» (history.ts):
 * نفس المستخدم + نفس التمرين، ولأنواع الجهاز/الكيبل/المساعد نفس الجهاز ونفس النادي.
 * أول مجموعة في أي سياق هي «خط أساس» وليست رقمًا قياسيًا، حتى لا نحتفل برقم وهمي.
 */
import type { SetLog } from "@/lib/domain/types";
import { estimate1RMForSet } from "./e1rm";
import { comparisonKey, workSets } from "./history";
import type { Reason } from "./types";

export type PRKind = "weight" | "reps_at_weight" | "e1rm" | "volume" | "reps" | "duration" | "distance";

export interface PR {
  kind: PRKind;
  exerciseId: string;
  value: number;
  previous: number;
  /** true لرقم e1RM: يُعرض مع وسم «تقديري». */
  estimated: boolean;
  reason: Reason;
}

function priorInContext(set: SetLog, history: readonly SetLog[]): SetLog[] {
  const key = comparisonKey(set);
  return workSets(history).filter((s) => s.id !== set.id && comparisonKey(s) === key && s.performedAt <= set.performedAt);
}

function pr(kind: PRKind, set: SetLog, value: number, previous: number, vars: Reason["vars"] = {}): PR {
  return { kind, exerciseId: set.exerciseId, value, previous, estimated: kind === "e1rm", reason: { key: `pr.${kind}` as Reason["key"], vars: { exerciseId: set.exerciseId, ...vars } } };
}

/** أرقام قياسية حققتها مجموعة واحدة جديدة مقابل السجل السابق. */
export function detectSetPRs(set: SetLog, history: readonly SetLog[], opts: { bodyWeightG?: number | null } = {}): PR[] {
  if (set.kind !== "work" || set.deletedAt !== null) return [];
  const prior = priorInContext(set, history);
  if (prior.length === 0) return [];
  const out: PR[] = [];

  if (set.loadType === "time") {
    const prev = Math.max(...prior.map((s) => s.durationSec ?? 0));
    if ((set.durationSec ?? 0) > prev && prev > 0) out.push(pr("duration", set, set.durationSec ?? 0, prev, { seconds: set.durationSec ?? 0 }));
    return out;
  }
  if (set.loadType === "distance") {
    const prev = Math.max(...prior.map((s) => s.distanceM ?? 0));
    if ((set.distanceM ?? 0) > prev && prev > 0) out.push(pr("distance", set, set.distanceM ?? 0, prev, { meters: set.distanceM ?? 0 }));
    return out;
  }

  const reps = set.reps ?? 0;
  if (reps < 1) return out;
  const priorReps = prior.filter((s) => (s.reps ?? 0) >= 1);
  if (priorReps.length === 0) return out;

  if (set.loadType === "bodyweight" || set.loadType === "band") {
    const prev = Math.max(...priorReps.map((s) => s.reps ?? 0));
    if (reps > prev) out.push(pr("reps", set, reps, prev, { reps }));
    return out;
  }

  const w = set.weightG ?? 0;
  const assisted = set.loadType === "assisted";
  const weights = priorReps.map((s) => s.weightG ?? 0);
  const prevBest = assisted ? Math.min(...weights) : Math.max(...weights);
  const weightPR = assisted ? w < prevBest : w > prevBest;
  if (weightPR) {
    out.push(pr("weight", set, w, prevBest, { weightW: w, reps }));
  } else {
    const same = priorReps.filter((s) => (s.weightG ?? 0) === w);
    if (same.length > 0) {
      const prev = Math.max(...same.map((s) => s.reps ?? 0));
      if (reps > prev) out.push(pr("reps_at_weight", set, reps, prev, { weightW: w, reps }));
    }
  }

  const est = estimate1RMForSet(set, opts.bodyWeightG);
  if (est) {
    const prevEst = priorReps
      .map((s) => estimate1RMForSet(s, opts.bodyWeightG)?.valueG ?? 0)
      .reduce((a, b) => Math.max(a, b), 0);
    if (prevEst > 0 && est.valueG > prevEst) out.push(pr("e1rm", set, est.valueG, prevEst, { weightW: est.valueG }));
  }
  return out;
}

/** حجم التمرين في جلسة = مجموع (الوزن × التكرارات) لمجموعات العمل، بالجرام×تكرار. */
export function sessionVolumeG(sets: readonly Pick<SetLog, "weightG" | "reps" | "kind" | "deletedAt">[]): number {
  return workSets(sets).reduce((sum, s) => sum + (s.weightG ?? 0) * (s.reps ?? 0), 0);
}

const VOLUME_PR_TYPES: readonly SetLog["loadType"][] = ["barbell_total", "dumbbell_each", "machine", "cable"];

/**
 * رقم قياسي للحجم: حجم التمرين في هذه الجلسة أعلى من أي جلسة سابقة في نفس السياق.
 * يُحسب عند إنهاء الجلسة. sessionSets = مجموعات تمرين واحد في الجلسة الحالية.
 */
export function detectVolumePR(sessionSets: readonly SetLog[], history: readonly SetLog[]): PR | null {
  const current = workSets(sessionSets);
  if (current.length === 0) return null;
  const first = current[0];
  if (!VOLUME_PR_TYPES.includes(first.loadType)) return null;
  const key = comparisonKey(first);
  const sameCtx = current.filter((s) => comparisonKey(s) === key);
  const value = sessionVolumeG(sameCtx);
  const perSession = new Map<string, number>();
  for (const s of workSets(history)) {
    if (s.sessionId === first.sessionId || comparisonKey(s) !== key) continue;
    perSession.set(s.sessionId, (perSession.get(s.sessionId) ?? 0) + (s.weightG ?? 0) * (s.reps ?? 0));
  }
  if (perSession.size === 0) return null;
  const previous = Math.max(...perSession.values());
  if (!(value > previous) || previous <= 0) return null;
  return pr("volume", first, value, previous, { volumeW: value });
}
