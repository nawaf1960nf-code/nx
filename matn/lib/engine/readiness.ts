/**
 * الجاهزية: 3 أسئلة سريعة (النوم، التعب، ألم العضلات؛ كل واحد 1–3) → تعديل حمل/حجم اليوم.
 * المجموع من 3 إلى 9:
 *   8–9  كمّل كما هو.
 *   6–7  نقص مجموعة من كل تمرين وخل تكرار إضافي في الخزان (RIR +1)، الوزن كما هو.
 *   4–5  خفّف الوزن 10% + نقص مجموعة + RIR +1.
 *   3    الأفضل راحة أو حركة خفيفة؛ لو أصر المستخدم نطبّق تعديل 4–5.
 * التعديل لا يزيد الحمل أبدًا.
 */
import type { ProgramDay, Readiness } from "@/lib/domain/types";
import type { Reason } from "./types";

export type ReadinessLevel = "good" | "moderate" | "low" | "rest";

export interface ReadinessAdjustment {
  score: number;
  level: ReadinessLevel;
  /** يُضرب في وزن اليوم (≤ 1). */
  loadFactor: number;
  /** يُضاف لعدد المجموعات (≤ 0). */
  setsDelta: number;
  /** يُضاف لـ RIR المستهدف (≥ 0). */
  rirDelta: number;
  suggestRest: boolean;
  /** ألم عضلي شديد: الواجهة تسأل أي عضلة وتقترح تبديل اليوم. */
  sorenessFlag: boolean;
  reason: Reason;
}

export const READINESS_LOW_LOAD_FACTOR = 0.9;
export const READINESS_MIN_SETS = 2;

export function readinessScore(r: Readiness): number {
  return r.sleep + r.fatigue + r.soreness;
}

export function assessReadiness(r: Readiness): ReadinessAdjustment {
  const score = readinessScore(r);
  const sorenessFlag = r.soreness === 1;
  if (score >= 8) {
    return { score, level: "good", loadFactor: 1, setsDelta: 0, rirDelta: 0, suggestRest: false, sorenessFlag, reason: { key: "readiness.good" } };
  }
  if (score >= 6) {
    return {
      score,
      level: "moderate",
      loadFactor: 1,
      setsDelta: -1,
      rirDelta: 1,
      suggestRest: false,
      sorenessFlag,
      reason: { key: sorenessFlag ? "readiness.moderate_sore" : "readiness.moderate" },
    };
  }
  const low = { loadFactor: READINESS_LOW_LOAD_FACTOR, setsDelta: -1, rirDelta: 1 };
  if (score >= 4) {
    return { score, level: "low", ...low, suggestRest: false, sorenessFlag, reason: { key: "readiness.low", vars: { pct: 10 } } };
  }
  return { score, level: "rest", ...low, suggestRest: true, sorenessFlag, reason: { key: "readiness.rest", vars: { pct: 10 } } };
}

export function adjustedSets(sets: number, adj: Pick<ReadinessAdjustment, "setsDelta">): number {
  if (adj.setsDelta >= 0) return sets;
  // لا ننزل تحت مجموعتين، ولا نزيد تمرينًا مجموعاته أصلًا أقل من ذلك.
  return Math.min(sets, Math.max(READINESS_MIN_SETS, sets + adj.setsDelta));
}

/** يطبّق التعديل على يوم البرنامج (نسخة جديدة). الأوزان تُضرب في loadFactor عند العرض. */
export function applyReadinessToDay(day: ProgramDay, adj: ReadinessAdjustment): ProgramDay {
  if (adj.setsDelta === 0 && adj.rirDelta === 0) return day;
  return {
    ...day,
    blocks: day.blocks.map((b) => ({
      ...b,
      items: b.items.map((it) => ({
        ...it,
        sets: adjustedSets(it.sets, adj),
        rir: it.rir !== undefined ? it.rir + adj.rirDelta : it.rir,
      })),
    })),
  };
}
