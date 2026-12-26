/**
 * البرامج الجاهزة وواجهة الوصول لها. التوثيق في docs/programs.md.
 * شاشة التمرين تستخدم: getProgram ← currentWeek ← weekPlan / resolveDay.
 */
import type { Program, ProgramInterpretation } from "@/lib/domain/types";
import ownerLinksJson from "@/data/exercises/owner-program-map.json";
import ownerRawJson from "@/data/programs/program.json";
import { builtinPrograms } from "./builtin";
import { ownerProgram, type OwnerExerciseLinks } from "./owner-program";
import { OWNER_INTERPRETATIONS } from "./owner-rules";

export { ownerProgram, OWNER_PROGRAM_ID, type OwnerExerciseLink, type OwnerExerciseLinks } from "./owner-program";
export { parseRawProgram, ProgramFileError, rawProgramSchema, type RawProgram, type RawDay, type RawGroup, type RawExercise } from "./schema";
export {
  mapMuscleId,
  OWNER_MUSCLE_ID_MAP,
  parseDurationMinutes,
  parseKind,
  parseRest,
  parseSetUnit,
  parseTarget,
  parseWeeks,
  type ParsedRest,
} from "./parse";
export { OWNER_AEROBIC_ITEM_ID, OWNER_BLOCKS, OWNER_INTERPRETATIONS, OWNER_PHASE_SPECS, OWNER_RIR_KINDS } from "./owner-rules";
export { OWNER_LABELS_EN } from "./labels";
export {
  aerobicTarget,
  clampWeek,
  currentWeek,
  defaultOrder,
  halfUp,
  phaseForWeek,
  resolveDay,
  saturdayOrderToStart,
  weekdayOf,
  weekPlan,
  type CurrentWeek,
  type ResolvedBlock,
  type ResolvedDay,
  type ResolvedItem,
  type WeekPlan,
  type WeekPlanDay,
} from "./resolve";
export { intentionallyUnmapped, mappedRawPaths } from "./coverage";

/** «كيف فسّرنا برنامجك»: قائمة التفسيرات لبرنامج المالك. */
export const interpretations: readonly ProgramInterpretation[] = OWNER_INTERPRETATIONS;

/** النسخة المخزّنة مشتركة بين كل الشاشات، فتُجمَّد حتى لا يعدّلها أحد بالخطأ. */
function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

let builtin: readonly Program[] | undefined;

/**
 * البرامج المضمّنة في التطبيق: برنامج المالك أولًا ثم البرامج الجاهزة (lib/programs/builtin).
 * تُبنى مرة واحدة ثم تُعاد من الذاكرة.
 * ترمي ProgramFileError إذا كان ملف البرنامج غير صالح.
 */
export function getBuiltinPrograms(): readonly Program[] {
  builtin ??= deepFreeze([ownerProgram(ownerRawJson, ownerLinksJson as OwnerExerciseLinks), ...builtinPrograms()]);
  return builtin;
}

export function getProgram(id: string): Program | undefined {
  return getBuiltinPrograms().find((p) => p.id === id);
}

/** تفسيرات برنامج معيّن (فارغة إذا لم يكن له تفسيرات). */
export function interpretationsFor(programId: string): readonly ProgramInterpretation[] {
  return getProgram(programId)?.interpretations ?? [];
}
