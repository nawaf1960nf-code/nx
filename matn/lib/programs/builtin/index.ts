/**
 * البرامج الجاهزة (رجال ونساء). التوثيق والمصادر في docs/builtin-programs.md.
 * لم يراجعها مدرب بشري؛ النص يقول ذلك صراحة داخل كل برنامج.
 */
import type { EquipmentId, Localized, MuscleId, Program, Sex } from "@/lib/domain/types";
import { MEN_PROGRAMS } from "./men";
import { materialize, type ProgramSpec } from "./spec";
import { localize } from "./text";
import { WOMEN_PROGRAMS } from "./women";

export { EXERCISE_FACTS, FACT_LIST, type ExerciseFact } from "./facts";
export { MAJOR_MUSCLES, MIN_EFFECTIVE_SETS, plannedWeeklySets, volumeReport, type VolumeReport } from "./volume";
export type { ProgramSpec } from "./spec";

export const BUILTIN_SPECS: readonly ProgramSpec[] = [...MEN_PROGRAMS, ...WOMEN_PROGRAMS];

export interface BuiltinMeta {
  id: string;
  audience: Sex;
  /** المعدات المطلوبة (فارغة = نادٍ كامل أو وزن الجسم فقط حسب المكان). */
  equipment: readonly EquipmentId[];
  /** أيام يمكن حذفها لمن عنده أيام أقل. */
  optionalDayIds: readonly string[];
  /** عدد أيام التمرين بدون الأيام الاختيارية ومعها. */
  days: { min: number; max: number };
  /** عضلات لا تتمرّن بمعدات هذا البرنامج. */
  untrainedMuscles: readonly MuscleId[];
}

function metaOf(spec: ProgramSpec): BuiltinMeta {
  const optionalDayIds = spec.days.filter((d) => d.optional).map((d) => d.key);
  const max = spec.week.filter((d) => d !== null).length;
  return {
    id: spec.id,
    audience: spec.audience,
    equipment: spec.equipment,
    optionalDayIds,
    days: { min: max - optionalDayIds.length, max },
    untrainedMuscles: spec.untrained?.muscles ?? [],
  };
}

const META = new Map(BUILTIN_SPECS.map((s) => [s.id, metaOf(s)]));
const SPEC = new Map(BUILTIN_SPECS.map((s) => [s.id, s]));

export function builtinMeta(id: string): BuiltinMeta | undefined {
  return META.get(id);
}

export function isBuiltinProgramId(id: string): boolean {
  return SPEC.has(id);
}

/** كل البرامج الجاهزة، كل برنامج بصيغة خطاب جمهوره (الرجال مذكر، النساء مؤنث). */
export function builtinPrograms(): Program[] {
  return BUILTIN_SPECS.map((s) => withStartWeek(materialize(s)));
}

/** نفس البرنامج بصيغة خطاب أخرى (امرأة اختارت برنامجًا من قائمة الرجال أو العكس). */
export function builtinProgramInVoice(id: string, voice: Sex): Program | undefined {
  const spec = SPEC.get(id);
  return spec ? withStartWeek(materialize(spec, voice)) : undefined;
}

/** سبب غياب عضلات عن البرنامج (برامج وزن الجسم)، بصيغة الخطاب المطلوبة. */
export function untrainedNote(id: string, voice: Sex): Localized | undefined {
  const spec = SPEC.get(id);
  return spec?.untrained ? localize(spec.untrained.reason, voice) : undefined;
}

/** اليوم الأول في الأسبوع هو يوم بداية المستخدم، لا يوم ثابت. */
function withStartWeek(program: Program): Program {
  return { ...program, defaultWeekBase: "start" };
}
