/**
 * التقرير الأسبوعي لأي أسبوع: الحضور، حجم العضلات، الأرقام القياسية، متوسط الجاهزية،
 * تغير الوزن، وملخص المحرك (وش تحسّن/ثبت/نزل + أهم شي واحد للأسبوع الجاي مع سببه).
 */
import type { BodyMetric, ISODate, Level, ReadinessLog, SetLog, WorkoutSession } from "@/lib/domain/types";
import { compareWeeks, isPlateau, readinessScore, weeklyExerciseIndices, weeklyReport, type WeeklyReport } from "@/lib/engine";
import { averageAt, bodyTrend } from "./body";
import { collectPRs, countInWeek, doneSessions, plannedFor, setsInRange, trainedDates, trainingSets, weekEndOf, weekIndexOf, weekStartOf, type PRItem, type ToLocalDate, type WeekFrame } from "./common";
import { buildExerciseProgress, listExerciseContexts } from "./exercise";
import { buildVolume, type MuscleSource, type VolumeView } from "./overview";

export interface ReportInput {
  today: ISODate;
  frame: WeekFrame;
  sessions: readonly WorkoutSession[];
  sets: readonly SetLog[];
  exercises: readonly MuscleSource[];
  level: Level;
  readinessLogs: readonly ReadinessLog[];
  bodyMetrics: readonly BodyMetric[];
  toLocalDate: ToLocalDate;
  bodyWeightG?: number | null;
}

export interface ReadinessAverage {
  /** عدد الأيام التي سُجّلت فيها الجاهزية. */
  days: number;
  /** متوسط المجموع (3–9). */
  score: number;
  sleep: number;
  fatigue: number;
  soreness: number;
}

export interface WeeklyReportView {
  index: number;
  start: ISODate;
  end: ISODate;
  isCurrent: boolean;
  planned: number;
  done: number;
  /** الأيام المخططة التي لم تُنفَّذ (للأسبوع الجاري: الباقي). */
  missed: number;
  sessions: { id: string; title: string; date: ISODate }[];
  /** فيه أي شي مسجل هذا الأسبوع (جلسة أو مجموعة). */
  hasData: boolean;
  volume: VolumeView;
  prs: PRItem[];
  readiness: ReadinessAverage | null;
  bodyWeight: { startG: number; endG: number; changeG: number } | null;
  /** تمارين ثابتة 3 أسابيع حتى نهاية هذا الأسبوع. */
  plateauExerciseIds: string[];
  engine: WeeklyReport;
}

/** أول وآخر أسبوع يمكن عرضه: من أقدم جلسة/مجموعة إلى الأسبوع الجاري. */
export function reportRange(input: Pick<ReportInput, "today" | "frame" | "sessions" | "sets" | "toLocalDate">): { min: number; max: number } {
  const max = weekIndexOf(input.frame, input.today);
  const dates = [...doneSessions(input.sessions).map((s) => input.toLocalDate(s.startedAt)), ...trainingSets(input.sets).map((s) => input.toLocalDate(s.performedAt))];
  if (dates.length === 0) return { min: max, max };
  const first = dates.reduce((a, b) => (a < b ? a : b));
  return { min: Math.min(max, weekIndexOf(input.frame, first)), max };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round1 = (x: number) => Math.round(x * 10) / 10;

/** متوسط الجاهزية بين تاريخين. أكثر من سجل في اليوم: يُعتمد آخر تعديل. */
export function readinessAverage(logs: readonly ReadinessLog[], from: ISODate, to: ISODate): ReadinessAverage | null {
  const perDay = new Map<ISODate, ReadinessLog>();
  for (const l of logs) {
    if (l.deletedAt !== null || l.date < from || l.date > to) continue;
    const cur = perDay.get(l.date);
    if (!cur || l.updatedAt > cur.updatedAt) perDay.set(l.date, l);
  }
  const rows = [...perDay.values()].map((l) => l.readiness);
  if (rows.length === 0) return null;
  return {
    days: rows.length,
    score: round1(mean(rows.map(readinessScore))),
    sleep: round1(mean(rows.map((r) => r.sleep))),
    fatigue: round1(mean(rows.map((r) => r.fatigue))),
    soreness: round1(mean(rows.map((r) => r.soreness))),
  };
}

export function buildWeeklyReport(input: ReportInput, index: number): WeeklyReportView {
  const { frame, toLocalDate } = input;
  const start = weekStartOf(frame, index);
  const end = weekEndOf(frame, index);
  const prevStart = weekStartOf(frame, index - 1);
  const prevEnd = weekEndOf(frame, index - 1);
  const current = weekIndexOf(frame, input.today);
  const live = trainingSets(input.sets);
  const weekSets = setsInRange(live, start, end, toLocalDate);
  const prevSets = setsInRange(live, prevStart, prevEnd, toLocalDate);

  const planned = plannedFor(frame, index);
  const dates = trainedDates(input.sessions, toLocalDate);
  const done = countInWeek(dates, frame, index);
  const sessions = doneSessions(input.sessions)
    .map((s) => ({ id: s.id, title: s.title, date: toLocalDate(s.startedAt), at: s.startedAt }))
    .filter((s) => s.date >= start && s.date <= end)
    .sort((a, b) => a.at.localeCompare(b.at))
    .map(({ id, title, date }) => ({ id, title, date }));

  const volume = buildVolume(weekSets, input.exercises, input.level);
  const prs = collectPRs(live, toLocalDate, { bodyWeightG: input.bodyWeightG }).filter((p) => p.date >= start && p.date <= end);
  const readiness = readinessAverage(input.readinessLogs, start, end);

  const averages = bodyTrend(input.bodyMetrics).averages;
  const endAvg = averageAt(averages, end, start);
  const startAvg = averageAt(averages, prevEnd);
  const bodyWeight = endAvg && startAvg ? { startG: startAvg.avgG, endG: endAvg.avgG, changeG: endAvg.avgG - startAvg.avgG } : null;

  const upto = live.filter((s) => toLocalDate(s.performedAt) <= end);
  const trainedKeys = new Set(listExerciseContexts(weekSets).map((c) => c.key));
  const plateauExerciseIds = [
    ...new Set(
      listExerciseContexts(upto)
        .filter((c) => trainedKeys.has(c.key))
        .filter((c) => isPlateau(buildExerciseProgress(upto, c, toLocalDate, { bodyWeightG: input.bodyWeightG }).weeklyBest.map((w) => w.index)))
        .map((c) => c.exerciseId),
    ),
  ];

  const changes = compareWeeks(weeklyExerciseIndices(weekSets, input.bodyWeightG), weeklyExerciseIndices(prevSets, input.bodyWeightG));
  const engine = weeklyReport({
    planned,
    done,
    changes,
    // الحجم المعروض للعضلات التي تمرّنت فقط، فتنبيه «قليل» لا يخرج لعضلة خارج الأسبوع أصلًا.
    volume: volume.rows,
    prCount: prs.length,
    plateauExerciseIds,
    avgReadiness: readiness?.score ?? null,
  });

  return {
    index,
    start,
    end,
    isCurrent: index === current,
    planned,
    done,
    missed: Math.max(0, planned - done),
    sessions,
    hasData: sessions.length > 0 || weekSets.length > 0,
    volume,
    prs,
    readiness,
    bodyWeight,
    plateauExerciseIds,
    engine,
  };
}
