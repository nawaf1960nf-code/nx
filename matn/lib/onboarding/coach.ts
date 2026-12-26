/**
 * «ابنِ لي برنامج»: يمرّر إجابات البداية إلى builder المحرك كما هي، ثم يكمل ما تحتاجه الواجهة
 * (اسم كل تمرين وعضلاته، لأن شاشة اليوم ترسم الخطة قبل تحميل المكتبة). الأرقام كلها من المحرك.
 */
import type { Localized, MuscleId, Program } from "@/lib/domain/types";
import { buildProgram, type BuilderProfile, type ExerciseInfo, type Reason } from "@/lib/engine";
import { contextOf } from "./adapt";
import { ENGINE_GOAL } from "./recommend";
import { clearanceOf, effectiveLevel } from "./safety";
import type { OnboardingProfile } from "./types";

export const COACH_PROGRAM_ID = "coach-onboarding";

export const DEFAULT_DAYS = 3;
export const DEFAULT_MINUTES = 60;

export type CoachExercise = ExerciseInfo & { name: Localized; primary: MuscleId[]; secondary: MuscleId[] };

export function builderProfileOf(profile: OnboardingProfile, nowYear: number): BuilderProfile | null {
  if (!profile.sex) return null;
  const ctx = contextOf(profile);
  const clearance = clearanceOf(profile);
  return {
    sex: profile.sex,
    goal: ENGINE_GOAL[profile.goal ?? "general"],
    level: effectiveLevel(profile, nowYear),
    daysPerWeek: profile.daysPerWeek ?? DEFAULT_DAYS,
    sessionMinutes: profile.sessionMinutes ?? DEFAULT_MINUTES,
    place: ctx.place,
    equipment: ctx.equipment,
    injuries: ctx.injuries,
    dislikedExerciseIds: [],
    clearance: {
      pregnant: clearance.cause === "pregnancy",
      postpartumWeeks: clearance.cause === "postpartum" ? 0 : null,
      doctorCleared: profile.doctorCleared,
    },
  };
}

export type CoachBuild =
  | { ok: true; program: Program; warnings: Reason[]; volumeGaps: MuscleId[] }
  | { ok: false; reason: Reason | null };

export function buildCoachProgram(profile: OnboardingProfile, exercises: readonly CoachExercise[], nowYear: number): CoachBuild {
  const builderProfile = builderProfileOf(profile, nowYear);
  if (!builderProfile) return { ok: false, reason: null };
  const built = buildProgram(builderProfile, exercises, { id: COACH_PROGRAM_ID });
  if (!built.ok) return { ok: false, reason: built.reason };
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const days = built.program.days.map((day) => ({
    ...day,
    blocks: day.blocks.map((block) => ({
      ...block,
      items: block.items.map((item) => {
        const ex = byId.get(item.exerciseId);
        if (!ex) return item;
        const alts = item.alternativeIds.filter((id) => byId.has(id));
        return {
          ...item,
          name: item.name ?? ex.name,
          primaryMuscles: item.primaryMuscles ?? [...ex.primary],
          secondaryMuscles: item.secondaryMuscles ?? [...ex.secondary],
          alternatives: alts.map((id) => ({ exerciseId: id, name: byId.get(id)!.name })),
        };
      }),
    })),
  }));
  // اليوم الأول = يوم بداية المستخدم: نضغط الأسبوع ليبدأ بأول يوم تمرين.
  const first = built.program.defaultWeek.findIndex((d) => d !== null);
  const defaultWeek = first > 0 ? [...built.program.defaultWeek.slice(first), ...built.program.defaultWeek.slice(0, first)] : built.program.defaultWeek;
  return {
    ok: true,
    program: { ...built.program, days, defaultWeek, defaultWeekBase: "start" },
    // المحرك يبني بصمت بعد الموافقة؛ نذكّر أن البرنامج مبني عليها.
    warnings: builderProfile.clearance && clearanceOf(profile).requiresDoctorClearance ? [clearanceOf(profile).reason, ...built.warnings] : built.warnings,
    volumeGaps: built.volumeGaps,
  };
}
