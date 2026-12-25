/**
 * منطق التقويم: ترتيب أيام الأسبوع، يوم الراحة، تعويض يوم فائت، وتأخير البرنامج بعد أسبوع فائت.
 * قواعد التحذير والتعويض من المحرك (scheduleWarnings / rescheduleAfterMissed). هنا فقط تحريك الخانات
 * وتخزين الترتيب. المحرك لا يحتوي دالة «تأخير البرنامج»، فهي هنا (تغيير تاريخ البداية بأسابيع كاملة).
 *
 * التخزين:
 *  - «كل الأسابيع» → weekOrder في سجل برنامج المستخدم (7 خانات بدءًا من يوم البداية).
 *  - «هذا الأسبوع فقط» → settings.extra["calendar"].weekOverrides[رقم الأسبوع] (مربوط بمعرّف سجل البرنامج).
 */
import type { ISODate, Program, WorkoutSession } from "@/lib/domain/types";
import { rescheduleAfterMissed, scheduleWarnings, type RescheduleResult, type ScheduleWarning } from "@/lib/engine";
import { addDays, diffDays } from "@/lib/engine/dates";
import { currentWeek, defaultOrder, weekPlan, type CurrentWeek, type WeekPlan } from "@/lib/programs";
import type { DayStatus } from "@/lib/workout/program-state";

export const CALENDAR_EXTRA_KEY = "calendar";

export type WeekSlots = (string | null)[];

export interface CalendarState {
  /** سجل البرنامج الذي تخصه التعديلات؛ تغيير البرنامج يلغيها. */
  recordId: string | null;
  weekOverrides: Record<string, WeekSlots>;
}

export const EMPTY_CALENDAR: CalendarState = { recordId: null, weekOverrides: {} };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function readSlots(v: unknown): WeekSlots | null {
  if (!Array.isArray(v) || v.length !== 7) return null;
  if (!v.every((x) => x === null || typeof x === "string")) return null;
  return v as WeekSlots;
}

export function readCalendar(extra: Record<string, unknown> | undefined, recordId: string | null): CalendarState {
  const raw = extra?.[CALENDAR_EXTRA_KEY];
  if (!isObj(raw) || typeof raw.recordId !== "string" || raw.recordId !== recordId || !isObj(raw.weekOverrides)) return { recordId, weekOverrides: {} };
  const weekOverrides: Record<string, WeekSlots> = {};
  for (const [week, slots] of Object.entries(raw.weekOverrides)) {
    const s = readSlots(slots);
    if (s && /^\d+$/.test(week)) weekOverrides[week] = s;
  }
  return { recordId, weekOverrides };
}

export interface ProgramRef {
  program: Program;
  startedOn: ISODate;
  weekOrder: readonly (string | null)[] | null;
}

/** ترتيب أسبوع معيّن: تعديل هذا الأسبوع إن وُجد، ثم ترتيب المستخدم الدائم، ثم ترتيب البرنامج. */
export function orderForWeek(ref: ProgramRef, week: number, cal: CalendarState): WeekSlots {
  const override = cal.weekOverrides[String(week)];
  if (override) return [...override];
  if (ref.weekOrder) return Array.from({ length: 7 }, (_, k) => ref.weekOrder?.[k] ?? null);
  return defaultOrder(ref.program, ref.startedOn);
}

export function planForWeek(ref: ProgramRef, week: number, cal: CalendarState): WeekPlan {
  return weekPlan(ref.program, week, ref.startedOn, orderForWeek(ref, week, cal));
}

/** خطة اليوم مع تعديلات التقويم (بديل planFor الذي لا يعرف تعديل الأسبوع الواحد). */
export function planWithCalendar(ref: ProgramRef, today: ISODate, cal: CalendarState): { now: CurrentWeek; plan: WeekPlan } {
  const now = currentWeek(ref.startedOn, today, ref.program.weeks);
  return { now, plan: planForWeek(ref, now.week, cal) };
}

/* ---------- تحريك الخانات ---------- */

/** يبدّل الخانة مع جارتها (dir = -1 قدّم، +1 أخّر). null عند حافة الأسبوع. */
export function moveDay(order: readonly (string | null)[], index: number, dir: -1 | 1): WeekSlots | null {
  const to = index + dir;
  if (index < 0 || index > 6 || to < 0 || to > 6) return null;
  return swapSlots(order, index, to);
}

/** يبدّل محتوى خانتين (للسحب والإفلات). */
export function swapSlots(order: readonly (string | null)[], a: number, b: number): WeekSlots {
  const next = [...order];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
}

/** يجعل الخانة يوم راحة (تمرينها يسقط من هذا الترتيب). */
export function markRest(order: readonly (string | null)[], index: number): WeekSlots {
  const next = [...order];
  next[index] = null;
  return next;
}

/** يضع يوم تمرين في خانة راحة. null إذا الخانة مشغولة أو اليوم موجود في الأسبوع أصلًا. */
export function placeDay(order: readonly (string | null)[], index: number, dayId: string): WeekSlots | null {
  if (order[index] !== null || order.includes(dayId)) return null;
  const next = [...order];
  next[index] = dayId;
  return next;
}

/** أيام البرنامج غير الموجودة في هذا الترتيب (أُسقطت بيوم راحة). */
export function missingDays(program: Pick<Program, "days">, order: readonly (string | null)[]): string[] {
  return program.days.map((d) => d.id).filter((id) => !order.includes(id));
}

export function warningsFor(program: Pick<Program, "days">, order: readonly (string | null)[]): ScheduleWarning[] {
  return scheduleWarnings(program.days, [...order], { wrap: true });
}

/* ---------- تعويض يوم فائت ---------- */

/**
 * اقتراح المحرك لتعويض أول يوم فائت هذا الأسبوع. null إذا لا يوم فائت أو لا يتغير شيء.
 * doneIndices: الخانات التي تمّت فعلًا (حسب حالات الأسبوع).
 */
export function suggestReschedule(program: Pick<Program, "days">, order: readonly (string | null)[], statuses: readonly DayStatus[], todayIndex: number): (RescheduleResult & { missedIndex: number }) | null {
  const missedIndex = statuses.findIndex((s, i) => s === "missed" && i < todayIndex && order[i] !== null);
  if (missedIndex < 0) return null;
  const doneIndices = statuses.map((s, i) => (s === "done" ? i : -1)).filter((i) => i >= 0);
  const result = rescheduleAfterMissed({ days: program.days, week: [...order], missedIndex, todayIndex, doneIndices });
  if (result.reason.key === "reschedule.nothing") return null;
  if (result.week.every((id, i) => id === order[i])) return null;
  return { ...result, missedIndex };
}

/* ---------- أسبوع فائت كامل ---------- */

const doneDates = (sessions: readonly WorkoutSession[], toLocalDate: (at: string) => ISODate): Set<ISODate> =>
  new Set(sessions.filter((s) => s.status === "done" && s.deletedAt === null).map((s) => toLocalDate(s.startedAt)));

/**
 * عدد أسابيع البرنامج الكاملة المتتالية قبل الأسبوع الجاري التي لم يُسجَّل فيها أي تمرين.
 * 0 إذا البرنامج لم يبدأ أو انتهى أو الأسبوع السابق فيه تمرين. أسبوع البرنامج الأول لا يُحسب «فائتًا» إذا لم يبدأ التمرين أصلًا
 * (من لم يتمرن ولا مرة يغيّر تاريخ البداية من شاشة اليوم).
 */
export function missedWeeksBefore(input: { startedOn: ISODate; today: ISODate; totalWeeks: number; sessions: readonly WorkoutSession[]; toLocalDate: (at: string) => ISODate }): number {
  const now = currentWeek(input.startedOn, input.today, input.totalWeeks);
  if (now.status !== "active" || now.week <= 1) return 0;
  const dates = doneDates(input.sessions, input.toLocalDate);
  const trainedInProgram = [...dates].some((d) => d >= input.startedOn);
  if (!trainedInProgram) return 0;
  let missed = 0;
  for (let week = now.week - 1; week >= 1; week--) {
    const start = addDays(input.startedOn, (week - 1) * 7);
    let any = false;
    for (let i = 0; i < 7; i++) if (dates.has(addDays(start, i))) any = true;
    if (any) break;
    missed += 1;
  }
  return missed;
}

/** تاريخ البداية بعد تأخير البرنامج بعدد أسابيع كاملة (يحافظ على أيام الأسبوع نفسها). */
export function shiftedStart(startedOn: ISODate, weeks: number): ISODate {
  return addDays(startedOn, Math.max(0, Math.floor(weeks)) * 7);
}

/* ---------- عرض الشهر ---------- */

export interface MonthRef {
  year: number;
  /** 1..12 */
  month: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number): ISODate => `${y}-${pad(m)}-${pad(d)}`;

export function monthOf(date: ISODate): MonthRef {
  const [y, m] = date.split("-").map(Number);
  return { year: y, month: m };
}

export function addMonths(ref: MonthRef, delta: number): MonthRef {
  const index = ref.year * 12 + (ref.month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** أسابيع الشهر (صفوف من 7 أيام تبدأ السبت)، بتواريخ تمتد للشهر السابق/التالي لإكمال الصفوف. */
export function monthGrid(ref: MonthRef): ISODate[][] {
  const first = iso(ref.year, ref.month, 1);
  const dow = new Date(Date.UTC(ref.year, ref.month - 1, 1)).getUTCDay(); // 0 = الأحد
  const lead = (dow + 1) % 7; // أيام منذ السبت
  const daysInMonth = new Date(Date.UTC(ref.year, ref.month, 0)).getUTCDate();
  const rows = Math.ceil((lead + daysInMonth) / 7);
  const start = addDays(first, -lead);
  return Array.from({ length: rows }, (_, r) => Array.from({ length: 7 }, (_, c) => addDays(start, r * 7 + c)));
}

export type CalendarDayState = DayStatus | "outside";

export interface CalendarDay {
  date: ISODate;
  state: CalendarDayState;
  /** رقم أسبوع البرنامج (1-based) أو null خارج البرنامج. */
  week: number | null;
  /** الخانة داخل أسبوع البرنامج 0..6. */
  index: number | null;
  dayId: string | null;
}

/**
 * حالة يوم في التقويم: داخل مدة البرنامج تُحسب من خطة أسبوعه، وخارجها "outside"
 * (ويبقى "done" إذا فيه تمرين مسجل فعلًا، مثل تمرين حر).
 */
export function calendarDay(input: { date: ISODate; ref: ProgramRef; cal: CalendarState; today: ISODate; done: ReadonlySet<ISODate> }): CalendarDay {
  const { date, ref } = input;
  const offset = diffDays(ref.startedOn, date);
  const week = Math.floor(offset / 7) + 1;
  if (offset < 0 || week > ref.program.weeks) {
    return { date, state: input.done.has(date) ? "done" : "outside", week: null, index: null, dayId: null };
  }
  const index = offset % 7;
  const dayId = orderForWeek(ref, week, input.cal)[index];
  const known = dayId !== null && ref.program.days.some((d) => d.id === dayId);
  let state: CalendarDayState;
  if (input.done.has(date)) state = "done";
  else if (!known) state = "rest";
  else if (date === input.today) state = "today";
  else state = date < input.today ? "missed" : "upcoming";
  return { date, state, week, index, dayId: known ? dayId : null };
}

export function doneDateSet(sessions: readonly WorkoutSession[], toLocalDate: (at: string) => ISODate): Set<ISODate> {
  return doneDates(sessions, toLocalDate);
}

/** ملخص شهر: مخطط/منجز/فائت من أيام البرنامج داخل الشهر حتى اليوم. */
export function monthSummary(days: readonly CalendarDay[]): { planned: number; done: number; missed: number } {
  let planned = 0;
  let done = 0;
  let missed = 0;
  for (const d of days) {
    if (d.week === null) continue;
    if (d.dayId !== null) planned += 1;
    if (d.state === "done" && d.dayId !== null) done += 1;
    if (d.state === "missed") missed += 1;
  }
  return { planned, done, missed };
}
