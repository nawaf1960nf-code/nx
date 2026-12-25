/**
 * مخطط ملف البرنامج الخام (data/programs/program.json) كما وصل من المالك.
 * المخطط صارم: أي مفتاح غير معروف خطأ، حتى لا يضيع حقل جديد بصمت.
 */
import { z } from "zod";

const text = z.string().min(1);

const rawNamed = z.strictObject({ nameAr: text, nameEn: text });

export const rawExerciseSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "معرّف التمرين يجب أن يكون slug بحروف صغيرة"),
  nameAr: text,
  nameEn: text,
  typeAr: text,
  sets: z.number().int().min(1),
  setLabelAr: text,
  target: z.string().regex(/^\d+(-\d+)?$/, "الهدف يجب أن يكون رقمًا أو مدى مثل 8-10"),
  targetUnitAr: text,
  restAr: text.nullable(),
  warmupSets: z.boolean(),
  primaryMuscles: z.array(text).min(1),
  secondaryMuscles: z.array(text),
  cueAr: text,
  supersetNoteAr: text.nullable(),
  alternative: rawNamed,
  barbellOptionFromWeek5: z.strictObject({ nameAr: text, nameEn: text, cueAr: text }).nullable(),
});

export const rawGroupSchema = z.strictObject({
  nameAr: text,
  noteAr: text.nullable(),
  exercises: z.array(rawExerciseSchema).min(1),
});

export const rawDaySchema = z.strictObject({
  order: z.number().int().min(1),
  key: z.string().regex(/^[a-z0-9]+$/, "مفتاح اليوم حروف صغيرة وأرقام فقط"),
  titleAr: text,
  shortAr: text,
  durationAr: text,
  introAr: text,
  coachNoteAr: text,
  mobility: z.array(z.strictObject({ nameAr: text, doseAr: text })),
  groups: z.array(rawGroupSchema).min(1),
});

export const rawProgramSchema = z.strictObject({
  schemaVersion: z.literal(1),
  language: z.literal("ar"),
  muscles: z.array(z.strictObject({ id: text, nameAr: text })).min(1),
  days: z.array(rawDaySchema).min(1),
  phases: z.array(z.strictObject({ weeksAr: text, nameAr: text, itemsAr: z.array(text).min(1) })).min(1),
  tips: z.array(z.strictObject({ titleAr: text, bodyAr: text })),
});

export type RawProgram = z.infer<typeof rawProgramSchema>;
export type RawDay = z.infer<typeof rawDaySchema>;
export type RawGroup = z.infer<typeof rawGroupSchema>;
export type RawExercise = z.infer<typeof rawExerciseSchema>;

/** خطأ في ملف البرنامج: كل سطر في issues يحمل مسار الحقل وسببه. */
export class ProgramFileError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(`ملف البرنامج غير صالح (${issues.length}):\n${issues.map((i) => `- ${i}`).join("\n")}`);
    this.name = "ProgramFileError";
    this.issues = issues;
  }
}

function pathText(path: readonly PropertyKey[]): string {
  let out = "";
  for (const p of path) out += typeof p === "number" ? `[${p}]` : out ? `.${String(p)}` : String(p);
  return out || "(الجذر)";
}

/** يتحقق من الملف الخام ويرجعه مطبوعًا، أو يرمي ProgramFileError بمسارات واضحة. */
export function parseRawProgram(raw: unknown): RawProgram {
  const res = rawProgramSchema.safeParse(raw);
  if (!res.success) {
    throw new ProgramFileError(res.error.issues.map((i) => `${pathText(i.path)}: ${i.message}`));
  }
  const data = res.data;
  const issues: string[] = [];
  const muscleIds = new Set(data.muscles.map((m) => m.id));
  const dayKeys = new Set<string>();
  data.days.forEach((day, di) => {
    if (dayKeys.has(day.key)) issues.push(`days[${di}].key: مفتاح اليوم مكرر (${day.key})`);
    dayKeys.add(day.key);
    const seen = new Set<string>();
    day.groups.forEach((g, gi) =>
      g.exercises.forEach((e, ei) => {
        const at = `days[${di}].groups[${gi}].exercises[${ei}]`;
        if (seen.has(e.id)) issues.push(`${at}.id: التمرين مكرر داخل نفس اليوم (${e.id})`);
        seen.add(e.id);
        for (const m of [...e.primaryMuscles, ...e.secondaryMuscles]) {
          if (!muscleIds.has(m)) issues.push(`${at}: عضلة غير معرّفة في قائمة muscles (${m})`);
        }
      }),
    );
  });
  if (issues.length > 0) throw new ProgramFileError(issues);
  return data;
}
