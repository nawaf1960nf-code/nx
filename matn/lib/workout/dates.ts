import type { ISODate } from "@/lib/domain/types";

/** التاريخ المحلي (YYYY-MM-DD) للحظة معيّنة على هذا الجهاز. */
export function localDate(at: Date = new Date()): ISODate {
  const y = at.getFullYear();
  const m = String(at.getMonth() + 1).padStart(2, "0");
  const d = String(at.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** تاريخ محلي ← كائن Date عند منتصف الليل UTC (للعرض بـ timeZone: "UTC" بلا انزياح). */
export function dateForDisplay(date: ISODate): Date {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** أقرب تاريخ ≤ اليوم يوافق يوم الأسبوع المطلوب (0 = الأحد). */
export function mostRecentWeekday(today: ISODate, weekday: number): ISODate {
  const base = dateForDisplay(today);
  const diff = (base.getUTCDay() - weekday + 7) % 7;
  base.setUTCDate(base.getUTCDate() - diff);
  return base.toISOString().slice(0, 10);
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = dateForDisplay(value);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
