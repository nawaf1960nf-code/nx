/**
 * الحد الأقصى التقديري لتكرار واحد (e1RM).
 * المعادلة المعتمدة: Epley (1985) — e1RM = الوزن × (1 + التكرارات ÷ 30)، وتكرار واحد = الوزن نفسه.
 * Brzycki (1993) متاحة للمقارنة: الوزن × 36 ÷ (37 − التكرارات).
 * لا نحسب من مجموعات فوق 10 تكرارات (الدقة تنهار)، والنتيجة دائمًا موسومة «تقديري».
 */
import type { LoadType } from "@/lib/domain/types";

export const E1RM_MAX_REPS = 10;
/** مفتاح ترجمة الوسم الإلزامي بجانب أي رقم e1RM. */
export const E1RM_LABEL_KEY = "label.estimated" as const;

export function epley1RM(weightG: number, reps: number): number {
  return reps === 1 ? weightG : weightG * (1 + reps / 30);
}

export function brzycki1RM(weightG: number, reps: number): number {
  return (weightG * 36) / (37 - reps);
}

export interface E1RMEstimate {
  valueG: number;
  formula: "epley";
  estimated: true;
  labelKey: typeof E1RM_LABEL_KEY;
  fromWeightG: number;
  fromReps: number;
}

/** يرجع null إذا كانت المجموعة غير صالحة للتقدير (أكثر من 10 تكرارات، أو بلا وزن). */
export function estimate1RM(weightG: number | null, reps: number | null): E1RMEstimate | null {
  if (weightG === null || reps === null) return null;
  if (!Number.isFinite(weightG) || weightG <= 0) return null;
  if (!Number.isInteger(reps) || reps < 1 || reps > E1RM_MAX_REPS) return null;
  return {
    valueG: Math.round(epley1RM(weightG, reps)),
    formula: "epley",
    estimated: true,
    labelKey: E1RM_LABEL_KEY,
    fromWeightG: weightG,
    fromReps: reps,
  };
}

/**
 * الحمل الفعلي المرفوع: للأنواع المرتبطة بوزن الجسم نحتاج وزن الجسم، وإلا null.
 * dumbbell_each يبقى وزن اليد الواحدة (المقارنة دائمًا مع نفس التمرين).
 */
export function effectiveLoadG(loadType: LoadType, weightG: number | null, bodyWeightG?: number | null): number | null {
  switch (loadType) {
    case "barbell_total":
    case "dumbbell_each":
    case "machine":
    case "cable":
      return weightG !== null && weightG > 0 ? weightG : null;
    case "bodyweight_plus":
      return bodyWeightG ? bodyWeightG + (weightG ?? 0) : null;
    case "assisted": {
      if (!bodyWeightG) return null;
      const load = bodyWeightG - (weightG ?? 0);
      return load > 0 ? load : null;
    }
    case "bodyweight":
      return bodyWeightG ?? null;
    default:
      return null;
  }
}

export function estimate1RMForSet(
  set: { loadType: LoadType; weightG: number | null; reps: number | null },
  bodyWeightG?: number | null,
): E1RMEstimate | null {
  return estimate1RM(effectiveLoadG(set.loadType, set.weightG, bodyWeightG), set.reps);
}
