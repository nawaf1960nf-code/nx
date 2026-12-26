/** قياسات الجسم: سلسلة الوزن، المتوسط المتحرك، وسرعة التغير مع ملاحظة السلامة من المحرك. */
import type { BodyMetric, ISODate, MeasurementSite } from "@/lib/domain/types";
import { addDays, weightChangeRate, weightMovingAverage, type WeightAverage, type WeightRate } from "@/lib/engine";

/** نافذة حساب سرعة التغير: آخر 4 أسابيع من القياسات. */
export const RATE_WINDOW_DAYS = 28;

export const MEASUREMENT_SITES: readonly MeasurementSite[] = ["waist", "chest", "hips", "thigh", "arm", "calf", "neck", "shoulders"];

export function liveMetrics(metrics: readonly BodyMetric[]): BodyMetric[] {
  return metrics.filter((m) => m.deletedAt === null).sort((a, b) => a.date.localeCompare(b.date) || a.measuredAt.localeCompare(b.measuredAt));
}

export interface WeightPoint {
  id: string;
  date: ISODate;
  weightG: number;
}

export interface BodyTrend {
  /** قياسات الوزن من الأقدم. */
  points: WeightPoint[];
  /** متوسط 7 أيام لكل يوم فيه قياس. */
  averages: WeightAverage[];
  latest: WeightPoint | null;
  /** آخر متوسط − أول متوسط (جرام)، أو null إذا أقل من يومين. */
  totalChangeG: number | null;
  /** null إذا الفرق بين أول وآخر قياس في النافذة أقل من 7 أيام. */
  rate: WeightRate | null;
}

export function bodyTrend(metrics: readonly BodyMetric[]): BodyTrend {
  const points: WeightPoint[] = liveMetrics(metrics)
    .filter((m) => m.weightG !== null && m.weightG > 0)
    .map((m) => ({ id: m.id, date: m.date, weightG: m.weightG as number }));
  const averages = weightMovingAverage(points);
  const latest = points.length ? points[points.length - 1] : null;
  let rate: WeightRate | null = null;
  if (averages.length >= 2) {
    const from = addDays(averages[averages.length - 1].date, -RATE_WINDOW_DAYS);
    rate = weightChangeRate(averages.filter((a) => a.date >= from));
  }
  return {
    points,
    averages,
    latest,
    totalChangeG: averages.length >= 2 ? averages[averages.length - 1].avgG - averages[0].avgG : null,
    rate,
  };
}

/** آخر وزن مسجل (جرام) أو null. يُمرَّر للمحرك حيث يلزم وزن الجسم. */
export function latestBodyWeightG(metrics: readonly BodyMetric[]): number | null {
  const t = bodyTrend(metrics);
  return t.latest?.weightG ?? null;
}

export interface MeasurementTrend {
  site: MeasurementSite;
  latestMm: number;
  date: ISODate;
  /** الفرق عن القياس السابق لنفس الموضع، أو null إذا هذا أول قياس. */
  changeMm: number | null;
}

export function measurementTrends(metrics: readonly BodyMetric[]): MeasurementTrend[] {
  const live = liveMetrics(metrics);
  const out: MeasurementTrend[] = [];
  for (const site of MEASUREMENT_SITES) {
    const rows = live.filter((m) => (m.measurementsMm?.[site] ?? 0) > 0);
    if (rows.length === 0) continue;
    const last = rows[rows.length - 1];
    const prev = rows.length > 1 ? rows[rows.length - 2] : null;
    out.push({ site, latestMm: last.measurementsMm[site] as number, date: last.date, changeMm: prev ? (last.measurementsMm[site] as number) - (prev.measurementsMm[site] as number) : null });
  }
  return out;
}

/** المتوسط المتحرك عند آخر يوم قياس ≤ التاريخ (ولا أقدم من notBefore إن أُعطي). */
export function averageAt(averages: readonly WeightAverage[], date: ISODate, notBefore?: ISODate): WeightAverage | null {
  let found: WeightAverage | null = null;
  for (const a of averages) if (a.date <= date && (!notBefore || a.date >= notBefore)) found = a;
  return found;
}

/* ---------- وحدات الطول ---------- */

export const MM_PER_CM = 10;
export const MM_PER_IN = 25.4;
export type LengthUnit = "cm" | "in";

export function toMm(value: number, unit: LengthUnit): number {
  return Math.round(value * (unit === "cm" ? MM_PER_CM : MM_PER_IN));
}

/** القيمة المعروضة مقرّبة لخانة عشرية واحدة. */
export function fromMm(mm: number, unit: LengthUnit): number {
  return Math.round((mm / (unit === "cm" ? MM_PER_CM : MM_PER_IN)) * 10) / 10;
}

/** حدود معقولة لوزن الجسم: خارجها خطأ كتابة. */
export const BODY_WEIGHT_MIN_G = 20_000;
export const BODY_WEIGHT_MAX_G = 400_000;

export function isSaneBodyWeight(grams: number): boolean {
  return Number.isFinite(grams) && grams >= BODY_WEIGHT_MIN_G && grams <= BODY_WEIGHT_MAX_G;
}
