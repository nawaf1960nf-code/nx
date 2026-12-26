/**
 * أسبوع التخفيف (deload).
 *  - إلزامي عند 8 أسابيع من آخر تخفيف، ومقترح من الأسبوع 6.
 *  - أبكر (بعد 3 أسابيع على الأقل) إذا كان الأداء والجاهزية كلاهما نازلين أسبوعين متتاليين.
 * وصفة التخفيف: الوزن × 0.9، المجموعات × 0.5 (تقريب لأعلى، حد أدنى 1)، RIR لا يقل عن 4.
 * التخفيف لا يزيد الحمل ولا المجموعات أبدًا.
 */
import type { LoadType } from "@/lib/domain/types";
import { roundToAchievable } from "./load";
import type { LoadSettings, Reason, Trend } from "./types";

export const DELOAD_SUGGEST_WEEKS = 6;
export const DELOAD_FORCE_WEEKS = 8;
export const DELOAD_EARLY_MIN_WEEKS = 3;
export const DELOAD_LOAD_FACTOR = 0.9;
export const DELOAD_SETS_FACTOR = 0.5;
export const DELOAD_MIN_RIR = 4;
/** فرق أقل من 1% بين أسبوعين يعتبر ثباتًا. */
export const TREND_TOLERANCE = 0.01;

/** اتجاه آخر `steps` تغيّرات: نازل إذا كل تغيّر نزول بأكثر من التفاوت، وكذلك الصاعد. */
export function trendOf(values: readonly number[], steps = 2): Trend {
  if (values.length < steps + 1) return "flat";
  const tail = values.slice(-(steps + 1));
  let down = true;
  let up = true;
  for (let i = 1; i < tail.length; i++) {
    const prev = tail[i - 1];
    const tol = Math.abs(prev) * TREND_TOLERANCE;
    if (!(tail[i] < prev - tol)) down = false;
    if (!(tail[i] > prev + tol)) up = false;
  }
  return down ? "down" : up ? "up" : "flat";
}

export interface DeloadInput {
  /** أسابيع تدريب كاملة منذ آخر تخفيف (أو منذ بداية البرنامج). */
  weeksSinceDeload: number;
  /** مؤشر أداء أسبوعي (مثلًا متوسط مؤشرات التمارين الأساسية)، من الأقدم للأحدث. */
  weeklyPerformance: readonly number[];
  /** متوسط الجاهزية الأسبوعي (3–9)، من الأقدم للأحدث. */
  weeklyReadiness: readonly number[];
}

export interface DeloadPrescription {
  loadFactor: number;
  setsFactor: number;
  minRir: number;
}

export interface DeloadDecision {
  due: boolean;
  urgency: "none" | "suggested" | "required";
  trigger: "none" | "scheduled" | "max_weeks" | "early_fatigue";
  prescription: DeloadPrescription | null;
  reason: Reason;
}

const PRESCRIPTION: DeloadPrescription = {
  loadFactor: DELOAD_LOAD_FACTOR,
  setsFactor: DELOAD_SETS_FACTOR,
  minRir: DELOAD_MIN_RIR,
};

export function decideDeload(input: DeloadInput): DeloadDecision {
  const weeks = input.weeksSinceDeload;
  if (weeks >= DELOAD_FORCE_WEEKS) {
    return { due: true, urgency: "required", trigger: "max_weeks", prescription: PRESCRIPTION, reason: { key: "deload.max_weeks", vars: { weeks } } };
  }
  const perfDown = trendOf(input.weeklyPerformance) === "down";
  const readyDown = trendOf(input.weeklyReadiness) === "down";
  if (weeks >= DELOAD_EARLY_MIN_WEEKS && perfDown && readyDown) {
    return { due: true, urgency: "required", trigger: "early_fatigue", prescription: PRESCRIPTION, reason: { key: "deload.early", vars: { weeks } } };
  }
  if (weeks >= DELOAD_SUGGEST_WEEKS) {
    return { due: true, urgency: "suggested", trigger: "scheduled", prescription: PRESCRIPTION, reason: { key: "deload.scheduled", vars: { weeks } } };
  }
  return {
    due: false,
    urgency: "none",
    trigger: "none",
    prescription: null,
    reason: { key: "deload.not_due", vars: { weeks, left: DELOAD_SUGGEST_WEEKS - weeks } },
  };
}

/** وزن أسبوع التخفيف: لا يزيد عن الوزن الحالي أبدًا. في الأجهزة المساعدة يبقى كما هو (التخفيف بالمجموعات). */
export function deloadWeightG(
  weightG: number,
  loadType: LoadType,
  settings: LoadSettings = {},
  factor = DELOAD_LOAD_FACTOR,
): number {
  if (loadType === "assisted") return weightG;
  const f = Math.min(1, Math.max(0, factor));
  return Math.min(weightG, roundToAchievable(weightG * f, loadType, settings, "down"));
}

export function deloadSets(sets: number, factor = DELOAD_SETS_FACTOR): number {
  const f = Math.min(1, Math.max(0, factor));
  return Math.min(sets, Math.max(1, Math.ceil(sets * f)));
}
