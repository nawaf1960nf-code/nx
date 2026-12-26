/**
 * ترشيح البرامج من إجابات البداية. نقاط بسيطة ومعلنة، ولكل برنامج أسباب تُعرض للمستخدم.
 * القواعد الصلبة: المعدات والمكان، ولا برنامج فوق مستوى المستخدم.
 */
import type { Goal, Level, Program } from "@/lib/domain/types";
import { builtinMeta, FACT_LIST } from "@/lib/programs/builtin";
import { adaptProgram, contextOf, type AdaptContext } from "./adapt";
import { effectiveLevel } from "./safety";
import { LEVELS_ORDER, type OnboardingGoal, type OnboardingProfile } from "./types";

/** أهداف البرامج التي تخدم هدف المستخدم: الأول مطابق تمامًا، والباقي قريب. */
export const GOAL_MATCH: Record<OnboardingGoal, { exact: readonly Goal[]; related: readonly Goal[] }> = {
  fat_loss: { exact: ["fat_loss"], related: ["general", "lean", "fitness"] },
  muscle: { exact: ["muscle"], related: ["glutes", "lean", "strength"] },
  lean: { exact: ["lean"], related: ["muscle", "general", "glutes", "fat_loss"] },
  general: { exact: ["general", "fitness"], related: ["lean", "fat_loss"] },
  strength: { exact: ["strength"], related: ["muscle", "lean"] },
};

/** هدف المحرك المقابل لهدف المستخدم (لبناء برنامج). */
export const ENGINE_GOAL: Record<OnboardingGoal, Goal> = {
  fat_loss: "fat_loss",
  muscle: "muscle",
  lean: "lean",
  general: "general",
  strength: "strength",
};

export type FitReason = "goal" | "goal_related" | "level" | "days" | "minutes" | "place" | "audience";
export type MisfitReason = "equipment" | "place" | "level" | "audience";

export interface ProgramFit {
  program: Program;
  /** يصلح لمعدات المستخدم ومكانه ومستواه وموجّه له. */
  fits: boolean;
  score: number;
  reasons: FitReason[];
  misfits: MisfitReason[];
  /** أيام التمرين التي سينفذها فعلًا (بعد حذف الاختياري إن لزم). */
  days: number;
}

function daysRange(program: Program): { min: number; max: number } {
  return builtinMeta(program.id)?.days ?? { min: program.daysPerWeek, max: program.daysPerWeek };
}

/** هل معدات المستخدم تكفي؟ برنامج المالك وكل برنامج نادٍ يحتاج ناديًا؛ الجاهز يُفحص بندًا بندًا. */
function equipmentFits(program: Program, ctx: AdaptContext): boolean {
  if (ctx.place === "gym") return true;
  if (program.place !== "home") return false;
  if (!builtinMeta(program.id)) return false;
  const adapted = adaptProgram(program, { ...ctx, injuries: [] }, FACT_LIST);
  return adapted.emptyDayIds.length === 0 && adapted.swaps.every((s) => s.to !== null);
}

export function fitOf(program: Program, profile: OnboardingProfile, nowYear: number): ProgramFit {
  const ctx = contextOf(profile);
  const level = effectiveLevel(profile, nowYear);
  const reasons: FitReason[] = [];
  const misfits: MisfitReason[] = [];
  let score = 0;

  const equipOk = equipmentFits(program, ctx);
  if (!equipOk) misfits.push("equipment");
  const placeOk = program.place === ctx.place;
  if (placeOk) {
    score += 3;
    reasons.push("place");
  } else if (equipOk) {
    misfits.push("place");
  }

  const audienceOk = program.audience === "any" || profile.sex === null || program.audience === profile.sex;
  if (!audienceOk) misfits.push("audience");
  else if (program.audience !== "any" && profile.sex !== null) {
    score += 1;
    reasons.push("audience");
  }

  const gap = LEVELS_ORDER.indexOf(program.level) - LEVELS_ORDER.indexOf(level);
  if (gap > 0) misfits.push("level");
  else if (gap === 0) {
    score += 2;
    reasons.push("level");
  } else score += 0.5;

  if (profile.goal) {
    const match = GOAL_MATCH[profile.goal];
    if (match.exact.includes(program.goal)) {
      score += 3;
      reasons.unshift("goal");
    } else if (match.related.includes(program.goal)) {
      score += 1.5;
      reasons.unshift("goal_related");
    }
  }

  const range = daysRange(program);
  let days = range.max;
  if (profile.daysPerWeek !== null) {
    const want = profile.daysPerWeek;
    days = Math.min(range.max, Math.max(range.min, want));
    const diff = Math.abs(days - want);
    if (diff === 0) {
      score += 2.5;
      reasons.push("days");
    } else if (diff === 1) score += 1;
    else score -= diff - 1;
  }

  if (profile.sessionMinutes !== null) {
    const longest = Math.max(...program.days.map((d) => d.estMinutes));
    if (longest <= profile.sessionMinutes + 5) {
      score += 1;
      reasons.push("minutes");
    } else if (longest > profile.sessionMinutes + 20) score -= 1;
  }

  return { program, fits: equipOk && placeOk && audienceOk && gap <= 0, score, reasons, misfits, days };
}

/** كل البرامج مرتبة: المناسبة أولًا بالأعلى نقاطًا، وعند التعادل يبقى ترتيب القائمة الأصلي. */
export function rankPrograms(programs: readonly Program[], profile: OnboardingProfile, nowYear: number): ProgramFit[] {
  return programs
    .map((p, i) => ({ fit: fitOf(p, profile, nowYear), i }))
    .sort((a, b) => Number(b.fit.fits) - Number(a.fit.fits) || b.fit.score - a.fit.score || a.i - b.i)
    .map((x) => x.fit);
}

export const MAX_RECOMMENDATIONS = 2;

/** أفضل برنامجين مناسبين. قائمة فارغة إذا لا شيء يناسب (يُعرض «ابنِ لي برنامج» وكل البرامج). */
export function recommendPrograms(programs: readonly Program[], profile: OnboardingProfile, nowYear: number): ProgramFit[] {
  return rankPrograms(programs, profile, nowYear)
    .filter((f) => f.fits)
    .slice(0, MAX_RECOMMENDATIONS);
}

export function levelOfProfile(profile: OnboardingProfile, nowYear: number): Level {
  return effectiveLevel(profile, nowYear);
}
