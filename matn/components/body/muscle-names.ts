import { MUSCLES, type Localized, type MuscleId } from "@/lib/domain/types";

/** أسماء المجموعات العضلية كما تظهر للمستخدم (المجسم، المكتبة، البرامج). */
export const MUSCLE_NAMES: Record<MuscleId, Localized> = {
  chest: { ar: "الصدر", en: "Chest" },
  front_delts: { ar: "الكتف الأمامي", en: "Front delts" },
  side_delts: { ar: "الكتف الجانبي", en: "Side delts" },
  rear_delts: { ar: "الكتف الخلفي", en: "Rear delts" },
  biceps: { ar: "البايسبس", en: "Biceps" },
  triceps: { ar: "الترايسبس", en: "Triceps" },
  forearms: { ar: "الساعد", en: "Forearms" },
  lats: { ar: "الظهر العريض (المجانص)", en: "Lats" },
  upper_back: { ar: "وسط الظهر", en: "Mid back" },
  traps: { ar: "الترابيس", en: "Traps" },
  lower_back: { ar: "أسفل الظهر", en: "Lower back" },
  abs: { ar: "البطن", en: "Abs" },
  obliques: { ar: "الخواصر", en: "Obliques" },
  glutes: { ar: "المؤخرة", en: "Glutes" },
  quads: { ar: "الفخذ الأمامي", en: "Quads" },
  hamstrings: { ar: "الفخذ الخلفي", en: "Hamstrings" },
  adductors: { ar: "الفخذ الداخلي", en: "Adductors" },
  abductors: { ar: "جانب الورك", en: "Hip abductors" },
  calves: { ar: "السمانة", en: "Calves" },
  hip_flexors: { ar: "مثنيات الورك", en: "Hip flexors" },
  neck: { ar: "الرقبة", en: "Neck" },
};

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
