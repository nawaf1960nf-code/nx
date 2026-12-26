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

/** «لكل جهة» / «لكل رجل» / «لكل يد»: الهدف يُنفَّذ مرة لكل طرف. */
export type TargetSide = "side" | "leg" | "hand";

/**
 * هدف المجموعة. المدى اختياري في الوقت والمسافة: seconds/meters هو الحد الأدنى،
 * و maxSeconds/maxMeters الحد الأعلى إن وُجد (مثل 30–45 ثانية أو 20–25 دقيقة).
 */
export type Target =
  | { kind: "reps"; min: number; max: number; perSide?: TargetSide }
  | { kind: "time"; seconds: number; maxSeconds?: number; perSide?: TargetSide; approx?: boolean }
  | { kind: "distance"; meters: number; maxMeters?: number; perSide?: TargetSide }
  | { kind: "amrap" };

/** بديل للتمرين مربوط بالمكتبة، مع التسمية كما كتبها صاحب البرنامج. */
export interface ProgramAlternative {
  exerciseId: string;
  name: Localized;
}

/**
 * نسخة اختيارية من التمرين تُفتح من أسبوع معيّن (مثل التحويل للبار من الأسبوع 5
 * إذا كان الأداء نظيفًا). لا تُطبَّق تلقائيًا؛ المستخدم يختار.
 */
export interface ProgramVariant {
  id: string;
  kind: "barbell";
  exerciseId: string;
  name: Localized;
  cue: Localized;
  fromWeek: number;
  condition: "clean_technique";
}

/** النصوص كما وردت في ملف البرنامج حرفيًا (للعرض والتحقق من التطابق). */
export interface ProgramItemSourceText {
  target: string;
  targetUnitAr: string;
  restAr: string | null;
  setLabelAr: string;
  typeAr: string;
}

export type ProgramItemKind =
  | "strength"
  | "hypertrophy"
  | "isolation"
  | "shoulder_health"
  | "conditioning"
  | "core"
  | "stability"
  | "warmup"
  | "cooldown"
  | "other";

/** كيف تُعدّ التكرارات: مجموعات، جولات، أو مرات. */
export type ProgramSetUnit = "sets" | "rounds" | "times";

export interface ProgramItem {
  id: string;
  exerciseId: string;
  sets: number;
  target: Target;
  /** الراحة بالثواني؛ عند وجود مدى فهي حده الأدنى، و0 إن لم تُذكر راحة. */
  restSec: number;
  /** التكرارات المتبقية المستهدفة (RIR). */
  rir?: number;
  alternativeIds: string[];
  note?: Localized;
  tempo?: string;

  /* حقول اختيارية تحملها البرامج المكتوبة يدويًا (برنامج المالك). */
  /** الاسم كما في البرنامج (قد يختلف عن اسم المكتبة). */
  name?: Localized;
  /** جملة التنفيذ حرفيًا. */
  cue?: Localized;
  kind?: ProgramItemKind;
  /** تسمية النوع كما كُتبت (قوة/تضخيم/عزل...). */
  kindLabel?: Localized;
  setUnit?: ProgramSetUnit;
  /** مدى الراحة إن كُتب مدى (2–3 د = 120–180). */
  restRangeSec?: { min: number; max: number };
  /** يحتاج مجموعات إحماء قبل مجموعات العمل. */
  warmupSets?: boolean;
  primaryMuscles?: MuscleId[];
  secondaryMuscles?: MuscleId[];
  alternatives?: ProgramAlternative[];
  variants?: ProgramVariant[];
  supersetNote?: Localized;
  /** البند لا يُنفَّذ قبل هذا الأسبوع (مثل الانطلاقات من الأسبوع 9). */
  fromWeek?: number;
  source?: ProgramItemSourceText;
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
  /** مدى الراحة بين الجولات إن كُتب مدى. */
  restBetweenRoundsRangeSec?: { min: number; max: number };
  /** يُسجَّل زمن البلوك كاملًا (زمن الدائرة). */
  recordTotalTime?: boolean;
  note?: Localized;
  items: ProgramItem[];
}

export interface ProgramMobilityItem {
  name: Localized;
  dose: Localized;
}

/** مجموعة عرض داخل اليوم (مثل «الصدر والظهر») تضم بلوكًا أو أكثر بالترتيب. */
export interface ProgramSection {
  id: string;
  name: Localized;
  note?: Localized;
  blockIds: string[];
}

export interface ProgramDay {
  id: string;
  name: Localized;
  focus: MuscleId[];
  estMinutes: number;
  /** ثقيل على الأرجل/الظهر: يستخدمه المدرب للتحذير من يومين متتاليين. */
  heavy?: ("legs" | "back" | "push")[];
  blocks: ProgramBlock[];

  /** ترتيب اليوم في البرنامج (1-based). */
  order?: number;
  shortName?: Localized;
  /** نص المدة كما كُتب، ومداه بالدقائق. */
  durationText?: Localized;
  estMinutesRange?: { min: number; max: number };
  intro?: Localized;
  coachNote?: Localized;
  mobility?: ProgramMobilityItem[];
  sections?: ProgramSection[];
}

/** مدى RIR لأسابيع محددة داخل المرحلة. */
export interface PhaseRirRule {
  weekFrom: number;
  weekTo: number;
  min: number;
  max: number;
}

/** وصفة اليوم الهوائي في أسابيع محددة. */
export type AerobicPrescription =
  | { mode: "incline_walk"; minutes: { min: number; max: number } }
  | { mode: "run_walk"; runSec: number; walkSec: number; repeats: { min: number; max: number } }
  | { mode: "continuous_run"; minutes: { min: number; max: number } };

export interface PhaseAerobicRule {
  weekFrom: number;
  weekTo: number;
  itemId: string;
  prescription: AerobicPrescription;
}

export interface PhaseTestRule {
  /** fitness = اختبار اللياقة، run_3k = جري 3 كم بالوقت. */
  test: "fitness" | "run_3k";
  week: number;
  when: "any" | "end_of_week";
}

/**
 * الأجزاء المقروءة آليًا من نص المرحلة. ما لم يذكره النص صراحة وأُخذ من المرحلة السابقة
 * يُسجَّل اسمه في inherited حتى تعرف الواجهة أنه تفسير لا نص.
 */
export interface PhaseRules {
  rir?: PhaseRirRule[];
  /** «بدون فشل». */
  noFailure?: boolean;
  /** «آخر مجموعة عزل قريبة من الفشل». */
  lastIsolationSetNearFailure?: boolean;
  /** «نص عدد المجموعات» (تقريب لأعلى، حد أدنى 1). */
  halveSets?: boolean;
  /** عدد الجولات لكل بلوك (المفتاح معرّف البلوك). */
  rounds?: Record<string, number>;
  /** عدد جولات بديل مسموح نصًا (مثل «5 جولات أو نفس العدد بوزن أثقل»). */
  roundsAlternative?: Record<string, number>;
  /** جهد البلوك: رقم من 10 أو «خفيف». */
  effort?: Record<string, { rpe?: number; light?: boolean }>;
  /** «حاول تنزّل وقت الدائرة، مو تزيد عدد الجولات». */
  focusTimeBlockIds?: string[];
  aerobic?: PhaseAerobicRule[];
  stepsPerDay?: { min: number; max: number };
  tests?: PhaseTestRule[];
  /** خيار البار متاح نصًا من هذه المرحلة. */
  barbellOptionAllowed?: boolean;
  /** مفاتيح أُخذت من المرحلة السابقة لأن النص سكت عنها. */
  inherited?: string[];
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

  /** نص الأسابيع كما كُتب («الأسابيع 1 إلى 4»). */
  weeksText?: Localized;
  /** بنود المرحلة حرفيًا؛ تبقى معروضة دائمًا. */
  itemsText?: Localized[];
  /** ملاحظات التغذية (نص فقط، بلا حساب). */
  nutritionNotes?: Localized[];
  rules?: PhaseRules;
}

export interface ProgramTip {
  title: Localized;
  body: Localized;
}

export interface ProgramMuscle {
  id: MuscleId;
  /** المعرّف كما في ملف البرنامج (fdelt، midback...). */
  sourceId: string;
  name: Localized;
}

/** تفسير طبّقناه حيث كان نص البرنامج غير صريح؛ يُعرض في «كيف فسّرنا برنامجك». */
export interface ProgramInterpretation {
  id: string;
  /** النص الأصلي الذي فُسِّر (حرفيًا) إن وُجد. */
  sourceAr: string | null;
  text: Localized;
  /** يحتاج تأكيد صاحب البرنامج. */
  needsConfirmation: boolean;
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

  /**
   * أساس defaultWeek: saturday (الافتراضي) = الخانة الأولى يوم السبت؛
   * start = الخانة الأولى هي يوم بداية المستخدم أيًّا كان (برنامج لا يحدد أيام الأسبوع).
   */
  defaultWeekBase?: "saturday" | "start";
  tips?: ProgramTip[];
  muscles?: ProgramMuscle[];
  interpretations?: ProgramInterpretation[];
  /** لغة ملف المصدر ورقم مخططه. */
  sourceLanguage?: Locale;
  sourceSchemaVersion?: number;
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

/* ---------- القاعدة المحلية والمزامنة (يضيفها وكيل البيانات فقط) ---------- */

/** أسماء الجداول المحلية القابلة للمزامنة. كل سجل فيها يحمل SyncMeta. */
export const SYNC_TABLES = [
  "sessions",
  "sets",
  "setRevisions",
  "bodyMetrics",
  "cycleLogs",
  "gyms",
  "userPrograms",
  "nutritionLogs",
  "readinessLogs",
  "fitnessTests",
  "settings",
] as const;
export type SyncTableName = (typeof SYNC_TABLES)[number];

/** سجل التعديل كما يُخزَّن ويُزامَن: نفس SetRevision + حقول المزامنة (createdAt = at، rev = 1 دائمًا). */
export type SetRevisionRow = SetRevision & SyncMeta;

/** مواضع القياس بالمليمتر. */
export type MeasurementSite = "chest" | "waist" | "hips" | "thigh" | "arm" | "calf" | "neck" | "shoulders";

export interface BodyMetric extends SyncMeta {
  date: ISODate;
  measuredAt: ISODateTime;
  /** وزن الجسم بالجرام. */
  weightG: number | null;
  /** القياسات بالمليمتر (الخصر في waist). */
  measurementsMm: Partial<Record<MeasurementSite, number>>;
  /** نسبة الدهون × 10 (182 = 18.2%). */
  bodyFatPermille: number | null;
  note?: string;
}

/** تتبع الدورة: خاص تمامًا، لا يراه المالك ولا المدرب. */
export interface CycleLog extends SyncMeta {
  date: ISODate;
  kind: "period_start" | "period_end" | "symptom" | "note";
  flow?: 1 | 2 | 3;
  note?: string;
}

export interface Gym extends SyncMeta {
  name: string;
  unit: Unit | null;
  barWeightsG: number[];
  platesG: number[];
  note?: string;
}

/** برنامج المستخدم (مخصص أو نسخة معدلة من جاهز) وترتيب أيامه. */
export interface UserProgram extends SyncMeta {
  program: Program;
  active: boolean;
  startedOn: ISODate | null;
  weekOrder: (string | null)[] | null;
}

export interface NutritionLog extends SyncMeta {
  date: ISODate;
  loggedAt: ISODateTime;
  kind: "protein" | "water" | "calories" | "meal";
  amount: number;
  unit: "g" | "ml" | "kcal" | "count";
  note?: string;
}

export interface ReadinessLog extends SyncMeta {
  date: ISODate;
  readiness: Readiness;
  sessionId: UUID | null;
}

export interface FitnessTest extends SyncMeta {
  testId: string;
  performedAt: ISODateTime;
  value: number;
  unit: string;
  details?: Record<string, number | string>;
}

/** إعدادات المستخدم. سجل واحد لكل مستخدم ومعرّفه = userId حتى لا يتكرر بين جهازين. */
export interface UserSettings extends SyncMeta {
  unit: Unit;
  locale: Locale;
  sex: Sex | null;
  digits: "latin" | "arab";
  kgDisplayStep: 0.25 | 0.5;
  barWeightG: number;
  platesG: number[];
  defaultGymId: UUID | null;
  /** إعدادات مزايا أخرى (كل وكيل يكتب تحت مفتاحه). */
  extra: Record<string, unknown>;
}

export interface SyncRecordMap {
  sessions: WorkoutSession;
  sets: SetLog;
  setRevisions: SetRevisionRow;
  bodyMetrics: BodyMetric;
  cycleLogs: CycleLog;
  gyms: Gym;
  userPrograms: UserProgram;
  nutritionLogs: NutritionLog;
  readinessLogs: ReadinessLog;
  fitnessTests: FitnessTest;
  settings: UserSettings;
}

/** بند في الصندوق الصادر: «هذا السجل لم يؤكد السيرفر استلامه بعد». لا يُحذف إلا بتأكيد. */
export interface OutboxEntry {
  /** `${table}:${recordId}` — بند واحد لكل سجل مهما تعدّل. */
  key: string;
  table: SyncTableName;
  recordId: UUID;
  userId: string;
  enqueuedAt: ISODateTime;
  attempts: number;
  /** وقت أقرب محاولة قادمة (ms منذ 1970). */
  nextAttemptAt: number;
  lastError: string | null;
}

/** تعارض بين جهازين: النسختان محفوظتان كما هما إلى أن يختار المستخدم. */
export interface ConflictRecord {
  id: UUID;
  table: SyncTableName;
  recordId: UUID;
  userId: string;
  detectedAt: ISODateTime;
  /** نسخة هذا الجهاز وقت اكتشاف التعارض (النسخة الحية تبقى في جدولها). */
  local: SyncMeta & Record<string, unknown>;
  /** نسخة الحساب (من الجهاز الآخر). */
  server: SyncMeta & Record<string, unknown>;
  serverRev: number;
  resolvedAt: ISODateTime | null;
  resolution: "local" | "server" | null;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

/** أين كان المستخدم وماذا كتب ولم يحفظ بعد؛ يُكتب مع كل ضغطة لاستعادة المكان بعد إغلاق مفاجئ. */
export interface SessionDraft {
  sessionId: UUID;
  exerciseId: string | null;
  itemId: string | null;
  setIndex: number | null;
  weightText: string;
  repsText: string;
  /** أي حالة واجهة إضافية (موضع التمرير، المؤقت...). */
  ui?: Record<string, unknown>;
  updatedAt: ISODateTime;
}

export interface ExportBundle {
  format: "matn-export";
  version: 1;
  schemaVersion: number;
  exportedAt: ISODateTime;
  userId: string;
  deviceId: string;
  tables: { [K in SyncTableName]: SyncRecordMap[K][] };
  /** تعارضات غير محلولة وقت التصدير (للمعلومية؛ الاستيراد لا يعيدها). */
  conflicts: ConflictRecord[];
}

export interface BackupSnapshot {
  id: UUID;
  userId: string;
  createdAt: ISODateTime;
  reason: "daily" | "manual" | "pre-restore" | "pre-migration";
  recordCount: number;
  bundle: ExportBundle;
}

/** ما يعرضه مؤشر الحفظ الصغير. */
export interface SyncStatus {
  /** device = محفوظ على الجوال فقط، account = محفوظ في حسابك، problem = مشكلة تحتاج تصرف. */
  level: "device" | "account" | "problem";
  problem: "conflict" | "rejected" | "auth" | null;
  isGuest: boolean;
  /** سجلات لم تُرفع بعد. */
  pending: number;
  conflicts: number;
  errors: number;
  /** أقدم سجل لم يُرفع (للتحذير من مسح سفاري لبيانات الموقع). */
  oldestPendingAt: ISODateTime | null;
  lastSyncedAt: ISODateTime | null;
  lastError: string | null;
}
