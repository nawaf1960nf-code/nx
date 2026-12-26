/** سجل التغذية اليومي: مجاميع ومتوسطات من سجلات NutritionLog الحقيقية فقط. دوال صافية. */
import type { ISODate, NutritionLog } from "@/lib/domain/types";
import { addDays } from "@/lib/engine/dates";

export type NutrientKind = "protein" | "calories" | "water";

export const UNIT_OF: Record<NutrientKind, NutritionLog["unit"]> = { protein: "g", calories: "kcal", water: "ml" };

/** أزرار الإضافة السريعة لكل نوع. */
export const QUICK_ADD: Record<NutrientKind, readonly number[]> = {
  protein: [10, 20, 30],
  calories: [100, 250, 500],
  water: [250, 500],
};

/** حدود الإدخال الواحد (حماية من خطأ كتابة، لا توصية). */
export const ENTRY_LIMIT: Record<NutrientKind, { min: number; max: number; step: number }> = {
  protein: { min: 1, max: 300, step: 5 },
  calories: { min: 1, max: 5000, step: 50 },
  water: { min: 50, max: 3000, step: 50 },
};

export function validAmount(kind: NutrientKind, amount: number): boolean {
  const l = ENTRY_LIMIT[kind];
  return Number.isFinite(amount) && amount >= l.min && amount <= l.max;
}

const KINDS: readonly NutrientKind[] = ["protein", "calories", "water"];
const isKind = (k: NutritionLog["kind"]): k is NutrientKind => (KINDS as readonly string[]).includes(k);

export function liveLogs(logs: readonly NutritionLog[]): NutritionLog[] {
  return logs.filter((l) => l.deletedAt === null && isKind(l.kind));
}

export type DayTotals = Record<NutrientKind, number>;

export function dayTotals(logs: readonly NutritionLog[], date: ISODate): DayTotals {
  const out: DayTotals = { protein: 0, calories: 0, water: 0 };
  for (const l of liveLogs(logs)) if (l.date === date) out[l.kind as NutrientKind] += l.amount;
  return out;
}

export function dayEntries(logs: readonly NutritionLog[], date: ISODate): NutritionLog[] {
  return liveLogs(logs)
    .filter((l) => l.date === date)
    .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
}

export interface WeeklyAverage {
  /** متوسط الأيام التي سُجّل فيها هذا النوع فقط؛ null إذا لا يوم مسجل. */
  avg: number | null;
  daysLogged: number;
}

/**
 * متوسط آخر 7 أيام (تنتهي بـ today). اليوم بلا تسجيل لا يُحسب صفرًا:
 * من ما سجّل لا نعرف ماذا أكل، فالمتوسط على الأيام المسجلة ويُعرض عددها.
 */
export function weeklyAverages(logs: readonly NutritionLog[], today: ISODate): Record<NutrientKind, WeeklyAverage> {
  const from = addDays(today, -6);
  const perDay: Record<NutrientKind, Map<ISODate, number>> = { protein: new Map(), calories: new Map(), water: new Map() };
  for (const l of liveLogs(logs)) {
    if (l.date < from || l.date > today) continue;
    const map = perDay[l.kind as NutrientKind];
    map.set(l.date, (map.get(l.date) ?? 0) + l.amount);
  }
  const avg = (map: Map<ISODate, number>): WeeklyAverage => {
    const values = [...map.values()];
    return { avg: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null, daysLogged: values.length };
  };
  return { protein: avg(perDay.protein), calories: avg(perDay.calories), water: avg(perDay.water) };
}

/** مجاميع كل يوم من آخر 7 أيام، من الأقدم (للرسم الأسبوعي). */
export function lastSevenDays(logs: readonly NutritionLog[], today: ISODate): { date: ISODate; totals: DayTotals }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return { date, totals: dayTotals(logs, date) };
  });
}
