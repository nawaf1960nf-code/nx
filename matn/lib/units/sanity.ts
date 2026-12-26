import type { LoadType } from "@/lib/domain/types";

/**
 * كاشف «القفزة المريبة»: 800 بدل 80، أو 8 بدل 80. لا يمنع الحفظ؛ الواجهة تطلب تأكيدًا فقط.
 */

export type WeightWarning =
  | "above_max" // فوق الحد المعقول لهذا النوع من التمارين
  | "below_min" // بار أخف من أخف بار موجود
  | "jump_up" // أكثر من 1.5 ضعف آخر وزن
  | "jump_down"; // أقل من نصف آخر وزن

export interface WeightCheck {
  suspicious: boolean;
  reason: WeightWarning | null;
  /** الوزن الجديد ÷ آخر وزن، أو null إذا لا يوجد سابق. */
  ratio: number | null;
}

export const JUMP_UP_RATIO = 1.5;
export const JUMP_DOWN_RATIO = 0.5;
/** فرق أقل من هذا لا يُعتبر قفزة (2.5 → 5 كجم دمبل ضعف، لكنه طبيعي). */
export const JUMP_MIN_DIFF_G = 10_000;

/** حدود معقولة لكل نوع حمل، بالجرام. خارجها يحتاج تأكيد دائمًا. */
export const SANE_BOUNDS_G: Partial<Record<LoadType, { min: number; max: number }>> = {
  barbell_total: { min: 5_000, max: 500_000 },
  dumbbell_each: { min: 500, max: 100_000 },
  machine: { min: 500, max: 500_000 },
  cable: { min: 500, max: 200_000 },
  bodyweight_plus: { min: 0, max: 200_000 },
  assisted: { min: 0, max: 150_000 },
};

export interface WeightCheckInput {
  weightG: number;
  /** آخر وزن لنفس التمرين (ونفس الجهاز/النادي إن وجد). */
  lastWeightG?: number | null;
  loadType: LoadType;
}

export function checkWeight(input: WeightCheckInput): WeightCheck {
  const { weightG, loadType } = input;
  const last = input.lastWeightG ?? null;
  const ratio = last !== null && last > 0 ? weightG / last : null;
  const flag = (reason: WeightWarning): WeightCheck => ({ suspicious: true, reason, ratio });

  const bounds = SANE_BOUNDS_G[loadType];
  if (bounds) {
    if (weightG > bounds.max) return flag("above_max");
    if (weightG > 0 && weightG < bounds.min) return flag("below_min");
  }
  if (ratio !== null && last !== null && Math.abs(weightG - last) >= JUMP_MIN_DIFF_G) {
    if (ratio > JUMP_UP_RATIO) return flag("jump_up");
    if (ratio < JUMP_DOWN_RATIO) return flag("jump_down");
  }
  return { suspicious: false, reason: null, ratio };
}

/** تكرارات فوق 100 في مجموعة واحدة غالبًا خطأ كتابة. */
export const MAX_SANE_REPS = 100;
export function checkReps(reps: number): boolean {
  return Number.isInteger(reps) && reps >= 0 && reps <= MAX_SANE_REPS;
}
