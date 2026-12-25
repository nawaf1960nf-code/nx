/**
 * أدوات مشتركة لقسم «التطور»: دوال صافية تجمع سجلات القاعدة المحلية مع lib/engine.
 * لا تقرأ الساعة ولا القاعدة؛ اليوم والتحويل للتاريخ المحلي يُمرَّران من الواجهة.
 */
import type { ISODate, ISODateTime, SetLog, WorkoutSession } from "@/lib/domain/types";
import { addDays, detectSetPRs, diffDays, workSets, type PR } from "@/lib/engine";

/** يحوّل لحظة مسجلة إلى تاريخ محلي (YYYY-MM-DD) بتوقيت جهاز المستخدم. */
export type ToLocalDate = (at: ISODateTime) => ISODate;

/**
 * إطار الأسابيع: الأسبوع 0 يبدأ يوم `anchor` ويمتد 7 أيام.
 * مع برنامج نشط anchor = تاريخ بدايته (نفس أسبوع شاشة اليوم)؛ بدونه سبت أول أسبوع فيه بيانات.
 * plannedPerWeek = 0 معناه «لا خطة»: لا التزام ولا سلسلة.
 */
export interface WeekFrame {
  anchor: ISODate;
  plannedPerWeek: number;
}

export function weekIndexOf(frame: Pick<WeekFrame, "anchor">, date: ISODate): number {
  return Math.floor(diffDays(frame.anchor, date) / 7);
}

export function weekStartOf(frame: Pick<WeekFrame, "anchor">, index: number): ISODate {
  return addDays(frame.anchor, index * 7);
}

export function weekEndOf(frame: Pick<WeekFrame, "anchor">, index: number): ISODate {
  return addDays(frame.anchor, index * 7 + 6);
}

/** الخطة تبدأ من الأسبوع 0؛ ما قبل بداية البرنامج بلا خطة. */
export function plannedFor(frame: WeekFrame, index: number): number {
  return index >= 0 ? frame.plannedPerWeek : 0;
}

/** معرّف وهمي يُسجَّل عليه زمن الدائرة (lib/workout/plan)؛ ليس تمرينًا. */
export function isBlockId(exerciseId: string): boolean {
  return exerciseId.startsWith("block:");
}

/** مجموعات العمل الحية لتمارين حقيقية. */
export function trainingSets(sets: readonly SetLog[]): SetLog[] {
  return workSets(sets).filter((s) => !isBlockId(s.exerciseId));
}

export function doneSessions(sessions: readonly WorkoutSession[]): WorkoutSession[] {
  return sessions.filter((s) => s.status === "done" && s.deletedAt === null);
}

/** أيام التمرين الفعلية (جلسة منتهية). أكثر من جلسة في اليوم = يوم واحد، كما في المحرك. */
export function trainedDates(sessions: readonly WorkoutSession[], toLocalDate: ToLocalDate): ISODate[] {
  return [...new Set(doneSessions(sessions).map((s) => toLocalDate(s.startedAt)))].sort();
}

export function countInWeek(dates: readonly ISODate[], frame: Pick<WeekFrame, "anchor">, index: number): number {
  const start = weekStartOf(frame, index);
  const end = weekEndOf(frame, index);
  return dates.filter((d) => d >= start && d <= end).length;
}

export function setsInRange(sets: readonly SetLog[], from: ISODate, to: ISODate, toLocalDate: ToLocalDate): SetLog[] {
  return sets.filter((s) => {
    const d = toLocalDate(s.performedAt);
    return d >= from && d <= to;
  });
}

export interface PRItem {
  setId: string;
  exerciseId: string;
  at: ISODateTime;
  date: ISODate;
  pr: PR;
}

const byTime = (a: SetLog, b: SetLog) => a.performedAt.localeCompare(b.performedAt) || a.setIndex - b.setIndex;

/**
 * كل الأرقام القياسية في السجل، من الأقدم للأحدث. لكل مجموعة رقمها الأهم فقط
 * (المحرك يرتبها: الوزن أو التكرارات ثم الحد الأقصى التقديري)، حتى لا تتكرر المجموعة نفسها في القائمة.
 */
export function collectPRs(sets: readonly SetLog[], toLocalDate: ToLocalDate, opts: { bodyWeightG?: number | null } = {}): PRItem[] {
  const byExercise = new Map<string, SetLog[]>();
  for (const s of trainingSets(sets)) {
    const list = byExercise.get(s.exerciseId);
    if (list) list.push(s);
    else byExercise.set(s.exerciseId, [s]);
  }
  const out: PRItem[] = [];
  for (const list of byExercise.values()) {
    list.sort(byTime);
    for (let i = 1; i < list.length; i++) {
      const set = list[i];
      // السابق فقط: المجموعات التي بنفس الطابع الزمني وتأتي بعدها لا تُحسب سابقة.
      const prs = detectSetPRs(set, list.slice(0, i), opts);
      if (prs.length > 0) out.push({ setId: set.id, exerciseId: set.exerciseId, at: set.performedAt, date: toLocalDate(set.performedAt), pr: prs[0] });
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** إطار الأسابيع: من البرنامج النشط إن وُجد، وإلا أسابيع تبدأ السبت بلا خطة. */
export function frameFor(program: { startedOn: ISODate; plannedPerWeek: number } | null, today: ISODate): WeekFrame {
  if (program) return { anchor: program.startedOn, plannedPerWeek: program.plannedPerWeek };
  return { anchor: saturdayOf(today), plannedPerWeek: 0 };
}

function saturdayOf(date: ISODate): ISODate {
  const [y, m, d] = date.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(date, -((dow + 1) % 7));
}
