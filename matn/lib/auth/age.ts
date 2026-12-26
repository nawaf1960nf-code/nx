import { ADULT_AGE, LIMITS } from "@/lib/onboarding/types";

/**
 * قواعد العمر عند التسجيل، متسقة مع lib/onboarding (الحد الأدنى 13، وتحت 18 = قاصر:
 * بداية محافظة وتمرين بإشراف بالغ، ويُطلب إقرار بعلم ولي الأمر قبل إنشاء الحساب).
 */
export const SIGNUP_MIN_AGE = LIMITS.age.min;
export const SIGNUP_MAX_AGE = LIMITS.age.max;

export type AgeStatus = "invalid" | "too_young" | "too_old" | "minor" | "adult";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** العمر بالسنوات الكاملة في تاريخ `today` (YYYY-MM-DD)، أو null لتاريخ غير صالح أو في المستقبل. */
export function ageOn(birthDate: string, today: string): number | null {
  const b = ISO_DATE.exec(birthDate);
  const t = ISO_DATE.exec(today);
  if (!b || !t) return null;
  const [by, bm, bd] = [Number(b[1]), Number(b[2]), Number(b[3])];
  const check = new Date(Date.UTC(by, bm - 1, bd));
  if (check.getUTCFullYear() !== by || check.getUTCMonth() !== bm - 1 || check.getUTCDate() !== bd) return null;
  const [ty, tm, td] = [Number(t[1]), Number(t[2]), Number(t[3])];
  if (birthDate > today) return null;
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

export function ageStatus(birthDate: string, today: string): AgeStatus {
  const age = ageOn(birthDate, today);
  if (age === null) return "invalid";
  if (age < SIGNUP_MIN_AGE) return "too_young";
  if (age > SIGNUP_MAX_AGE) return "too_old";
  return age < ADULT_AGE ? "minor" : "adult";
}

/** تاريخ اليوم في الرياض (المستخدمون في السعودية؛ السيرفر يعمل بتوقيت UTC). */
export function todayInRiyadh(now: Date = new Date()): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}
