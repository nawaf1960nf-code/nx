/**
 * البرنامج كما سيُحفظ عند المستخدم: بصيغة خطابه، مكيَّفًا لإصاباته ومعداته، وبأيامه.
 * برنامج المالك لا يُلمس أبدًا (يبقى كما كتبه صاحبه).
 */
import type { Program, Sex } from "@/lib/domain/types";
import { builtinMeta, builtinProgramInVoice, FACT_LIST } from "@/lib/programs/builtin";
import { adaptProgram, contextOf, customId, dropDays, type AdaptSwap } from "./adapt";
import type { OnboardingProfile } from "./types";

export interface Personalized {
  program: Program;
  swaps: AdaptSwap[];
  /** أيام اختيارية حُذفت. */
  droppedDayIds: string[];
}

export function personalizeProgram(
  base: Program,
  profile: OnboardingProfile | null,
  opts: { voice?: Sex | null; includeOptional?: boolean } = {},
): Personalized {
  const meta = builtinMeta(base.id);
  if (!meta) return { program: base, swaps: [], droppedDayIds: [] };

  let program = base;
  const voice = opts.voice ?? profile?.sex ?? null;
  if (voice && voice !== meta.audience) {
    const voiced = builtinProgramInVoice(base.id, voice);
    if (voiced) program = { ...voiced, id: customId(base.id) };
  }

  const wantOptional = opts.includeOptional ?? (profile?.daysPerWeek == null || profile.daysPerWeek >= meta.days.max);
  const droppedDayIds = wantOptional ? [] : [...meta.optionalDayIds];
  program = dropDays(program, droppedDayIds);

  if (!profile) return { program, swaps: [], droppedDayIds };
  const adapted = adaptProgram(program, contextOf(profile), FACT_LIST);
  return { program: adapted.program, swaps: adapted.swaps, droppedDayIds };
}
