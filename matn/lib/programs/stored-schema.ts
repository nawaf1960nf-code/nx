/**
 * مخطط البرنامج كما يُخزَّن في سجل `userPrograms` (النوع `Program` في lib/domain/types.ts).
 *
 * لماذا: سجل البرنامج يصل من خارج الشاشات (ملف مستورد، مزامنة من جهاز آخر)، والشاشات تمشي على
 * days ← blocks ← items مباشرة. برنامج بشكل خاطئ كان يُسقط اليوم والبرنامج والتقدم والمدرب والتقويم (D-01).
 * - الاستيراد يستخدم النسخة الصارمة: أي مفتاح غير معروف أو قيمة خارج حدّها ترفض الملف.
 * - القراءة تستخدم النسخة المتسامحة مع المفاتيح الزائدة فقط (نسخة أحدث من التطبيق قد تضيف حقلًا)،
 *   والبرنامج غير الصالح يُتجاهل برسالة صريحة بدل أن ترمي الشاشة.
 */
import { z } from "zod";
import { MUSCLES, type Program } from "@/lib/domain/types";

type Shape = Record<string, z.ZodType>;

function build(strict: boolean) {
  const obj = <T extends Shape>(shape: T) => (strict ? z.strictObject(shape) : z.looseObject(shape));
  const id = z.string().min(1).max(120);
  const short = z.string().max(400);
  const long = z.string().max(4000);
  const loc = obj({ ar: long, en: long });
  const count = (max: number) => z.number().int().min(0).max(max);
  const sec = z.number().finite().min(0).max(86_400);
  const week = z.number().int().min(1).max(520);
  const range = (inner: z.ZodType) => obj({ min: inner, max: inner });
  const muscle = z.enum(MUSCLES);
  const side = z.enum(["side", "leg", "hand"]);

  const target = z.union([
    obj({ kind: z.literal("reps"), min: count(10_000), max: count(10_000), perSide: side.optional() }),
    obj({ kind: z.literal("time"), seconds: sec, maxSeconds: sec.optional(), perSide: side.optional(), approx: z.boolean().optional() }),
    obj({ kind: z.literal("distance"), meters: z.number().finite().min(0).max(1_000_000), maxMeters: z.number().finite().min(0).max(1_000_000).optional(), perSide: side.optional() }),
    obj({ kind: z.literal("amrap") }),
  ]);

  const item = obj({
    id,
    exerciseId: id,
    sets: count(100),
    target,
    restSec: sec,
    rir: z.number().finite().min(0).max(20).optional(),
    alternativeIds: z.array(id).max(40),
    note: loc.optional(),
    tempo: short.optional(),
    name: loc.optional(),
    cue: loc.optional(),
    kind: z.enum(["strength", "hypertrophy", "isolation", "shoulder_health", "conditioning", "core", "stability", "warmup", "cooldown", "other"]).optional(),
    kindLabel: loc.optional(),
    setUnit: z.enum(["sets", "rounds", "times"]).optional(),
    restRangeSec: range(sec).optional(),
    warmupSets: z.boolean().optional(),
    primaryMuscles: z.array(muscle).max(30).optional(),
    secondaryMuscles: z.array(muscle).max(30).optional(),
    alternatives: z.array(obj({ exerciseId: id, name: loc })).max(40).optional(),
    variants: z
      .array(obj({ id, kind: z.literal("barbell"), exerciseId: id, name: loc, cue: loc, fromWeek: week, condition: z.literal("clean_technique") }))
      .max(20)
      .optional(),
    supersetNote: loc.optional(),
    fromWeek: week.optional(),
    source: obj({ target: short, targetUnitAr: short, restAr: short.nullable(), setLabelAr: short, typeAr: short }).optional(),
  });

  const block = obj({
    id,
    type: z.enum(["straight", "superset", "circuit", "interval"]),
    title: loc.optional(),
    rounds: count(100).optional(),
    workSec: sec.optional(),
    restSec: sec.optional(),
    restBetweenRoundsSec: sec.optional(),
    restBetweenRoundsRangeSec: range(sec).optional(),
    recordTotalTime: z.boolean().optional(),
    note: loc.optional(),
    items: z.array(item).max(60),
  });

  const day = obj({
    id,
    name: loc,
    focus: z.array(muscle).max(30),
    estMinutes: z.number().finite().min(0).max(1440),
    heavy: z.array(z.enum(["legs", "back", "push"])).max(3).optional(),
    blocks: z.array(block).max(60),
    order: count(1000).optional(),
    shortName: loc.optional(),
    durationText: loc.optional(),
    estMinutesRange: range(z.number().finite().min(0).max(1440)).optional(),
    intro: loc.optional(),
    coachNote: loc.optional(),
    mobility: z.array(obj({ name: loc, dose: loc })).max(60).optional(),
    sections: z.array(obj({ id, name: loc, note: loc.optional(), blockIds: z.array(id).max(60) })).max(60).optional(),
  });

  const minutes = range(z.number().finite().min(0).max(1440));
  const repeats = range(count(1000));
  const prescription = z.union([
    obj({ mode: z.literal("incline_walk"), minutes }),
    obj({ mode: z.literal("run_walk"), runSec: sec, walkSec: sec, repeats }),
    obj({ mode: z.literal("continuous_run"), minutes }),
  ]);
  const byBlock = <T extends z.ZodType>(value: T) => z.record(id, value);
  const rules = obj({
    rir: z.array(obj({ weekFrom: week, weekTo: week, min: z.number().finite().min(0).max(20), max: z.number().finite().min(0).max(20) })).max(60).optional(),
    noFailure: z.boolean().optional(),
    lastIsolationSetNearFailure: z.boolean().optional(),
    halveSets: z.boolean().optional(),
    rounds: byBlock(count(100)).optional(),
    roundsAlternative: byBlock(count(100)).optional(),
    effort: byBlock(obj({ rpe: z.number().finite().min(0).max(10).optional(), light: z.boolean().optional() })).optional(),
    focusTimeBlockIds: z.array(id).max(60).optional(),
    aerobic: z.array(obj({ weekFrom: week, weekTo: week, itemId: id, prescription })).max(60).optional(),
    stepsPerDay: range(count(1_000_000)).optional(),
    tests: z.array(obj({ test: z.enum(["fitness", "run_3k"]), week, when: z.enum(["any", "end_of_week"]) })).max(60).optional(),
    barbellOptionAllowed: z.boolean().optional(),
    inherited: z.array(short).max(60).optional(),
  });

  const phase = obj({
    id,
    name: loc,
    weekFrom: week,
    weekTo: week,
    intent: loc,
    setsDelta: z.number().int().min(-100).max(100).optional(),
    repsShift: z.number().int().min(-1000).max(1000).optional(),
    rirTarget: z.number().finite().min(0).max(20).optional(),
    deload: z.boolean().optional(),
    note: loc.optional(),
    weeksText: loc.optional(),
    itemsText: z.array(loc).max(100).optional(),
    nutritionNotes: z.array(loc).max(100).optional(),
    rules: rules.optional(),
  });

  return obj({
    id,
    version: count(1_000_000),
    title: loc,
    summary: loc,
    audience: z.enum(["male", "female", "any"]),
    goal: z.enum(["lean", "muscle", "strength", "fat_loss", "fitness", "glutes", "mobility", "general"]),
    level: z.enum(["beginner", "intermediate", "advanced"]),
    place: z.enum(["gym", "home", "outdoor"]),
    weeks: week,
    daysPerWeek: z.number().int().min(1).max(7),
    phases: z.array(phase).max(60),
    days: z.array(day).min(1).max(60),
    defaultWeek: z.array(id.nullable()).max(14),
    source: z.enum(["owner", "builtin", "coach", "user"]),
    defaultWeekBase: z.enum(["saturday", "start"]).optional(),
    tips: z.array(obj({ title: loc, body: loc })).max(100).optional(),
    muscles: z.array(obj({ id: muscle, sourceId: short, name: loc })).max(100).optional(),
    interpretations: z.array(obj({ id, sourceAr: long.nullable(), text: loc, needsConfirmation: z.boolean() })).max(200).optional(),
    sourceLanguage: z.enum(["ar", "en"]).optional(),
    sourceSchemaVersion: count(1_000_000).optional(),
  }).superRefine((program, ctx) => {
    // الإشارات الداخلية: الشاشات تبحث عن اليوم بمعرّفه، ومعرّف مكرر يجعل النتيجة غير محددة.
    const p = program as unknown as Program;
    const dayIds = new Set<string>();
    p.days.forEach((d, i) => {
      if (dayIds.has(d.id)) ctx.addIssue({ code: "custom", message: "duplicate day id", path: ["days", i, "id"] });
      dayIds.add(d.id);
    });
    p.defaultWeek.forEach((d, i) => {
      if (d !== null && !dayIds.has(d)) ctx.addIssue({ code: "custom", message: "unknown day id", path: ["defaultWeek", i] });
    });
  });
}

/** للاستيراد: شكل كامل وبلا مفاتيح غير معروفة. */
export const storedProgramStrictSchema = build(true);
const storedProgramLooseSchema = build(false);

// سجل البرنامج لا يتغير في مكانه (كل تعديل ينتج كائنًا جديدًا من القاعدة)، فنتيجة الفحص تُحفظ لكل كائن.
const checked = new WeakMap<object, boolean>();

/** هل هذا الكائن برنامج تقدر الشاشات أن تمشي عليه بلا أن ترمي؟ لا يرمي أبدًا. */
export function isUsableProgram(value: unknown): value is Program {
  if (value === null || typeof value !== "object") return false;
  const known = checked.get(value);
  if (known !== undefined) return known;
  let ok = false;
  try {
    ok = storedProgramLooseSchema.safeParse(value).success;
  } catch {
    ok = false;
  }
  checked.set(value, ok);
  return ok;
}
