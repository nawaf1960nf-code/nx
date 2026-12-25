/**
 * مصدر الحقيقة للأنواع المشتركة. أي تغيير هنا يلزمه ترحيل للقاعدة المحلية والسيرفر.
 * الأوزان تُخزَّن بالجرام كعدد صحيح (weightG) لتفادي أخطاء الكسور.
 */

export type Sex = "male" | "female";
export type Locale = "ar" | "en";
export type Unit = "kg" | "lb";
export type ISODateTime = string; // 2026-01-31T18:20:00.000Z
export type ISODate = string; // 2026-01-31 (بتوقيت المستخدم المحلي)
export type UUID = string;

/** المجموعات العضلية: نفس المعرفات في المجسم والمكتبة والبرامج. */
export const MUSCLES = [
  "chest",
  "front_delts",
  "side_delts",
  "rear_delts",
  "biceps",
  "triceps",
  "forearms",
  "lats",
  "upper_back", // المعينية ووسط الظهر
  "traps",
  "lower_back",
  "abs",
  "obliques",
  "glutes",
  "quads",
  "hamstrings",
  "adductors",
  "abductors",
  "calves",
  "hip_flexors",
  "neck",
] as const;
export type MuscleId = (typeof MUSCLES)[number];

export const EQUIPMENT = [
  "barbell",
  "dumbbell",
  "machine",
  "cable",
  "smith",
  "bodyweight",
  "band",
  "kettlebell",
  "ez_bar",
  "plate",
  "medicine_ball",
  "pullup_bar",
  "dip_bars",
  "bench",
  "rower",
  "treadmill",
  "bike",
  "sled",
  "rope",
  "trx",
  "foam_roller",
  "other",
] as const;
export type EquipmentId = (typeof EQUIPMENT)[number];

export type ExerciseCategory = "strength" | "conditioning" | "stretch" | "mobility" | "plyometric";
export type Level = "beginner" | "intermediate" | "advanced";
export type Place = "gym" | "home" | "outdoor";
export type Joint = "shoulder" | "elbow" | "wrist" | "neck" | "upper_back" | "lower_back" | "hip" | "knee" | "ankle";

/**
 * كيف يُسجَّل الحمل، ويُكتب صريحًا للمستخدم بجانب خانة الوزن.
 * barbell_total: الوزن الكلي شامل البار. dumbbell_each: وزن اليد الواحدة.
 * assisted: كل ما زاد الرقم صار أسهل. bodyweight_plus: وزن الجسم + وزن إضافي.
 */
export type LoadType =
  | "barbell_total"
  | "dumbbell_each"
  | "machine"
  | "cable"
  | "bodyweight"
  | "bodyweight_plus"
  | "assisted"
  | "band"
  | "time"
  | "distance";

export interface Localized {
  ar: string;
  en: string;
}

export interface ExerciseMedia {
  /** مسارات داخل public أو فارغة. */
  images: string[];
  imageSource?: string;
  imageLicense?: string;
  /** معرف مقطع يوتيوب تم التحقق منه فقط؛ غير ذلك undefined ويُخفى مكان الفيديو. */
  youtubeId?: string;
  youtubeChannel?: string;
}

export interface Exercise {
  id: string; // slug ثابت
  name: Localized;
  aliases?: string[]; // للبحث
  category: ExerciseCategory;
  primary: MuscleId[];
  secondary: MuscleId[];
  equipment: EquipmentId[];
  loadType: LoadType;
  level: Level;
  places: Place[];
  stressedJoints: Joint[];
  unilateral?: boolean;
  steps?: { ar: string[]; en: string[] };
  mistakes?: { ar: string[]; en: string[] };
  breathing?: Localized;
  easierId?: string;
  harderId?: string;
  alternativeIds?: string[];
  media: ExerciseMedia;
  /** مراجعتان منفصلتان؛ ما لم يُراجع لا يُعرض شرحه. */
  review: { muscles: boolean; text: boolean; image: boolean; video: boolean };
  /** ترتيب الشيوع للبحث والاقتراح، الأصغر أشهر. */
  popularity?: number;
}

/* ---------- البرامج ---------- */

export type Target =
  | { kind: "reps"; min: number; max: number }
  | { kind: "time"; seconds: number }
  | { kind: "distance"; meters: number }
  | { kind: "amrap" };

export interface ProgramItem {
  id: string;
  exerciseId: string;
  sets: number;
  target: Target;
  restSec: number;
  /** التكرارات المتبقية المستهدفة (RIR). */
  rir?: number;
  alternativeIds: string[];
  note?: Localized;
  tempo?: string;
}

export type BlockType = "straight" | "superset" | "circuit" | "interval";

export interface ProgramBlock {
  id: string;
  type: BlockType;
  title?: Localized;
  /** للدوائر والفترات. */
  rounds?: number;
  workSec?: number;
  restSec?: number;
  restBetweenRoundsSec?: number;
  items: ProgramItem[];
}

export interface ProgramDay {
  id: string;
  name: Localized;
  focus: MuscleId[];
  estMinutes: number;
  /** ثقيل على الأرجل/الظهر: يستخدمه المدرب للتحذير من يومين متتاليين. */
  heavy?: ("legs" | "back" | "push")[];
  blocks: ProgramBlock[];
}

export interface ProgramPhase {
  id: string;
  name: Localized;
  weekFrom: number; // 1-based
  weekTo: number;
  intent: Localized;
  /** معاملات تُطبَّق على أيام البرنامج في هذه المرحلة. */
  setsDelta?: number;
  repsShift?: number;
  rirTarget?: number;
  deload?: boolean;
  note?: Localized;
}

export interface Program {
  id: string;
  version: number;
  title: Localized;
  summary: Localized;
  audience: Sex | "any";
  goal: Goal;
  level: Level;
  place: Place;
  weeks: number;
  daysPerWeek: number;
  phases: ProgramPhase[];
  days: ProgramDay[];
  /** ترتيب الأسبوع الافتراضي: معرف يوم أو null للراحة، من السبت. */
  defaultWeek: (string | null)[];
  source: "owner" | "builtin" | "coach" | "user";
}

export type Goal = "lean" | "muscle" | "strength" | "fat_loss" | "fitness" | "glutes" | "mobility" | "general";

/* ---------- السجلات (قابلة للمزامنة) ---------- */

export type SyncState = "local" | "synced" | "conflict" | "error";

/** حقول مشتركة لكل سجل قابل للمزامنة. */
export interface SyncMeta {
  id: UUID; // يتولد على الجهاز
  userId: string; // "guest" قبل التسجيل
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  /** الجهاز الذي كتب آخر نسخة. */
  deviceId: string;
  /** رقم نسخة يزيد مع كل تعديل محلي. */
  rev: number;
  /** نسخة السيرفر التي بُني عليها هذا التعديل (للكشف عن التعارض). */
  baseServerRev: number | null;
  deletedAt: ISODateTime | null;
  sync: SyncState;
}

export interface WorkoutSession extends SyncMeta {
  programId: string | null;
  dayId: string | null;
  weekIndex: number | null;
  title: string;
  startedAt: ISODateTime;
  endedAt: ISODateTime | null;
  status: "active" | "done" | "abandoned";
  gymId: UUID | null;
  readiness: Readiness | null;
  note?: string;
}

export interface Readiness {
  sleep: 1 | 2 | 3; // 1 سيئ .. 3 جيد
  fatigue: 1 | 2 | 3; // 1 مرهق .. 3 نشيط
  soreness: 1 | 2 | 3; // 1 ألم شديد .. 3 لا ألم
}

export interface SetLog extends SyncMeta {
  sessionId: UUID;
  exerciseId: string;
  /** مرجع بند البرنامج إن وُجد. */
  itemId: string | null;
  blockId: string | null;
  setIndex: number; // 0-based داخل التمرين في الجلسة
  kind: "warmup" | "work";
  loadType: LoadType;
  /** الوزن بالجرام حسب loadType (كلي للبار، يد واحدة للدمبل، مساعدة للأجهزة المساعدة). */
  weightG: number | null;
  enteredValue: number | null;
  enteredUnit: Unit | null;
  reps: number | null;
  rir: number | null;
  durationSec: number | null;
  distanceM: number | null;
  /** اسم الجهاز والنادي: أوزان الأجهزة لا تُقارن بين نوادٍ. */
  machineLabel: string | null;
  gymId: UUID | null;
  performedAt: ISODateTime;
  isPR?: boolean;
}

/** سجل تعديل: يُكتب عند تغيير مجموعة قديمة. لا يُعدَّل ولا يُحذف. */
export interface SetRevision {
  id: UUID;
  setId: UUID;
  userId: string;
  at: ISODateTime;
  deviceId: string;
  before: Partial<SetLog>;
  after: Partial<SetLog>;
}
