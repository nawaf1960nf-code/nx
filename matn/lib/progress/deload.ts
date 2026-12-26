/**
 * توصية أسبوع التخفيف من المحرك. لا تُطبَّق تلقائيًا أبدًا: نعرضها مع سببها فقط.
 * «أسابيع التدريب منذ آخر تخفيف» = الأسابيع المكتملة المتتالية قبل الأسبوع الجاري التي فيها تمرين،
 * وتنقطع عند أسبوع تخفيف في البرنامج أو أسبوع كامل بلا تمرين (راحة فعلية).
 */
import type { ISODate, ReadinessLog, SetLog, WorkoutSession } from "@/lib/domain/types";
import { compareWeeks, decideDeload, weeklyExerciseIndices, type DeloadDecision } from "@/lib/engine";
import { countInWeek, setsInRange, trainedDates, trainingSets, weekEndOf, weekIndexOf, weekStartOf, type ToLocalDate, type WeekFrame } from "./common";
import { readinessAverage } from "./report";

export interface DeloadInput {
  today: ISODate;
  frame: WeekFrame;
  /** أرقام (0-based على الإطار) لأسابيع التخفيف المخططة في البرنامج. */
  deloadWeekIndexes: readonly number[];
  sessions: readonly WorkoutSession[];
  sets: readonly SetLog[];
  readinessLogs: readonly ReadinessLog[];
  toLocalDate: ToLocalDate;
  bodyWeightG?: number | null;
}

export interface DeloadView {
  weeksSinceDeload: number;
  /** أسابيع الكتلة الحالية من الأقدم (أرقام على الإطار). */
  blockWeeks: number[];
  /** مؤشر أداء نسبي يبدأ من 100 ويتحرك بمتوسط تغير التمارين المشتركة أسبوعًا عن أسبوع. */
  weeklyPerformance: number[];
  /** متوسط الجاهزية (3–9) للأسابيع التي سُجّلت فيها. */
  weeklyReadiness: number[];
  decision: DeloadDecision;
}

export function buildDeload(input: DeloadInput): DeloadView {
  const { frame, toLocalDate } = input;
  const current = weekIndexOf(frame, input.today);
  const dates = trainedDates(input.sessions, toLocalDate);
  const first = dates.length ? weekIndexOf(frame, dates[0]) : current;
  const block: number[] = [];
  for (let i = current - 1; i >= first; i--) {
    if (input.deloadWeekIndexes.includes(i) || countInWeek(dates, frame, i) === 0) break;
    block.unshift(i);
  }

  const live = trainingSets(input.sets);
  const perf: number[] = [];
  let prev: ReturnType<typeof weeklyExerciseIndices> | null = null;
  for (const i of block) {
    const idx = weeklyExerciseIndices(setsInRange(live, weekStartOf(frame, i), weekEndOf(frame, i), toLocalDate), input.bodyWeightG);
    if (prev === null) perf.push(100);
    else {
      const changes = compareWeeks(idx, prev);
      const last = perf[perf.length - 1];
      perf.push(changes.length ? last * (1 + changes.reduce((a, c) => a + c.change, 0) / changes.length) : last);
    }
    if (idx.length > 0 || prev === null) prev = idx;
  }

  const readiness: number[] = [];
  for (const i of block) {
    const avg = readinessAverage(input.readinessLogs, weekStartOf(frame, i), weekEndOf(frame, i));
    if (avg) readiness.push(avg.score);
  }

  return {
    weeksSinceDeload: block.length,
    blockWeeks: block,
    weeklyPerformance: perf,
    weeklyReadiness: readiness,
    decision: decideDeload({ weeksSinceDeload: block.length, weeklyPerformance: perf, weeklyReadiness: readiness }),
  };
}
