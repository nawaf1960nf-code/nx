/** أدوات تاريخ صافية: لا تقرأ الساعة أبدًا، كل شيء يُمرَّر كنص ISO. */
import type { ISODate, ISODateTime } from "@/lib/domain/types";

const DAY_MS = 86_400_000;

function toUtcMs(date: ISODate): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtcMs(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromUtcMs(toUtcMs(date) + days * DAY_MS);
}

/** b − a بالأيام. */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / DAY_MS);
}

/**
 * التاريخ المحلي للحظة معيّنة. tzOffsetMin = دقائق شرق UTC (الرياض = 180).
 */
export function localDateOf(at: ISODateTime, tzOffsetMin = 0): ISODate {
  return fromUtcMs(new Date(at).getTime() + tzOffsetMin * 60_000);
}

/** رقم اليوم داخل أسبوع يبدأ السبت: السبت 0 .. الجمعة 6. */
export function weekdayFromSaturday(date: ISODate): number {
  const dow = new Date(toUtcMs(date)).getUTCDay(); // الأحد 0 .. السبت 6
  return (dow + 1) % 7;
}

/** سبت الأسبوع الذي يحتوي التاريخ. */
export function weekStart(date: ISODate): ISODate {
  return addDays(date, -weekdayFromSaturday(date));
}
