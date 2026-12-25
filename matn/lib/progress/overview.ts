/** نظرة عامة: هذا الأسبوع مقابل الخطة، السلسلة والالتزام، حجم العضلات، وآخر الأرقام القياسية. */
import type { ISODate, Level, MuscleId, SetLog, WorkoutSession } from "@/lib/domain/types";
import { adherence, volumeFlags, weeklyStreak, weeklyVolume, type ExerciseInfo, type MuscleVolume, type Reason, type StreakResult, type WeekSummary } from "@/lib/engine";
import { collectPRs, countInWeek, plannedFor, setsInRange, trainedDates, trainingSets, weekEndOf, weekIndexOf, weekStartOf, type PRItem, type ToLocalDate, type WeekFrame } from "./common";

export type MuscleSource = Pick<ExerciseInfo, "id" | "primary" | "secondary">;

export interface OverviewInput {
  today: ISODate;
  frame: WeekFrame;
  sessions: readonly WorkoutSession[];
  sets: readonly SetLog[];
  exercises: readonly MuscleSource[];
  level: Level;
  toLocalDate: ToLocalDate;
  bodyWeightG?: number | null;
  /** عدد الأرقام القياسية المعروضة (الأحدث أولًا). */
  prLimit?: number;
}

export interface WeekProgress {
  index: number;
  start: ISODate;
  end: ISODate;
  /** 0 = لا خطة. */
  planned: number;
  done: number;
  /** ما بقي من الخطة هذا الأسبوع (لا ينزل عن 0). */
  remaining: number;
}

export interface VolumeView {
  /** العضلات التي لها مجموعات فقط، الأكثر أولًا. */
  rows: MuscleVolume[];
  flags: { muscle: MuscleId; status: "low" | "high"; reason: Reason }[];
  totalSets: number;
  range: { min: number; max: number };
}

export interface Overview {
  /** فيه جلسة منتهية واحدة على الأقل. */
  hasData: boolean;
  totalSessions: number;
  week: WeekProgress;
  /** null بلا خطة. */
  streak: StreakResult | null;
  /** الالتزام على الأسابيع المكتملة فقط؛ null قبل أول أسبوع مكتمل أو بلا خطة. */
  adherence: number | null;
  completedWeeks: number;
  volume: VolumeView;
  prs: PRItem[];
  prTotal: number;
}

export function buildVolume(weekSets: readonly SetLog[], exercises: readonly MuscleSource[], level: Level): VolumeView {
  const all = weeklyVolume(weekSets, exercises, level);
  const rows = all.filter((v) => v.sets > 0).sort((a, b) => b.sets - a.sets);
  const known = new Set(exercises.map((e) => e.id));
  return {
    rows,
    // «قليل» لعضلة ما تمرّنت أصلًا ضجيج؛ ننبّه على ما تمرّن وبقي تحت الحد، وعلى الزائد.
    flags: volumeFlags(rows),
    totalSets: weekSets.filter((s) => known.has(s.exerciseId) && ((s.reps ?? 0) > 0 || (s.durationSec ?? 0) > 0 || (s.distanceM ?? 0) > 0)).length,
    range: all[0].range,
  };
}

export function weekSummaries(frame: WeekFrame, dates: readonly ISODate[], uptoIndex: number): WeekSummary[] {
  const out: WeekSummary[] = [];
  for (let i = 0; i <= uptoIndex; i++) out.push({ weekStart: weekStartOf(frame, i), planned: plannedFor(frame, i), done: countInWeek(dates, frame, i) });
  return out;
}

export function buildOverview(input: OverviewInput): Overview {
  const { today, frame, toLocalDate } = input;
  const dates = trainedDates(input.sessions, toLocalDate);
  const index = weekIndexOf(frame, today);
  const start = weekStartOf(frame, index);
  const end = weekEndOf(frame, index);
  const planned = plannedFor(frame, index);
  const done = countInWeek(dates, frame, index);

  let streak: StreakResult | null = null;
  let adh: number | null = null;
  let completedWeeks = 0;
  if (frame.plannedPerWeek > 0 && index >= 0) {
    const weeks = weekSummaries(frame, dates, index);
    streak = weeklyStreak(weeks, start);
    completedWeeks = index;
    adh = adherence(weeks.slice(0, index));
  }

  const live = trainingSets(input.sets);
  const prs = collectPRs(live, toLocalDate, { bodyWeightG: input.bodyWeightG });
  return {
    hasData: dates.length > 0,
    totalSessions: dates.length,
    week: { index, start, end, planned, done, remaining: Math.max(0, planned - done) },
    streak,
    adherence: adh,
    completedWeeks,
    volume: buildVolume(setsInRange(live, start, end, toLocalDate), input.exercises, input.level),
    prs: prs.slice(-(input.prLimit ?? 5)).reverse(),
    prTotal: prs.length,
  };
}
