/** إعدادات التذكير ومتى يحين. دوال صافية. الحالة في settings.extra تحت "notifications". */
import type { ISODate } from "@/lib/domain/types";

export const NOTIFICATIONS_EXTRA_KEY = "notifications";

export interface ReminderPrefs {
  on: boolean;
  /** أيام الأسبوع 0 = الأحد .. 6 = السبت. فارغة = أيام التمرين في البرنامج. */
  weekdays: number[];
  /** وقت التذكير بالدقائق من منتصف الليل. */
  timeMin: number;
  /** المستخدم طلب إشعار النظام (إن كان متاحًا ومأذونًا). */
  system: boolean;
}

export const DEFAULT_REMINDER: ReminderPrefs = { on: false, weekdays: [], timeMin: 18 * 60, system: false };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function readReminder(extra: Record<string, unknown> | undefined): ReminderPrefs {
  const raw = extra?.[NOTIFICATIONS_EXTRA_KEY];
  if (!isObj(raw)) return DEFAULT_REMINDER;
  const weekdays = Array.isArray(raw.weekdays) ? [...new Set(raw.weekdays.filter((d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b) : [];
  const timeMin = typeof raw.timeMin === "number" && Number.isInteger(raw.timeMin) && raw.timeMin >= 0 && raw.timeMin < 1440 ? raw.timeMin : DEFAULT_REMINDER.timeMin;
  return { on: raw.on === true, weekdays, timeMin, system: raw.system === true };
}

/** نافذة التذكير: من الوقت المحدد إلى 3 ساعات بعده (حتى لا يظهر تذكير الصباح عند فتح التطبيق ليلًا). */
export const REMINDER_WINDOW_MIN = 180;

export interface DueInput {
  prefs: ReminderPrefs;
  today: ISODate;
  /** يوم الأسبوع لليوم (0 = الأحد). */
  weekday: number;
  /** الدقيقة الحالية من اليوم. */
  nowMin: number;
  /** هل اليوم يوم تمرين في البرنامج (يُستخدم إذا لم يختر المستخدم أيامًا). */
  plannedToday: boolean;
  /** تمرّن اليوم فعلًا أو عنده جلسة مفتوحة. */
  trainedToday: boolean;
  /** آخر يوم ظهر فيه التذكير. */
  lastShown: ISODate | null;
}

/** هل نعرض التذكير الآن؟ مرة واحدة في اليوم، في يوم مختار، داخل النافذة، وما تمرّن بعد. */
export function reminderDue(input: DueInput): boolean {
  const { prefs } = input;
  if (!prefs.on || input.trainedToday || input.lastShown === input.today) return false;
  const dayOk = prefs.weekdays.length > 0 ? prefs.weekdays.includes(input.weekday) : input.plannedToday;
  if (!dayOk) return false;
  return input.nowMin >= prefs.timeMin && input.nowMin < prefs.timeMin + REMINDER_WINDOW_MIN;
}

/** كم مللي ثانية حتى وقت التذكير اليوم؛ null إذا فات أو ليس اليوم. */
export function msUntilReminder(prefs: ReminderPrefs, nowMin: number, nowSec = 0): number | null {
  if (!prefs.on || nowMin >= prefs.timeMin) return null;
  return ((prefs.timeMin - nowMin) * 60 - nowSec) * 1000;
}
