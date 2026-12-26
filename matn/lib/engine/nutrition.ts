/**
 * التغذية: BMR/TDEE (Mifflin-St Jeor)، السعرات المستهدفة بحدود أمان، البروتين،
 * نسبة الدهون التقديرية (طريقة البحرية الأمريكية)، ومتوسط الوزن المتحرك 7 أيام.
 * كل الأرقام تقديرية وتُعرض مع وسم «تقديري».
 */
import type { Goal, ISODate, Sex } from "@/lib/domain/types";
import { addDays, diffDays } from "./dates";
import type { Reason } from "./types";

/**
 * Mifflin-St Jeor (1990):
 *   رجال: 10×الوزن(كجم) + 6.25×الطول(سم) − 5×العمر + 5
 *   نساء: 10×الوزن(كجم) + 6.25×الطول(سم) − 5×العمر − 161
 */
export function bmrMifflin(input: { sex: Sex; weightKg: number; heightCm: number; age: number }): number {
  const base = 10 * input.weightKg + 6.25 * input.heightCm - 5 * input.age;
  return input.sex === "male" ? base + 5 : base - 161;
}

export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";

export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export function tdee(bmr: number, activity: ActivityLevel): number {
  return bmr * ACTIVITY_FACTOR[activity];
}

/** حد أدنى مطلق للسعرات اليومية بدون إشراف طبي. */
export const CALORIE_FLOOR: Record<Sex, number> = { male: 1500, female: 1200 };
/** أسرع نزول مسموح: 1% من وزن الجسم أسبوعيًا. */
export const MAX_WEEKLY_LOSS_RATIO = 0.01;
export const DEFAULT_WEEKLY_LOSS_RATIO = 0.005;
/** كيلو الدهون ≈ 7700 سعرة. */
export const KCAL_PER_KG = 7700;
/** فائض بناء العضل: 10% من TDEE بسقف 400 سعرة. */
export const SURPLUS_RATIO = 0.1;
export const SURPLUS_CAP = 400;

export interface CalorieInput {
  sex: Sex;
  weightKg: number;
  heightCm: number;
  age: number;
  activity: ActivityLevel;
  goal: Goal;
  /** سرعة النزول المطلوبة كنسبة من الوزن أسبوعيًا (0.005 = نصف بالمئة). */
  weeklyLossRatio?: number;
  pregnantOrBreastfeeding?: boolean;
}

export interface CalorieTarget {
  bmr: number;
  tdee: number;
  target: number;
  /** عجز (+) أو فائض (−) يومي بعد تطبيق الحدود. */
  dailyDeficit: number;
  /** النزول المتوقع أسبوعيًا بالكيلو (0 إذا لا عجز). */
  expectedWeeklyLossKg: number;
  floor: number;
  clampedByFloor: boolean;
  clampedByRate: boolean;
  estimated: true;
  reason: Reason;
}

const LOSS_GOALS: readonly Goal[] = ["fat_loss", "lean"];
const GAIN_GOALS: readonly Goal[] = ["muscle", "strength", "glutes"];

/**
 * السعرات المستهدفة:
 *  - نزول: العجز اليومي = نسبة النزول × الوزن × 7700 ÷ 7، والنسبة لا تتجاوز 1%.
 *  - الأرضية = الأكبر من (BMR) و(1500 رجال / 1200 نساء). لا ننزل تحتها أبدًا.
 *  - بناء: فائض 10% بسقف 400. غير ذلك: ثبات.
 *  - تحت 18 سنة أو حمل/رضاعة: لا عجز، ثبات فقط مع توجيه لمختص.
 */
export function calorieTarget(input: CalorieInput): CalorieTarget {
  const bmr = bmrMifflin(input);
  const total = tdee(bmr, input.activity);
  const floor = Math.max(Math.round(bmr), CALORIE_FLOOR[input.sex]);
  const common = { bmr: Math.round(bmr), tdee: Math.round(total), floor, estimated: true as const };
  const maintain = (reason: Reason): CalorieTarget => ({
    ...common,
    target: Math.round(total),
    dailyDeficit: 0,
    expectedWeeklyLossKg: 0,
    clampedByFloor: false,
    clampedByRate: false,
    reason,
  });

  const protectedUser = input.age < 18 || input.pregnantOrBreastfeeding === true;
  if (LOSS_GOALS.includes(input.goal)) {
    if (protectedUser) return maintain({ key: input.age < 18 ? "nutrition.minor_no_deficit" : "nutrition.pregnancy_no_deficit" });
    const asked = input.weeklyLossRatio ?? DEFAULT_WEEKLY_LOSS_RATIO;
    const ratio = Math.min(Math.max(asked, 0), MAX_WEEKLY_LOSS_RATIO);
    const clampedByRate = asked > MAX_WEEKLY_LOSS_RATIO;
    const wanted = (ratio * input.weightKg * KCAL_PER_KG) / 7;
    let target = total - wanted;
    let clampedByFloor = false;
    if (target < floor) {
      // إذا كان الاحتياج نفسه تحت الأرضية لا نرفع السعرات فوق الاحتياج: ثبات.
      target = Math.min(floor, total);
      clampedByFloor = true;
    }
    const dailyDeficit = total - target;
    const expectedWeeklyLossKg = (dailyDeficit * 7) / KCAL_PER_KG;
    const reason: Reason = clampedByFloor
      ? { key: "nutrition.floor", vars: { floor: Math.round(target) } }
      : clampedByRate
        ? { key: "nutrition.rate_capped", vars: { pct: 1 } }
        : { key: "nutrition.deficit", vars: { deficit: Math.round(dailyDeficit) } };
    return {
      ...common,
      target: Math.round(target),
      dailyDeficit: Math.round(dailyDeficit),
      expectedWeeklyLossKg: Math.round(expectedWeeklyLossKg * 100) / 100,
      clampedByFloor,
      clampedByRate,
      reason,
    };
  }
  if (GAIN_GOALS.includes(input.goal)) {
    const surplus = Math.min(total * SURPLUS_RATIO, SURPLUS_CAP);
    return {
      ...common,
      target: Math.round(total + surplus),
      dailyDeficit: -Math.round(surplus),
      expectedWeeklyLossKg: 0,
      clampedByFloor: false,
      clampedByRate: false,
      reason: { key: "nutrition.surplus", vars: { surplus: Math.round(surplus) } },
    };
  }
  return maintain({ key: "nutrition.maintain" });
}

/** جرام بروتين لكل كيلو من وزن الجسم حسب الهدف. */
export const PROTEIN_G_PER_KG: Record<Goal, { min: number; max: number }> = {
  muscle: { min: 1.6, max: 2.2 },
  strength: { min: 1.6, max: 2.2 },
  glutes: { min: 1.6, max: 2.2 },
  fat_loss: { min: 1.8, max: 2.4 },
  lean: { min: 1.8, max: 2.4 },
  fitness: { min: 1.4, max: 2.0 },
  general: { min: 1.2, max: 1.6 },
  mobility: { min: 1.2, max: 1.6 },
};

export interface ProteinTarget {
  minG: number;
  maxG: number;
  /** منتصف المدى، مقرَّب لأقرب 5 جرام. */
  targetG: number;
  perKg: { min: number; max: number };
  reason: Reason;
}

export function proteinTarget(weightKg: number, goal: Goal): ProteinTarget {
  const perKg = PROTEIN_G_PER_KG[goal];
  const minG = Math.round(weightKg * perKg.min);
  const maxG = Math.round(weightKg * perKg.max);
  const targetG = Math.round((weightKg * (perKg.min + perKg.max)) / 2 / 5) * 5;
  return { minG, maxG, targetG, perKg, reason: { key: "nutrition.protein", vars: { min: minG, max: maxG } } };
}

export interface BodyFatInput {
  sex: Sex;
  heightCm?: number | null;
  neckCm?: number | null;
  waistCm?: number | null;
  /** مطلوب للنساء فقط. */
  hipCm?: number | null;
}

export interface BodyFatEstimate {
  percent: number;
  method: "us_navy";
  estimated: true;
}

/**
 * طريقة البحرية الأمريكية (Hodgdon & Beckett 1984)، القياسات بالسنتيمتر:
 *   رجال: 495 ÷ (1.0324 − 0.19077×log10(الخصر − الرقبة) + 0.15456×log10(الطول)) − 450
 *   نساء: 495 ÷ (1.29579 − 0.35004×log10(الخصر + الورك − الرقبة) + 0.22100×log10(الطول)) − 450
 * ترجع null إذا نقص قياس أو كانت القياسات غير منطقية أو خرجت النتيجة عن 2–60%.
 */
export function bodyFatNavy(input: BodyFatInput): BodyFatEstimate | null {
  const { sex, heightCm, neckCm, waistCm, hipCm } = input;
  if (!heightCm || !neckCm || !waistCm || heightCm <= 0 || neckCm <= 0 || waistCm <= 0) return null;
  let percent: number;
  if (sex === "male") {
    const girth = waistCm - neckCm;
    if (girth <= 0) return null;
    percent = 495 / (1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(heightCm)) - 450;
  } else {
    if (!hipCm || hipCm <= 0) return null;
    const girth = waistCm + hipCm - neckCm;
    if (girth <= 0) return null;
    percent = 495 / (1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(heightCm)) - 450;
  }
  if (!Number.isFinite(percent) || percent < 2 || percent > 60) return null;
  return { percent: Math.round(percent * 10) / 10, method: "us_navy", estimated: true };
}

export interface WeightEntry {
  date: ISODate;
  weightG: number;
}

export interface WeightAverage {
  date: ISODate;
  /** متوسط القياسات من (التاريخ − 6 أيام) إلى التاريخ. */
  avgG: number;
  /** عدد القياسات داخل النافذة. */
  n: number;
}

/** متوسط متحرك 7 أيام (نافذة تقويمية). أكثر من قياس في اليوم: يؤخذ متوسطها كيوم واحد. */
export function weightMovingAverage(entries: readonly WeightEntry[], windowDays = 7): WeightAverage[] {
  const perDay = new Map<ISODate, { sum: number; n: number }>();
  for (const e of entries) {
    if (!(e.weightG > 0)) continue;
    const cur = perDay.get(e.date) ?? { sum: 0, n: 0 };
    cur.sum += e.weightG;
    cur.n += 1;
    perDay.set(e.date, cur);
  }
  const daily = [...perDay.entries()].map(([date, v]) => ({ date, weightG: v.sum / v.n })).sort((a, b) => a.date.localeCompare(b.date));
  return daily.map((d) => {
    const from = addDays(d.date, -(windowDays - 1));
    const inWindow = daily.filter((x) => x.date >= from && x.date <= d.date);
    const avg = inWindow.reduce((a, x) => a + x.weightG, 0) / inWindow.length;
    return { date: d.date, avgG: Math.round(avg), n: inWindow.length };
  });
}

export interface WeightRate {
  /** التغير الأسبوعي كنسبة من الوزن (سالب = نزول). */
  weeklyRatio: number;
  weeklyChangeG: number;
  tooFast: boolean;
  reason: Reason;
}

/** سرعة تغير الوزن من أول وآخر نقطة في سلسلة المتوسط (تحتاج 7 أيام فرق على الأقل). */
export function weightChangeRate(averages: readonly WeightAverage[]): WeightRate | null {
  if (averages.length < 2) return null;
  const first = averages[0];
  const last = averages[averages.length - 1];
  const days = diffDays(first.date, last.date);
  if (days < 7 || !(first.avgG > 0)) return null;
  const weeklyChangeG = ((last.avgG - first.avgG) / days) * 7;
  const weeklyRatio = weeklyChangeG / first.avgG;
  const tooFast = weeklyRatio < -MAX_WEEKLY_LOSS_RATIO;
  const pct = Math.round(Math.abs(weeklyRatio) * 1000) / 10;
  return {
    weeklyRatio,
    weeklyChangeG: Math.round(weeklyChangeG),
    tooFast,
    reason: tooFast ? { key: "nutrition.losing_too_fast", vars: { pct } } : { key: "nutrition.rate_ok", vars: { pct } },
  };
}
