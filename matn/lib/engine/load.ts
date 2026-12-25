/**
 * القفزات والأوزان الممكنة فعلًا. كل وزن يقترحه المحرك يمر من هنا
 * حتى لا نقترح رقمًا لا يمكن تركيبه على البار أو الجهاز.
 */
import type { LoadType } from "@/lib/domain/types";
import type { LoadSettings } from "./types";

/** أنواع الحمل التي لها وزن خارجي قابل للتغيير. */
export const WEIGHTED_LOAD_TYPES: readonly LoadType[] = [
  "barbell_total",
  "dumbbell_each",
  "machine",
  "cable",
  "bodyweight_plus",
  "assisted",
];

/** القفزة العادية بالجرام (الدمبل لكل يد، البار كلي = 1.25 كجم لكل جهة). */
export const DEFAULT_STEP_G: Record<LoadType, number> = {
  barbell_total: 2500,
  dumbbell_each: 2500,
  machine: 5000,
  cable: 2500,
  bodyweight_plus: 2500,
  assisted: 5000,
  bodyweight: 0,
  band: 0,
  time: 0,
  distance: 0,
};

/** القفزات الصغيرة المتاحة عند تفعيل microLoading (الأصغر هو المستخدم). */
export const MICRO_STEPS_G: Record<LoadType, number[]> = {
  barbell_total: [1000, 500],
  dumbbell_each: [1250, 500],
  machine: [2500, 1250, 1000],
  cable: [1250],
  bodyweight_plus: [1250, 500],
  assisted: [2500],
  bodyweight: [],
  band: [],
  time: [],
  distance: [],
};

/** فوق هذه النسبة تعتبر القفزة «كبيرة» وننبّه المستخدم. */
export const BIG_JUMP_RATIO = 0.1;

export function isWeighted(loadType: LoadType): boolean {
  return WEIGHTED_LOAD_TYPES.includes(loadType);
}

export function resolveIncrementG(loadType: LoadType, settings: LoadSettings = {}): number {
  if (!isWeighted(loadType)) return 0;
  if (settings.incrementG !== undefined && settings.incrementG > 0) return Math.round(settings.incrementG);
  const micro = MICRO_STEPS_G[loadType];
  if (settings.microLoading && micro.length > 0) return Math.min(...micro);
  return DEFAULT_STEP_G[loadType];
}

function sortedAvailable(settings: LoadSettings): number[] | null {
  if (!settings.availableG || settings.availableG.length === 0) return null;
  return [...new Set(settings.availableG.filter((w) => w >= 0))].sort((a, b) => a - b);
}

function clamp(weightG: number, settings: LoadSettings): number {
  let w = Math.max(0, weightG, settings.minG ?? 0);
  if (settings.maxG !== undefined) w = Math.min(w, settings.maxG);
  return Math.round(w);
}

export type RoundMode = "nearest" | "down" | "up";

/** يقرّب أي وزن إلى أقرب وزن يمكن تركيبه. لا يرجع رقمًا سالبًا أبدًا. */
export function roundToAchievable(
  weightG: number,
  loadType: LoadType,
  settings: LoadSettings = {},
  mode: RoundMode = "nearest",
): number {
  const list = sortedAvailable(settings);
  if (list) {
    const below = list.filter((w) => w <= weightG);
    const above = list.filter((w) => w >= weightG);
    const lo = below.length ? below[below.length - 1] : list[0];
    const hi = above.length ? above[0] : list[list.length - 1];
    if (mode === "down") return lo;
    if (mode === "up") return hi;
    return weightG - lo <= hi - weightG ? lo : hi;
  }
  const inc = resolveIncrementG(loadType, settings);
  if (inc <= 0) return clamp(weightG, settings);
  const q = weightG / inc;
  const eps = 1e-9;
  const n = mode === "down" ? Math.floor(q + eps) : mode === "up" ? Math.ceil(q - eps) : Math.round(q);
  const min = settings.minG !== undefined ? Math.ceil(settings.minG / inc - eps) * inc : 0;
  const max = settings.maxG !== undefined ? Math.floor(settings.maxG / inc + eps) * inc : Infinity;
  return Math.round(Math.min(max, Math.max(min, 0, n * inc)));
}

export interface LoadChange {
  weightG: number;
  /** false إذا وصلنا لنهاية المدى (أقصى العمود، أو مساعدة صفر). */
  changed: boolean;
}

/**
 * خطوة واحدة أصعب أو أسهل. في الأجهزة المساعدة الرقم الأعلى أسهل،
 * فالأصعب = مساعدة أقل.
 */
export function stepLoad(
  weightG: number,
  loadType: LoadType,
  direction: "harder" | "easier",
  settings: LoadSettings = {},
): LoadChange {
  if (!isWeighted(loadType)) return { weightG, changed: false };
  const sign = (loadType === "assisted" ? -1 : 1) * (direction === "harder" ? 1 : -1);
  const list = sortedAvailable(settings);
  let next: number;
  if (list) {
    const candidates = sign > 0 ? list.filter((w) => w > weightG) : list.filter((w) => w < weightG);
    if (candidates.length === 0) return { weightG, changed: false };
    next = sign > 0 ? candidates[0] : candidates[candidates.length - 1];
  } else {
    const inc = resolveIncrementG(loadType, settings);
    const eps = 1e-9;
    const raw = sign > 0 ? (Math.floor(weightG / inc + eps) + 1) * inc : (Math.ceil(weightG / inc - eps) - 1) * inc;
    next = clamp(raw, settings);
  }
  return { weightG: next, changed: next !== weightG };
}

/**
 * تخفيف بنسبة تقريبية (5–10%)، مقرَّب لأسفل لوزن ممكن، وبخطوة واحدة على الأقل.
 * في الأجهزة المساعدة النسبة لا معنى لها (لا نعرف وزن الجسم دائمًا)،
 * فنزيد المساعدة خطوة (≤5%) أو خطوتين.
 */
export function reduceLoad(
  weightG: number,
  fraction: number,
  loadType: LoadType,
  settings: LoadSettings = {},
): LoadChange {
  if (!isWeighted(loadType)) return { weightG, changed: false };
  if (loadType === "assisted") {
    let cur = stepLoad(weightG, loadType, "easier", settings);
    if (fraction > 0.05 && cur.changed) {
      const second = stepLoad(cur.weightG, loadType, "easier", settings);
      cur = { weightG: second.weightG, changed: true };
    }
    return cur;
  }
  const target = roundToAchievable(weightG * (1 - fraction), loadType, settings, "down");
  if (target < weightG) return { weightG: target, changed: true };
  return stepLoad(weightG, loadType, "easier", settings);
}
