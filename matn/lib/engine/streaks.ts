/**
 * الالتزام والسلسلة الأسبوعية والإنجازات.
 * السلسلة تُعدّ بالأسابيع لا بالأيام، فأيام الراحة لا تكسرها:
 * الأسبوع «محقق» إذا تمّ فيه ⌈80% من الأيام المخططة⌉ على الأقل.
 * الأسبوع المعذور (سفر/مرض/تخفيف بقرار المدرب) لا يكسر ولا يُعدّ.
 * الأسبوع الجاري لا يكسر السلسلة قبل أن ينتهي.
 */
import type { ISODate } from "@/lib/domain/types";
import { addDays, diffDays, weekStart } from "./dates";

export const WEEK_ACHIEVED_RATIO = 0.8;

export interface WeekSummary {
  weekStart: ISODate;
  planned: number;
  done: number;
  excused?: boolean;
}

export function requiredSessions(planned: number): number {
  return Math.ceil(planned * WEEK_ACHIEVED_RATIO - 1e-9);
}

export function weekAchieved(w: WeekSummary): boolean {
  return w.planned > 0 && w.done >= requiredSessions(w.planned);
}

/** يبني ملخص الأسابيع من تواريخ الجلسات المنجزة (تواريخ محلية). أكثر من جلسة في اليوم تُعدّ جلسة واحدة. */
export function summarizeWeeks(input: {
  sessionDates: readonly ISODate[];
  plannedPerWeek: number;
  from: ISODate;
  to: ISODate;
  excusedWeekStarts?: readonly ISODate[];
}): WeekSummary[] {
  const first = weekStart(input.from);
  const last = weekStart(input.to);
  const days = new Set(input.sessionDates);
  const out: WeekSummary[] = [];
  for (let ws = first; diffDays(ws, last) >= 0; ws = addDays(ws, 7)) {
    let done = 0;
    for (let i = 0; i < 7; i++) if (days.has(addDays(ws, i))) done++;
    const w: WeekSummary = { weekStart: ws, planned: input.plannedPerWeek, done };
    if (input.excusedWeekStarts?.includes(ws)) w.excused = true;
    out.push(w);
  }
  return out;
}

/** الالتزام = مجموع (المنجز بسقف المخطط) ÷ مجموع المخطط، للأسابيع غير المعذورة. بين 0 و1. */
export function adherence(weeks: readonly WeekSummary[]): number | null {
  const counted = weeks.filter((w) => !w.excused && w.planned > 0);
  const planned = counted.reduce((a, w) => a + w.planned, 0);
  if (planned === 0) return null;
  return counted.reduce((a, w) => a + Math.min(w.done, w.planned), 0) / planned;
}

export interface StreakResult {
  current: number;
  best: number;
}

export function weeklyStreak(weeks: readonly WeekSummary[], currentWeekStart: ISODate): StreakResult {
  const sorted = [...weeks].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  let best = 0;
  let run = 0;
  for (const w of sorted) {
    if (w.excused) continue;
    if (weekAchieved(w)) {
      run++;
      best = Math.max(best, run);
    } else if (w.weekStart !== currentWeekStart) {
      run = 0;
    }
  }
  return { current: run, best };
}

/* ---------- الإنجازات: على أشياء حقيقية فقط ---------- */

export interface AchievementStats {
  completedSessions: number;
  prCount: number;
  currentStreakWeeks: number;
  bestStreakWeeks: number;
  fitnessTestsDone: number;
  /** عدد المرات التي تحسّن فيها اختبار لياقة عن سابقه. */
  fitnessTestsImproved: number;
}

export interface AchievementDef {
  id: string;
  titleKey: `achievement.${string}`;
  earned: (s: AchievementStats) => boolean;
}

const streak = (n: number) => (s: AchievementStats) => Math.max(s.currentStreakWeeks, s.bestStreakWeeks) >= n;

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: "first_workout", titleKey: "achievement.first_workout", earned: (s) => s.completedSessions >= 1 },
  { id: "workouts_10", titleKey: "achievement.workouts_10", earned: (s) => s.completedSessions >= 10 },
  { id: "workouts_50", titleKey: "achievement.workouts_50", earned: (s) => s.completedSessions >= 50 },
  { id: "workouts_100", titleKey: "achievement.workouts_100", earned: (s) => s.completedSessions >= 100 },
  { id: "first_pr", titleKey: "achievement.first_pr", earned: (s) => s.prCount >= 1 },
  { id: "prs_10", titleKey: "achievement.prs_10", earned: (s) => s.prCount >= 10 },
  { id: "prs_50", titleKey: "achievement.prs_50", earned: (s) => s.prCount >= 50 },
  { id: "streak_4_weeks", titleKey: "achievement.streak_4_weeks", earned: streak(4) },
  { id: "streak_12_weeks", titleKey: "achievement.streak_12_weeks", earned: streak(12) },
  { id: "streak_26_weeks", titleKey: "achievement.streak_26_weeks", earned: streak(26) },
  { id: "streak_52_weeks", titleKey: "achievement.streak_52_weeks", earned: streak(52) },
  { id: "first_fitness_test", titleKey: "achievement.first_fitness_test", earned: (s) => s.fitnessTestsDone >= 1 },
  { id: "fitness_test_improved", titleKey: "achievement.fitness_test_improved", earned: (s) => s.fitnessTestsImproved >= 1 },
];

/** الإنجاز المكتسب لا يُسحب (already يبقى)، و newly هي الجديدة فقط. */
export function evaluateAchievements(stats: AchievementStats, already: readonly string[] = []): { earned: string[]; newly: string[] } {
  const now = ACHIEVEMENTS.filter((a) => a.earned(stats)).map((a) => a.id);
  const earned = [...new Set([...already, ...now])];
  return { earned, newly: now.filter((id) => !already.includes(id)) };
}
