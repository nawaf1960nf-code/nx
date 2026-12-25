/**
 * أوضاع خاصة: رمضان والسفر.
 */
import type { Joint, Level, MuscleId, ProgramDay, ProgramItem } from "@/lib/domain/types";
import { stressesJoints } from "./injury";
import type { ExerciseInfo, Reason } from "./types";

/* ---------- رمضان ---------- */

export type RamadanTiming = "before_iftar" | "after_iftar" | "before_suhoor";

export interface RamadanAdjustment {
  timing: RamadanTiming;
  /** يُضرب في الوزن (≤ 1). */
  loadFactor: number;
  /** يُضاف لعدد المجموعات (≤ 0). */
  setsDelta: number;
  /** يُضاف لـ RIR (≥ 0). */
  rirDelta: number;
  /** أقصى مدة للجلسة بالدقائق. */
  maxMinutes: number;
  /** تمارين اللياقة العالية الشدة تُؤجَّل لما بعد الإفطار. */
  skipHighIntensityConditioning: boolean;
  /** وقت البداية المقترح بالدقائق من منتصف الليل، إن أُعطي وقت الإفطار/الفجر. */
  suggestedStartMin: number | null;
  reason: Reason;
}

export const RAMADAN = {
  /** قبل الإفطار: صائم وبدون ماء → أخف وأقصر، وتنتهي قريبًا من الإفطار. */
  before_iftar: { loadFactor: 0.9, setsDelta: -1, rirDelta: 1, maxMinutes: 45, startOffsetMin: -60 },
  /** بعد الإفطار بساعتين: تمرين عادي. */
  after_iftar: { loadFactor: 1, setsDelta: 0, rirDelta: 0, maxMinutes: 75, startOffsetMin: 120 },
  /** قبل السحور: تمرين عادي لكن أقصر حتى يبقى وقت للأكل والنوم. تبدأ قبل الفجر بساعتين ونصف. */
  before_suhoor: { loadFactor: 1, setsDelta: 0, rirDelta: 0, maxMinutes: 60, startOffsetMin: -150 },
} as const;

const mod1440 = (m: number) => ((m % 1440) + 1440) % 1440;

export function ramadanAdjustment(input: {
  timing: RamadanTiming;
  /** وقت الإفطار (المغرب) بالدقائق من منتصف الليل. */
  iftarMin?: number | null;
  /** وقت الفجر بالدقائق من منتصف الليل (لخيار قبل السحور). */
  fajrMin?: number | null;
}): RamadanAdjustment {
  const cfg = RAMADAN[input.timing];
  const anchor = input.timing === "before_suhoor" ? input.fajrMin : input.iftarMin;
  const suggestedStartMin = anchor === null || anchor === undefined ? null : mod1440(anchor + cfg.startOffsetMin);
  return {
    timing: input.timing,
    loadFactor: cfg.loadFactor,
    setsDelta: cfg.setsDelta,
    rirDelta: cfg.rirDelta,
    maxMinutes: cfg.maxMinutes,
    skipHighIntensityConditioning: input.timing === "before_iftar",
    suggestedStartMin,
    reason: { key: `ramadan.${input.timing}`, vars: { minutes: cfg.maxMinutes, pct: Math.round((1 - cfg.loadFactor) * 100) } },
  };
}

/* ---------- السفر ---------- */

const LEVEL_RANK: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };

/** خانات دائرة السفر بالترتيب، ولكل خانة عضلات مقبولة (الأولى مفضلة). */
export const TRAVEL_SLOTS: readonly { id: string; muscles: readonly MuscleId[] }[] = [
  { id: "legs", muscles: ["quads", "glutes"] },
  { id: "push", muscles: ["chest", "triceps", "front_delts"] },
  { id: "posterior", muscles: ["hamstrings", "glutes", "lower_back", "upper_back", "lats"] },
  { id: "core", muscles: ["abs", "obliques"] },
  { id: "second_legs", muscles: ["glutes", "quads", "calves"] },
];

export const TRAVEL_WARMUP_MIN = 5;
export const TRAVEL_WORK_SEC = 40;
export const TRAVEL_REST_SEC = 20;

export interface TravelSession {
  day: ProgramDay;
  rounds: number;
  reason: Reason;
}

function bodyweightOnly(ex: ExerciseInfo): boolean {
  return ex.equipment.every((e) => e === "bodyweight") && (ex.loadType === "bodyweight" || ex.loadType === "time");
}

/**
 * جلسة سفر 20 أو 30 دقيقة بوزن الجسم فقط: 5 دقائق إحماء ثم دائرة
 * (40 ث شغل / 20 ث راحة لكل تمرين). عدد الجولات = ⌊(الدقائق − 5) ÷ عدد التمارين⌋.
 * ترجع null إذا لم يوجد في القائمة تمرينان على الأقل بوزن الجسم.
 */
export function buildTravelSession(input: {
  minutes: 20 | 30;
  exercises: readonly ExerciseInfo[];
  level: Level;
  injuries?: readonly Joint[];
  dislikedExerciseIds?: readonly string[];
}): TravelSession | null {
  const pool = input.exercises
    .filter(
      (e) =>
        e.category === "strength" &&
        bodyweightOnly(e) &&
        LEVEL_RANK[e.level] <= LEVEL_RANK[input.level] &&
        !stressesJoints(e, input.injuries ?? []) &&
        !input.dislikedExerciseIds?.includes(e.id),
    )
    .sort((a, b) => (a.popularity ?? 9999) - (b.popularity ?? 9999) || a.id.localeCompare(b.id));

  const picked: ExerciseInfo[] = [];
  for (const slot of TRAVEL_SLOTS) {
    let choice: ExerciseInfo | undefined;
    for (const m of slot.muscles) {
      choice = pool.find((e) => e.primary.includes(m) && !picked.includes(e));
      if (choice) break;
    }
    if (choice) picked.push(choice);
  }
  if (picked.length < 2) return null;

  const perRoundMin = (picked.length * (TRAVEL_WORK_SEC + TRAVEL_REST_SEC)) / 60;
  const rounds = Math.max(1, Math.floor((input.minutes - TRAVEL_WARMUP_MIN) / perRoundMin));
  const items: ProgramItem[] = picked.map((ex, i) => ({
    id: `travel-i${i + 1}`,
    exerciseId: ex.id,
    sets: rounds,
    target: ex.loadType === "time" ? { kind: "time", seconds: TRAVEL_WORK_SEC } : { kind: "amrap" },
    restSec: TRAVEL_REST_SEC,
    alternativeIds: [],
  }));
  const focus: MuscleId[] = [];
  for (const ex of picked) if (!focus.includes(ex.primary[0])) focus.push(ex.primary[0]);
  const day: ProgramDay = {
    id: `travel-${input.minutes}`,
    name: { ar: `تمرين سفر ${input.minutes} دقيقة`, en: `${input.minutes}-minute travel workout` },
    focus,
    estMinutes: input.minutes,
    blocks: [
      {
        id: "travel-b1",
        type: "circuit",
        rounds,
        workSec: TRAVEL_WORK_SEC,
        restSec: TRAVEL_REST_SEC,
        restBetweenRoundsSec: 0,
        items,
      },
    ],
  };
  return { day, rounds, reason: { key: "travel.session", vars: { minutes: input.minutes, rounds, count: picked.length } } };
}
