/**
 * وضع الإصابة: نستبعد التمارين التي تحمّل المفاصل المتأثرة ونقترح بدائل.
 * المحرك لا يشخّص أبدًا؛ فقط يبعد الحمل عن المفصل وينصح بمراجعة مختص إذا استمر الألم.
 */
import type { EquipmentId, Joint, Place, ProgramDay } from "@/lib/domain/types";
import type { ExerciseInfo, Reason } from "./types";

/** ألم مستمر هذه المدة (أيام) أو أكثر → نصيحة صريحة بمراجعة مختص. */
export const INJURY_PERSIST_DAYS = 7;
/** شدة ألم (من 10) عندها ننصح بالمختص فورًا. */
export const INJURY_SEVERE_PAIN = 7;

export function stressesJoints(ex: Pick<ExerciseInfo, "stressedJoints">, joints: readonly Joint[]): boolean {
  return ex.stressedJoints.some((j) => joints.includes(j));
}

export function filterForInjury<T extends Pick<ExerciseInfo, "stressedJoints">>(
  exercises: readonly T[],
  joints: readonly Joint[],
): { allowed: T[]; excluded: T[] } {
  const allowed: T[] = [];
  const excluded: T[] = [];
  for (const ex of exercises) (stressesJoints(ex, joints) ? excluded : allowed).push(ex);
  return { allowed, excluded };
}

export interface AlternativeFilter {
  joints: readonly Joint[];
  /** إن حُددت: البديل لازم تكون كل معداته متاحة (وزن الجسم متاح دائمًا). */
  equipment?: readonly EquipmentId[];
  place?: Place;
  excludeIds?: readonly string[];
}

function usable(ex: ExerciseInfo, f: AlternativeFilter): boolean {
  if (stressesJoints(ex, f.joints)) return false;
  if (f.excludeIds?.includes(ex.id)) return false;
  if (f.place && !ex.places.includes(f.place)) return false;
  if (f.equipment && !ex.equipment.every((e) => e === "bodyweight" || f.equipment?.includes(e))) return false;
  return true;
}

/**
 * بديل آمن لتمرين: أولًا البدائل المكتوبة للبند ثم بدائل التمرين نفسه،
 * ثم أي تمرين من نفس الفئة يشتغل على نفس العضلة الأساسية (الأشهر أولًا).
 */
export function findSafeAlternative(
  exerciseId: string,
  exercises: readonly ExerciseInfo[],
  filter: AlternativeFilter,
  preferredIds: readonly string[] = [],
): ExerciseInfo | null {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const original = byId.get(exerciseId);
  const listed = [...preferredIds, ...(original?.alternativeIds ?? []), ...(original?.easierId ? [original.easierId] : [])];
  for (const id of listed) {
    const ex = byId.get(id);
    if (ex && ex.id !== exerciseId && usable(ex, filter)) return ex;
  }
  if (!original) return null;
  const main = original.primary[0];
  const pool = exercises
    .filter((e) => e.id !== exerciseId && e.category === original.category && e.primary.includes(main) && usable(e, filter))
    .sort((a, b) => (a.popularity ?? 9999) - (b.popularity ?? 9999) || a.id.localeCompare(b.id));
  return pool[0] ?? null;
}

export interface InjurySwap {
  itemId: string;
  exerciseId: string;
  /** null = لا يوجد بديل آمن؛ يُحذف البند من اليوم. */
  alternativeId: string | null;
  reason: Reason;
}

export interface InjuryPlan {
  swaps: InjurySwap[];
  /** اليوم بعد التبديل/الحذف. */
  day: ProgramDay;
  /** دائمًا true: نص «هذا ليس تشخيصًا» يظهر مع وضع الإصابة. */
  notDiagnosis: true;
  /** انصح بمراجعة مختص الآن (الألم مستمر أو شديد). */
  seeSpecialist: boolean;
  advice: Reason;
}

export function planForInjury(input: {
  day: ProgramDay;
  exercises: readonly ExerciseInfo[];
  joints: readonly Joint[];
  equipment?: readonly EquipmentId[];
  place?: Place;
  /** منذ كم يوم والألم موجود. */
  painDays?: number;
  /** شدة الألم 0–10 كما يصفها المستخدم. */
  painLevel?: number;
}): InjuryPlan {
  const { day, exercises, joints } = input;
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const inDay = day.blocks.flatMap((b) => b.items.map((it) => it.exerciseId));
  const used = new Set(inDay);
  const swaps: InjurySwap[] = [];

  const blocks = day.blocks
    .map((b) => ({
      ...b,
      items: b.items.flatMap((it) => {
        const ex = byId.get(it.exerciseId);
        if (!ex || !stressesJoints(ex, joints)) return [it];
        const alt = findSafeAlternative(
          it.exerciseId,
          exercises,
          { joints, equipment: input.equipment, place: input.place, excludeIds: [...used] },
          it.alternativeIds,
        );
        if (!alt) {
          swaps.push({ itemId: it.id, exerciseId: it.exerciseId, alternativeId: null, reason: { key: "injury.removed", vars: { exerciseId: it.exerciseId } } });
          return [];
        }
        used.add(alt.id);
        swaps.push({ itemId: it.id, exerciseId: it.exerciseId, alternativeId: alt.id, reason: { key: "injury.swapped", vars: { exerciseId: it.exerciseId, alternativeId: alt.id } } });
        return [{ ...it, exerciseId: alt.id, alternativeIds: it.alternativeIds.filter((id) => id !== alt.id) }];
      }),
    }))
    .filter((b) => b.items.length > 0);

  const seeSpecialist =
    (input.painDays ?? 0) >= INJURY_PERSIST_DAYS || (input.painLevel ?? 0) >= INJURY_SEVERE_PAIN;
  return {
    swaps,
    day: { ...day, blocks },
    notDiagnosis: true,
    seeSpecialist,
    advice: seeSpecialist
      ? { key: "injury.see_specialist_now", vars: { days: input.painDays ?? 0 } }
      : { key: "injury.see_specialist_if_persists", vars: { days: INJURY_PERSIST_DAYS } },
  };
}
