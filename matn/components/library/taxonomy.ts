import type { EquipmentId, Level, MuscleId, Place } from "@/lib/domain/types";
import type { ExerciseIndexEntry } from "@/lib/exercises";
import type { MessageKey } from "@/lib/i18n";

/** تصنيفات المالك للمكتبة: حديد، أجهزة، كيبل، دمبل، وزن الجسم، مطاط، لياقة، إطالة. */
export const LIBRARY_CATEGORIES = ["iron", "machines", "cable", "dumbbell", "bodyweight", "band", "cardio", "stretch"] as const;
export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number];

const WEIGHTS: readonly EquipmentId[] = ["barbell", "ez_bar", "plate", "smith", "machine", "cable", "dumbbell", "kettlebell", "band", "medicine_ball", "sled"];
const has = (entry: ExerciseIndexEntry, ...ids: EquipmentId[]) => ids.some((id) => entry.equipment.includes(id));
const isCardio = (entry: ExerciseIndexEntry) => entry.category === "conditioning" || entry.category === "plyometric";
const isStretch = (entry: ExerciseIndexEntry) => entry.category === "stretch" || entry.category === "mobility";
const isStrength = (entry: ExerciseIndexEntry) => entry.category === "strength";

/** التمرين قد يقع في أكثر من تصنيف (سميث = أجهزة، بنش بالدمبل = دمبل). اللياقة والإطالة تُحسبان بنوع التمرين. */
export function inCategory(entry: ExerciseIndexEntry, category: LibraryCategory): boolean {
  switch (category) {
    case "cardio":
      return isCardio(entry);
    case "stretch":
      return isStretch(entry);
    case "iron":
      return isStrength(entry) && has(entry, "barbell", "ez_bar", "plate") && !has(entry, "smith");
    case "machines":
      return isStrength(entry) && has(entry, "machine", "smith");
    case "cable":
      return isStrength(entry) && has(entry, "cable");
    case "dumbbell":
      return isStrength(entry) && has(entry, "dumbbell", "kettlebell");
    case "band":
      return isStrength(entry) && has(entry, "band");
    case "bodyweight":
      return isStrength(entry) && !has(entry, ...WEIGHTS);
  }
}

/** «حديد» في شاشة الجسم: أي تمرين يحتاج وزنًا خارجيًا (بار، دمبل، جهاز، كيبل...). */
export function usesWeights(entry: ExerciseIndexEntry): boolean {
  return has(entry, ...WEIGHTS);
}

export const CATEGORY_LABEL: Record<LibraryCategory, MessageKey> = {
  iron: "library.category.iron",
  machines: "library.category.machines",
  cable: "library.category.cable",
  dumbbell: "library.category.dumbbell",
  bodyweight: "library.category.bodyweight",
  band: "library.category.band",
  cardio: "library.category.cardio",
  stretch: "library.category.stretch",
};

/** المعدات المعروضة كفلتر (الأشيع؛ الباقي يُوصل له بالبحث). */
export const FILTER_EQUIPMENT: readonly EquipmentId[] = ["barbell", "dumbbell", "machine", "cable", "smith", "kettlebell", "ez_bar", "band", "bodyweight", "pullup_bar", "bench"];
export const LEVELS: readonly Level[] = ["beginner", "intermediate", "advanced"];
export const PLACES: readonly Place[] = ["gym", "home", "outdoor"];

export const equipmentKey = (id: EquipmentId) => `equipment.${id}` as const satisfies MessageKey;
export const levelKey = (id: Level) => `level.${id}` as const satisfies MessageKey;
export const placeKey = (id: Place) => `place.${id}` as const satisfies MessageKey;

export interface LibraryFilters {
  muscles: MuscleId[];
  equipment: EquipmentId[];
  level: Level | null;
  place: Place | null;
}

export const EMPTY_FILTERS: LibraryFilters = { muscles: [], equipment: [], level: null, place: null };

export function countFilters(f: LibraryFilters): number {
  return f.muscles.length + f.equipment.length + (f.level ? 1 : 0) + (f.place ? 1 : 0);
}
