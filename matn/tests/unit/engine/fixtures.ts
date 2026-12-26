/** بيانات اختبار مشتركة لمحرك المدرب: مكتبة تمارين صغيرة ومصنع مجموعات. */
import type { EquipmentId, ExerciseCategory, Joint, Level, LoadType, MuscleId, Place, SetLog } from "@/lib/domain/types";
import type { ExerciseInfo } from "@/lib/engine";

const ALL: Place[] = ["gym", "home", "outdoor"];
const GYM: Place[] = ["gym"];

function ex(
  id: string,
  primary: MuscleId[],
  secondary: MuscleId[],
  equipment: EquipmentId[],
  loadType: LoadType,
  stressedJoints: Joint[],
  extra: { level?: Level; places?: Place[]; category?: ExerciseCategory; alternativeIds?: string[] } = {},
): Omit<ExerciseInfo, "popularity"> {
  return {
    id,
    primary,
    secondary,
    equipment,
    loadType,
    stressedJoints,
    level: extra.level ?? "beginner",
    places: extra.places ?? GYM,
    category: extra.category ?? "strength",
    alternativeIds: extra.alternativeIds,
  };
}

const RAW = [
  ex("bb_bench", ["chest"], ["front_delts", "triceps"], ["barbell", "bench"], "barbell_total", ["shoulder", "elbow", "wrist"]),
  ex("squat", ["quads"], ["glutes", "hamstrings", "lower_back"], ["barbell"], "barbell_total", ["knee", "hip", "lower_back"], { alternativeIds: ["leg_press", "glute_bridge"] }),
  ex("rdl", ["hamstrings"], ["glutes", "lower_back"], ["barbell"], "barbell_total", ["hip", "lower_back"]),
  ex("lat_pulldown", ["lats"], ["biceps", "upper_back"], ["cable"], "cable", ["shoulder", "elbow"]),
  ex("ohp", ["front_delts"], ["triceps", "side_delts"], ["barbell"], "barbell_total", ["shoulder", "elbow", "lower_back"]),
  ex("bb_row", ["upper_back"], ["lats", "biceps", "lower_back"], ["barbell"], "barbell_total", ["lower_back", "elbow"]),
  ex("hip_thrust", ["glutes"], ["hamstrings"], ["barbell", "bench"], "barbell_total", ["hip"]),
  ex("db_bench", ["chest"], ["front_delts", "triceps"], ["dumbbell", "bench"], "dumbbell_each", ["shoulder", "elbow"], { places: ["gym", "home"] }),
  ex("leg_press", ["quads"], ["glutes"], ["machine"], "machine", ["knee", "hip"]),
  ex("seated_cable_row", ["upper_back"], ["lats", "biceps"], ["cable"], "cable", ["elbow"]),
  ex("db_shoulder_press", ["front_delts"], ["triceps", "side_delts"], ["dumbbell"], "dumbbell_each", ["shoulder", "elbow"], { places: ["gym", "home"] }),
  ex("lateral_raise", ["side_delts"], [], ["dumbbell"], "dumbbell_each", ["shoulder"], { places: ["gym", "home"] }),
  ex("db_curl", ["biceps"], ["forearms"], ["dumbbell"], "dumbbell_each", ["elbow"], { places: ["gym", "home"] }),
  ex("triceps_pushdown", ["triceps"], [], ["cable"], "cable", ["elbow"]),
  ex("leg_curl", ["hamstrings"], [], ["machine"], "machine", ["knee"]),
  ex("leg_extension", ["quads"], [], ["machine"], "machine", ["knee"]),
  ex("calf_raise_machine", ["calves"], [], ["machine"], "machine", ["ankle"]),
  ex("plank", ["abs"], ["obliques"], ["bodyweight"], "time", [], { places: ALL }),
  ex("face_pull", ["rear_delts"], ["upper_back"], ["cable"], "cable", ["shoulder"]),
  ex("incline_db_press", ["chest"], ["front_delts", "triceps"], ["dumbbell", "bench"], "dumbbell_each", ["shoulder", "elbow"], { places: ["gym", "home"] }),
  ex("db_row", ["lats"], ["upper_back", "biceps"], ["dumbbell", "bench"], "dumbbell_each", ["elbow"], { places: ["gym", "home"] }),
  ex("pushup", ["chest"], ["triceps", "front_delts"], ["bodyweight"], "bodyweight", ["shoulder", "wrist", "elbow"], { places: ALL }),
  ex("bw_squat", ["quads"], ["glutes"], ["bodyweight"], "bodyweight", ["knee", "hip"], { places: ALL }),
  ex("glute_bridge", ["glutes"], ["hamstrings"], ["bodyweight"], "bodyweight", ["hip"], { places: ALL }),
  ex("lunge", ["glutes"], ["quads", "hamstrings"], ["bodyweight"], "bodyweight", ["knee", "hip"], { places: ALL }),
  ex("crunch", ["abs"], [], ["bodyweight"], "bodyweight", [], { places: ALL }),
  ex("cable_fly", ["chest"], [], ["cable"], "cable", ["shoulder"]),
  ex("pec_deck", ["chest"], [], ["machine"], "machine", ["shoulder"]),
  ex("machine_shoulder_press", ["front_delts"], ["triceps"], ["machine"], "machine", ["shoulder", "elbow"]),
  ex("cable_lateral", ["side_delts"], [], ["cable"], "cable", ["shoulder"]),
  ex("reverse_fly", ["rear_delts"], [], ["dumbbell"], "dumbbell_each", ["shoulder"], { places: ["gym", "home"] }),
  ex("pullup", ["lats"], ["biceps", "upper_back"], ["pullup_bar"], "bodyweight_plus", ["shoulder", "elbow"], { level: "intermediate", places: ALL }),
  ex("assisted_pullup", ["lats"], ["biceps"], ["machine"], "assisted", ["shoulder", "elbow"]),
  ex("chest_supported_row", ["upper_back"], ["lats", "biceps", "rear_delts"], ["machine"], "machine", ["elbow"]),
  ex("bb_curl", ["biceps"], ["forearms"], ["barbell"], "barbell_total", ["elbow", "wrist"]),
  ex("cable_curl", ["biceps"], [], ["cable"], "cable", ["elbow"]),
  ex("overhead_triceps", ["triceps"], [], ["dumbbell"], "dumbbell_each", ["elbow", "shoulder"], { places: ["gym", "home"] }),
  ex("dips", ["triceps"], ["chest", "front_delts"], ["dip_bars"], "bodyweight_plus", ["shoulder", "elbow"], { level: "intermediate" }),
  ex("goblet_squat", ["quads"], ["glutes"], ["dumbbell"], "dumbbell_each", ["knee", "hip"], { places: ["gym", "home"] }),
  ex("db_rdl", ["hamstrings"], ["glutes", "lower_back"], ["dumbbell"], "dumbbell_each", ["hip", "lower_back"], { places: ["gym", "home"] }),
  ex("cable_kickback", ["glutes"], [], ["cable"], "cable", ["hip"]),
  ex("hip_abduction", ["abductors"], ["glutes"], ["machine"], "machine", ["hip"]),
  ex("hip_adduction", ["adductors"], [], ["machine"], "machine", ["hip"]),
  ex("standing_calf_raise", ["calves"], [], ["bodyweight"], "bodyweight", ["ankle"], { places: ALL }),
  ex("cable_crunch", ["abs"], [], ["cable"], "cable", []),
  ex("hanging_leg_raise", ["abs"], ["hip_flexors"], ["pullup_bar"], "bodyweight", ["shoulder"], { level: "intermediate", places: ALL }),
  ex("superman", ["lower_back"], ["glutes"], ["bodyweight"], "bodyweight", ["lower_back"], { places: ALL }),
  ex("side_plank", ["obliques"], ["abs"], ["bodyweight"], "time", ["shoulder"], { places: ALL }),
  ex("rower_intervals", ["upper_back"], ["quads"], ["rower"], "time", ["lower_back"], { category: "conditioning" }),
  ex("bike_intervals", ["quads"], [], ["bike"], "time", ["knee"], { category: "conditioning" }),
  ex("burpees", ["quads"], ["chest"], ["bodyweight"], "bodyweight", ["wrist", "knee"], { category: "conditioning", places: ALL }),
  ex("cat_camel", ["lower_back"], [], ["bodyweight"], "time", [], { category: "mobility", places: ALL }),
  ex("hip_opener", ["hip_flexors"], [], ["bodyweight"], "time", [], { category: "mobility", places: ALL }),
  ex("hamstring_stretch", ["hamstrings"], [], ["bodyweight"], "time", [], { category: "stretch", places: ALL }),
];

export const LIBRARY: ExerciseInfo[] = RAW.map((e, i) => ({ ...e, popularity: i + 1 }));
export const byId = (id: string): ExerciseInfo => {
  const found = LIBRARY.find((e) => e.id === id);
  if (!found) throw new Error(`unknown fixture exercise ${id}`);
  return found;
};

let counter = 0;

/** مجموعة عمل بقيم افتراضية معقولة؛ الوقت يتقدم دقيقة مع كل مجموعة ما لم يُحدَّد. */
export function mkSet(o: Partial<SetLog> = {}): SetLog {
  counter++;
  const minute = String(counter % 60).padStart(2, "0");
  const hour = String(Math.floor(counter / 60) % 24).padStart(2, "0");
  return {
    id: `set-${counter}`,
    userId: "u1",
    createdAt: "2026-01-03T10:00:00.000Z",
    updatedAt: "2026-01-03T10:00:00.000Z",
    deviceId: "dev1",
    rev: 1,
    baseServerRev: null,
    deletedAt: null,
    sync: "local",
    sessionId: "s1",
    exerciseId: "bb_bench",
    itemId: null,
    blockId: null,
    setIndex: 0,
    kind: "work",
    loadType: "barbell_total",
    weightG: 60_000,
    enteredValue: 60,
    enteredUnit: "kg",
    reps: 10,
    rir: 2,
    durationSec: null,
    distanceM: null,
    machineLabel: null,
    gymId: null,
    performedAt: `2026-01-03T${hour}:${minute}:00.000Z`,
    ...o,
  };
}

/** عدة مجموعات بنفس الوزن: reps مصفوفة، و rir رقم واحد أو مصفوفة. */
export function sets(weightG: number | null, reps: number[], rir: number | null | (number | null)[] = 2, o: Partial<SetLog> = {}): SetLog[] {
  return reps.map((r, i) => mkSet({ weightG, reps: r, rir: Array.isArray(rir) ? rir[i] : rir, setIndex: i, ...o }));
}
