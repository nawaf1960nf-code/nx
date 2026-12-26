import { MUSCLES, type Localized, type MuscleId } from "@/lib/domain/types";
import { messages, type MessageKey } from "@/lib/i18n";

/**
 * أسماء المجموعات العضلية كما تظهر للمستخدم (المجسم، المكتبة، البرامج).
 * النصوص نفسها في lib/i18n (المفاتيح muscle.<id>)؛ هذا الجدول مشتق منها للأماكن التي تحتاج الاسم باللغتين.
 */
export const MUSCLE_NAMES: Record<MuscleId, Localized> = Object.fromEntries(
  MUSCLES.map((id) => {
    const entry = messages[`muscle.${id}` as MessageKey];
    return [id, { ar: typeof entry.ar === "string" ? entry.ar : entry.ar.m, en: entry.en }];
  }),
) as Record<MuscleId, Localized>;

/** أي جهة من المجسم تُظهر المجموعة بوضوح (لتدوير الكاميرا تلقائيًا نحوها). */
export const MUSCLE_SIDE: Record<MuscleId, "front" | "back"> = {
  chest: "front",
  front_delts: "front",
  side_delts: "front",
  rear_delts: "back",
  biceps: "front",
  triceps: "back",
  forearms: "front",
  lats: "back",
  upper_back: "back",
  traps: "back",
  lower_back: "back",
  abs: "front",
  obliques: "front",
  glutes: "back",
  quads: "front",
  hamstrings: "back",
  adductors: "front",
  abductors: "back",
  calves: "back",
  hip_flexors: "front",
  neck: "front",
};

export function muscleName(id: MuscleId, locale: "ar" | "en"): string {
  return MUSCLE_NAMES[id][locale];
}

export function isMuscleId(value: string): value is MuscleId {
  return (MUSCLES as readonly string[]).includes(value);
}
