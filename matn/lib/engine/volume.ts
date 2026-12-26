/**
 * حجم التمرين الأسبوعي لكل عضلة + خريطة الأسبوع.
 * العدّ: مجموعة العمل = 1 للعضلة الأساسية و0.5 للثانوية.
 * المدى العام 10–20 مجموعة أسبوعيًا؛ المبتدئ يبدأ من الطرف الأدنى (10–14).
 */
import { MUSCLES, type ISODate, type Level, type MuscleId, type SetLog } from "@/lib/domain/types";
import { addDays, diffDays, localDateOf } from "./dates";
import { workSets } from "./history";
import type { ExerciseInfo, Reason } from "./types";

export const PRIMARY_SET_CREDIT = 1;
export const SECONDARY_SET_CREDIT = 0.5;

export const VOLUME_RANGE: Record<Level, { min: number; max: number }> = {
  beginner: { min: 10, max: 14 },
  intermediate: { min: 10, max: 20 },
  advanced: { min: 10, max: 20 },
};

/**
 * عضلات صغيرة تأخذ شغلها غالبًا بشكل غير مباشر: نعدّها ونعرضها،
 * لكن لا نرفع عليها تنبيه «قليل» (تنبيه «كثير» يبقى).
 */
export const MINOR_MUSCLES: readonly MuscleId[] = [
  "forearms",
  "traps",
  "lower_back",
  "obliques",
  "adductors",
  "abductors",
  "hip_flexors",
  "neck",
];

export type VolumeStatus = "low" | "ok" | "high" | "untracked";

export interface MuscleVolume {
  muscle: MuscleId;
  sets: number;
  status: VolumeStatus;
  range: { min: number; max: number };
}

type MuscleSource = Pick<ExerciseInfo, "id" | "primary" | "secondary">;
type VolumeSet = Pick<SetLog, "exerciseId" | "reps" | "durationSec" | "distanceM"> &
  Partial<Pick<SetLog, "kind" | "deletedAt" | "performedAt">>;

function emptyCounts(): Record<MuscleId, number> {
  const out = {} as Record<MuscleId, number>;
  for (const m of MUSCLES) out[m] = 0;
  return out;
}

function isPerformed(s: VolumeSet): boolean {
  return (s.reps ?? 0) > 0 || (s.durationSec ?? 0) > 0 || (s.distanceM ?? 0) > 0;
}

/** يعدّ المجموعات لكل عضلة من مجموعات منفّذة. التمارين غير المعروفة تُتجاهل. */
export function countSetsPerMuscle(sets: readonly VolumeSet[], exercises: readonly MuscleSource[]): Record<MuscleId, number> {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const out = emptyCounts();
  for (const s of workSets(sets)) {
    if (!isPerformed(s)) continue;
    const ex = byId.get(s.exerciseId);
    if (!ex) continue;
    for (const m of ex.primary) out[m] += PRIMARY_SET_CREDIT;
    for (const m of ex.secondary) if (!ex.primary.includes(m)) out[m] += SECONDARY_SET_CREDIT;
  }
  return out;
}

export function classifyVolume(muscle: MuscleId, sets: number, level: Level): VolumeStatus {
  const range = VOLUME_RANGE[level];
  if (sets > range.max) return "high";
  if (MINOR_MUSCLES.includes(muscle)) return "untracked";
  if (sets < range.min) return "low";
  return "ok";
}

export function weeklyVolume(
  sets: readonly VolumeSet[],
  exercises: readonly MuscleSource[],
  level: Level,
): MuscleVolume[] {
  const counts = countSetsPerMuscle(sets, exercises);
  return MUSCLES.map((muscle) => ({
    muscle,
    sets: counts[muscle],
    status: classifyVolume(muscle, counts[muscle], level),
    range: VOLUME_RANGE[level],
  }));
}

export function volumeFlags(volume: readonly MuscleVolume[]): { muscle: MuscleId; status: "low" | "high"; reason: Reason }[] {
  const out: { muscle: MuscleId; status: "low" | "high"; reason: Reason }[] = [];
  for (const v of volume) {
    if (v.status === "low") {
      out.push({ muscle: v.muscle, status: "low", reason: { key: "volume.low", vars: { muscle: v.muscle, sets: v.sets, min: v.range.min } } });
    } else if (v.status === "high") {
      out.push({ muscle: v.muscle, status: "high", reason: { key: "volume.high", vars: { muscle: v.muscle, sets: v.sets, max: v.range.max } } });
    }
  }
  return out;
}

export interface WeekMapDay {
  date: ISODate;
  /** مجموعات كل عضلة في هذا اليوم (العضلات التي لها رقم فقط). */
  muscles: Partial<Record<MuscleId, number>>;
  totalSets: number;
}

export interface WeekMap {
  weekStart: ISODate;
  days: WeekMapDay[];
  totals: MuscleVolume[];
}

/** خريطة الأسبوع: 7 أيام تبدأ من weekStart (سبت)، ومجموع كل عضلة مع حالته. */
export function buildWeekMap(input: {
  sets: readonly (VolumeSet & { performedAt: string })[];
  exercises: readonly MuscleSource[];
  weekStart: ISODate;
  level: Level;
  tzOffsetMin?: number;
}): WeekMap {
  const { weekStart, exercises, level } = input;
  const perDay: (VolumeSet & { performedAt: string })[][] = Array.from({ length: 7 }, () => []);
  const inWeek: VolumeSet[] = [];
  for (const s of input.sets) {
    const idx = diffDays(weekStart, localDateOf(s.performedAt, input.tzOffsetMin ?? 0));
    if (idx < 0 || idx > 6) continue;
    perDay[idx].push(s);
    inWeek.push(s);
  }
  const days = perDay.map((daySets, i) => {
    const counts = countSetsPerMuscle(daySets, exercises);
    const muscles: Partial<Record<MuscleId, number>> = {};
    for (const m of MUSCLES) if (counts[m] > 0) muscles[m] = counts[m];
    const total = workSets(daySets).filter(isPerformed).length;
    return { date: addDays(weekStart, i), muscles, totalSets: total };
  });
  return { weekStart, days, totals: weeklyVolume(inWeek, exercises, level) };
}
