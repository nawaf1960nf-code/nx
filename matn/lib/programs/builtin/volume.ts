/**
 * الحجم الأسبوعي المخطط لبرنامج: مجموعات كل عضلة بنفس عدّ المحرك (أساسي 1، ثانوي 0.5).
 * تُعدّ تمارين القوة فقط؛ بنود اللياقة (مشي، دراجة، دوائر النبض) لا تُحسب حجمًا للعضلة.
 */
import { MUSCLES, type Level, type MuscleId, type Program } from "@/lib/domain/types";
import { MINOR_MUSCLES, PRIMARY_SET_CREDIT, SECONDARY_SET_CREDIT, VOLUME_RANGE } from "@/lib/engine/volume";
import { EXERCISE_FACTS } from "./facts";

/**
 * أقل حجم نقبله لعضلة رئيسية في برنامج جاهز حتى لو كان تحت مدى المحرك:
 * 4 مجموعات أسبوعيًا (أقل من 5 مجموعات ما زال يبني عند المبتدئ حسب Schoenfeld وآخرين 2017، لكن أقل من الأمثل).
 */
export const MIN_EFFECTIVE_SETS = 4;

export const MAJOR_MUSCLES: readonly MuscleId[] = MUSCLES.filter((m) => !MINOR_MUSCLES.includes(m));

export function plannedWeeklySets(program: Pick<Program, "days">, opts: { excludeDayIds?: readonly string[] } = {}): Record<MuscleId, number> {
  const out = {} as Record<MuscleId, number>;
  for (const m of MUSCLES) out[m] = 0;
  for (const day of program.days) {
    if (opts.excludeDayIds?.includes(day.id)) continue;
    for (const block of day.blocks) {
      for (const item of block.items) {
        const facts = EXERCISE_FACTS[item.exerciseId];
        if (!facts || facts.category !== "strength") continue;
        const sets = block.type === "circuit" || block.type === "interval" ? (block.rounds ?? item.sets) : item.sets;
        for (const m of facts.primary) out[m] += sets * PRIMARY_SET_CREDIT;
        for (const m of facts.secondary) if (!facts.primary.includes(m)) out[m] += sets * SECONDARY_SET_CREDIT;
      }
    }
  }
  return out;
}

export interface VolumeReport {
  sets: Record<MuscleId, number>;
  range: { min: number; max: number };
  /** عضلات فوق الحد الأعلى (يجب أن تكون فارغة). */
  over: MuscleId[];
  /** عضلات رئيسية تحت مدى المحرك لكنها عند الحد الأدنى الفعّال أو فوقه. */
  belowRange: MuscleId[];
  /** عضلات رئيسية تحت الحد الأدنى الفعّال. */
  belowEffective: MuscleId[];
}

export function volumeReport(program: Pick<Program, "days">, level: Level, opts: { excludeDayIds?: readonly string[] } = {}): VolumeReport {
  const sets = plannedWeeklySets(program, opts);
  const range = VOLUME_RANGE[level];
  return {
    sets,
    range,
    over: MUSCLES.filter((m) => sets[m] > range.max),
    belowRange: MAJOR_MUSCLES.filter((m) => sets[m] < range.min && sets[m] >= MIN_EFFECTIVE_SETS),
    belowEffective: MAJOR_MUSCLES.filter((m) => sets[m] < MIN_EFFECTIVE_SETS),
  };
}
