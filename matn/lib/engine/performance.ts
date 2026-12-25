/**
 * مؤشر أداء الجلسة لتمرين واحد + كشف هبوط الأداء جلستين متتاليتين.
 * المؤشر رقم داخلي للمقارنة مع نفس المستخدم ونفس التمرين فقط، ولا يُعرض كـ 1RM:
 *  - تمارين بوزن: أفضل (الحمل × (1 + التكرارات ÷ 30)) بين مجموعات العمل.
 *  - وزن الجسم/المطاط: أعلى تكرارات في مجموعة.
 *  - وقت: أطول مدة. مسافة: أطول مسافة.
 *  - الأجهزة المساعدة: الحمل = وزن الجسم − المساعدة (وزن مرجعي 80 كجم إذا لم يُعرف، للمقارنة الذاتية فقط).
 */
import type { LoadType } from "@/lib/domain/types";
import { isWeighted, reduceLoad } from "./load";
import { workSets } from "./history";
import type { LoadSettings, Reason, SetInput } from "./types";

export const REFERENCE_BODY_WEIGHT_G = 80_000;

export function sessionPerformanceIndex(
  loadType: LoadType,
  sets: readonly SetInput[],
  bodyWeightG?: number | null,
): number | null {
  const live = workSets(sets);
  if (live.length === 0) return null;
  if (loadType === "time") {
    const best = Math.max(...live.map((s) => s.durationSec ?? 0));
    return best > 0 ? best : null;
  }
  if (loadType === "distance") {
    const best = Math.max(...live.map((s) => s.distanceM ?? 0));
    return best > 0 ? best : null;
  }
  let best = 0;
  for (const s of live) {
    const reps = s.reps ?? 0;
    if (reps <= 0) {
      // تمرين ثبات مسجل بنوع حمل آخر: المدة هي المؤشر.
      best = Math.max(best, s.durationSec ?? 0);
      continue;
    }
    let load: number;
    if (loadType === "bodyweight" || loadType === "band") load = 0;
    else if (loadType === "assisted") load = Math.max(1000, (bodyWeightG ?? REFERENCE_BODY_WEIGHT_G) - (s.weightG ?? 0));
    else if (loadType === "bodyweight_plus") load = (bodyWeightG ?? REFERENCE_BODY_WEIGHT_G) + (s.weightG ?? 0);
    else load = s.weightG ?? 0;
    best = Math.max(best, load > 0 ? load * (1 + reps / 30) : reps);
  }
  return best > 0 ? best : null;
}

/** أقل فرق يعتبر هبوطًا حقيقيًا وليس تذبذبًا عاديًا. */
export const DROP_TOLERANCE = 0.02;
export const DROP_HOLD_BELOW = 0.05;
export const DROP_BIG = 0.1;
export const DROP_REDUCE_SMALL = 0.05;
export const DROP_REDUCE_BIG = 0.1;

export interface PerformanceDropInput {
  /** مؤشرات الجلسات لنفس التمرين ونفس السياق، من الأقدم للأحدث. */
  indices: readonly number[];
  loadType: LoadType;
  /** وزن آخر جلسة. */
  currentWeightG: number | null;
  settings?: LoadSettings;
}

export interface PerformanceDropResult {
  dropped: boolean;
  /** نسبة الهبوط عن الجلسة المرجعية (0..1). */
  dropRatio: number;
  action: "none" | "hold" | "reduce";
  reduceFraction: number;
  suggestedWeightG: number | null;
  /** سؤال للمستخدم عن النوم والأكل، يظهر فقط عند الهبوط. */
  prompt: { key: "prompt.sleep_food"; questions: ["sleep", "food"] } | null;
  reason: Reason | null;
}

/**
 * الهبوط = آخر جلستين كلتاهما أقل من الجلسة التي قبلهما بأكثر من 2%.
 * هبوط < 5%: ثبّت الوزن. 5–10%: خفّف 5%. أكثر من 10%: خفّف 10%.
 */
export function detectPerformanceDrop(input: PerformanceDropInput): PerformanceDropResult {
  const none: PerformanceDropResult = {
    dropped: false,
    dropRatio: 0,
    action: "none",
    reduceFraction: 0,
    suggestedWeightG: input.currentWeightG,
    prompt: null,
    reason: null,
  };
  const n = input.indices.length;
  if (n < 3) return none;
  const baseline = input.indices[n - 3];
  const prev = input.indices[n - 2];
  const last = input.indices[n - 1];
  if (!(baseline > 0)) return none;
  const limit = baseline * (1 - DROP_TOLERANCE);
  if (!(prev < limit && last < limit)) return none;

  const dropRatio = 1 - last / baseline;
  const prompt = { key: "prompt.sleep_food" as const, questions: ["sleep", "food"] as ["sleep", "food"] };
  const pct = Math.round(dropRatio * 100);
  if (dropRatio < DROP_HOLD_BELOW || !isWeighted(input.loadType) || input.currentWeightG === null) {
    return { dropped: true, dropRatio, action: "hold", reduceFraction: 0, suggestedWeightG: input.currentWeightG, prompt, reason: { key: "drop.hold", vars: { pct } } };
  }
  const fraction = dropRatio > DROP_BIG ? DROP_REDUCE_BIG : DROP_REDUCE_SMALL;
  const next = reduceLoad(input.currentWeightG, fraction, input.loadType, input.settings ?? {});
  if (!next.changed) {
    return { dropped: true, dropRatio, action: "hold", reduceFraction: 0, suggestedWeightG: input.currentWeightG, prompt, reason: { key: "drop.hold", vars: { pct } } };
  }
  return {
    dropped: true,
    dropRatio,
    action: "reduce",
    reduceFraction: fraction,
    suggestedWeightG: next.weightG,
    prompt,
    reason: { key: input.loadType === "assisted" ? "drop.assist_more" : "drop.reduce", vars: { pct, cutPct: Math.round(fraction * 100), weightW: next.weightG } },
  };
}
