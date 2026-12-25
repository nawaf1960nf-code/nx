// ملف مولَّد من tools/exercises/import.mjs — لا يُعدَّل يدويًا.
type Loader = () => Promise<{ default: unknown }>;

/** تفاصيل التمارين مقسمة حسب العضلة الأساسية الأولى؛ كل ملف يُحمَّل عند الحاجة فقط. */
export const DETAIL_CHUNKS: Record<string, Loader> = {
  abductors: () => import("@/data/exercises/detail/abductors.json"),
  abs: () => import("@/data/exercises/detail/abs.json"),
  adductors: () => import("@/data/exercises/detail/adductors.json"),
  biceps: () => import("@/data/exercises/detail/biceps.json"),
  calves: () => import("@/data/exercises/detail/calves.json"),
  chest: () => import("@/data/exercises/detail/chest.json"),
  forearms: () => import("@/data/exercises/detail/forearms.json"),
  front_delts: () => import("@/data/exercises/detail/front_delts.json"),
  glutes: () => import("@/data/exercises/detail/glutes.json"),
  hamstrings: () => import("@/data/exercises/detail/hamstrings.json"),
  hip_flexors: () => import("@/data/exercises/detail/hip_flexors.json"),
  lats: () => import("@/data/exercises/detail/lats.json"),
  lower_back: () => import("@/data/exercises/detail/lower_back.json"),
  neck: () => import("@/data/exercises/detail/neck.json"),
  obliques: () => import("@/data/exercises/detail/obliques.json"),
  quads: () => import("@/data/exercises/detail/quads.json"),
  rear_delts: () => import("@/data/exercises/detail/rear_delts.json"),
  side_delts: () => import("@/data/exercises/detail/side_delts.json"),
  traps: () => import("@/data/exercises/detail/traps.json"),
  triceps: () => import("@/data/exercises/detail/triceps.json"),
  upper_back: () => import("@/data/exercises/detail/upper_back.json"),
};
