/**
 * التحفيز من بيانات حقيقية فقط: تقدم الأسبوع، سلسلة الالتزام، والشارات.
 * الحساب كله من المحرك (weeklyStreak / evaluateAchievements) فوق سجلات المستخدم. لا أرقام اجتماعية ولا تقدير.
 */
import type { FitnessTest, ISODate, SetLog, WorkoutSession } from "@/lib/domain/types";
import { ACHIEVEMENTS, FITNESS_TESTS, evaluateAchievements, weeklyStreak, type FitnessTestKind, type StreakResult } from "@/lib/engine";
import { collectPRs, countInWeek, testHistory, trainedDates, weekIndexOf, weekStartOf, weekSummaries, type ToLocalDate, type WeekFrame } from "@/lib/progress";

export interface WeekNudge {
  /** أيام التمرين المنجزة هذا الأسبوع والمخططة. */
  done: number;
  planned: number;
  remaining: number;
  streak: StreakResult;
  /** السلسلة قائمة وتمرين اليوم لم يُنجز بعد وهذا الأسبوع لم يكتمل: تمرين اليوم يحافظ عليها. */
  keepStreakToday: boolean;
  /** عدد أيام التمرين المسجلة كلها. */
  totalDays: number;
}

/** null إذا البرنامج لم يبدأ بعد أو بلا أيام مخططة (لا شيء حقيقي نعرضه). */
export function weekNudge(input: { sessions: readonly WorkoutSession[]; startedOn: ISODate; plannedPerWeek: number; today: ISODate; toLocalDate: ToLocalDate; trainingToday: boolean; doneToday: boolean }): WeekNudge | null {
  if (input.plannedPerWeek <= 0 || input.today < input.startedOn) return null;
  const frame: WeekFrame = { anchor: input.startedOn, plannedPerWeek: input.plannedPerWeek };
  const dates = trainedDates(input.sessions, input.toLocalDate);
  const index = weekIndexOf(frame, input.today);
  const done = countInWeek(dates, frame, index);
  const streak = weeklyStreak(weekSummaries(frame, dates, index), weekStartOf(frame, index));
  const remaining = Math.max(0, input.plannedPerWeek - done);
  return {
    done,
    planned: input.plannedPerWeek,
    remaining,
    streak,
    keepStreakToday: streak.current > 0 && input.trainingToday && !input.doneToday && remaining > 0,
    totalDays: dates.length,
  };
}

export interface BadgeView {
  id: string;
  earned: boolean;
}

export interface Badges {
  list: BadgeView[];
  earned: number;
  total: number;
  prCount: number;
}

const TEST_KINDS = Object.keys(FITNESS_TESTS) as FitnessTestKind[];

/** الشارات من السجلات: جلسات منتهية، أرقام قياسية، سلسلة، واختبارات لياقة. */
export function buildBadges(input: { sessions: readonly WorkoutSession[]; sets: readonly SetLog[]; tests: readonly FitnessTest[]; streak: StreakResult | null; toLocalDate: ToLocalDate; bodyWeightG?: number | null }): Badges {
  const completedSessions = input.sessions.filter((s) => s.status === "done" && s.deletedAt === null).length;
  const prCount = collectPRs(input.sets, input.toLocalDate, { bodyWeightG: input.bodyWeightG }).length;
  let fitnessTestsDone = 0;
  let fitnessTestsImproved = 0;
  for (const kind of TEST_KINDS) {
    const history = testHistory(input.tests, kind, input.toLocalDate);
    fitnessTestsDone += history.length;
    fitnessTestsImproved += history.filter((h) => h.comparison.outcome === "improved").length;
  }
  const { earned } = evaluateAchievements({
    completedSessions,
    prCount,
    currentStreakWeeks: input.streak?.current ?? 0,
    bestStreakWeeks: input.streak?.best ?? 0,
    fitnessTestsDone,
    fitnessTestsImproved,
  });
  const list = ACHIEVEMENTS.map((a) => ({ id: a.id, earned: earned.includes(a.id) }));
  return { list, earned: list.filter((b) => b.earned).length, total: list.length, prCount };
}
