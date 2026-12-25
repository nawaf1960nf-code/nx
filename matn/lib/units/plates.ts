import type { Unit } from "@/lib/domain/types";
import { GRAMS_PER_KG, GRAMS_PER_LB } from "./weight";

/** أوزان البار المتاحة للاختيار (كجم). */
export const BAR_WEIGHTS_KG = [20, 15, 10] as const;
export const BAR_WEIGHTS_LB = [45, 35, 25] as const;

export const STANDARD_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25] as const;
/** الصفائح الصغيرة: 2.5 و1.25 موجودة في أغلب النوادي، و1 و0.5 صفائح كسرية. */
export const FRACTIONAL_PLATES_KG = [2.5, 1.25, 1, 0.5] as const;
export const STANDARD_PLATES_LB = [45, 35, 25, 10, 5, 2.5] as const;

export interface PlateSpec {
  /** وزن الصفيحة الواحدة بوحدة الحساب. */
  weight: number;
  /** عدد الأزواج المتاحة (صفيحة لكل جهة). غير محدد = بلا حد. */
  pairs?: number;
}

export interface PlateCalcInput {
  /** الوزن الكلي المطلوب شامل البار. */
  target: number;
  bar?: number;
  plates?: readonly (number | PlateSpec)[];
  unit?: Unit;
}

export interface PlateStack {
  weight: number;
  count: number;
}

export interface PlateCalcResult {
  unit: Unit;
  bar: number;
  /** صفائح جهة واحدة من الأثقل للأخف. */
  perSide: PlateStack[];
  /** أقرب وزن كلي يمكن تركيبه. */
  achieved: number;
  achievedG: number;
  exact: boolean;
  /** achieved - target. */
  delta: number;
  /** أقرب وزن ممكن تحت المطلوب وفوقه (يتساويان مع achieved إذا التركيب مضبوط). */
  lower: number;
  upper: number | null;
}

const SCALE = 1000;

/** أقل صفائح أولًا، وعند التعادل التركيب الذي فيه صفائح أثقل (25 + 15 قبل 20 + 20). */
function better(count: number, comp: number[], oldCount: number, oldComp: number[] | null): boolean {
  if (count !== oldCount) return count < oldCount;
  if (!oldComp) return true;
  for (let i = 0; i < comp.length; i++) {
    if (comp[i] !== oldComp[i]) return comp[i] > oldComp[i];
  }
  return false;
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

/**
 * حاسبة صفائح البار. تحسب أقرب وزن ممكن بالصفائح المتاحة (ليست طريقة الأكبر فالأكبر فقط:
 * مع صفائح غير قياسية مثل 1 و0.5 أو أعداد محدودة، الأكبر فالأكبر يخطئ).
 * عند التعادل بين وزنين نختار الأخف (أسلم)، وبين تركيبين نختار الأقل صفائح.
 */
export function calcPlates(input: PlateCalcInput): PlateCalcResult {
  const unit = input.unit ?? "kg";
  const bar = input.bar ?? (unit === "kg" ? 20 : 45);
  const rawPlates = input.plates ?? (unit === "kg" ? STANDARD_PLATES_KG : STANDARD_PLATES_LB);
  const specs: PlateSpec[] = rawPlates
    .map((p) => (typeof p === "number" ? { weight: p } : p))
    .filter((p) => p.weight > 0 && (p.pairs === undefined || p.pairs > 0))
    .sort((a, b) => b.weight - a.weight);

  const toG = (v: number) => Math.round(v * (unit === "kg" ? GRAMS_PER_KG : GRAMS_PER_LB));
  const result = (perSide: PlateStack[], sideTotalScaled: number, lowerScaled: number, upperScaled: number | null) => {
    const achieved = bar + (2 * sideTotalScaled) / SCALE;
    return {
      unit,
      bar,
      perSide,
      achieved,
      achievedG: toG(achieved),
      exact: Math.abs(achieved - input.target) < 1e-9,
      delta: Math.round((achieved - input.target) * SCALE) / SCALE,
      lower: bar + (2 * lowerScaled) / SCALE,
      upper: upperScaled === null ? null : bar + (2 * upperScaled) / SCALE,
    } satisfies PlateCalcResult;
  };

  const sideTarget = Math.round(((input.target - bar) / 2) * SCALE);
  if (!(sideTarget > 0) || specs.length === 0) return result([], 0, 0, specs.length ? Math.round(specs[specs.length - 1].weight * SCALE) : null);

  const weights = specs.map((p) => Math.round(p.weight * SCALE));
  const unitStep = weights.reduce((g, w) => gcd(g, w), weights[0]);
  const maxW = weights[0];
  const cap = Math.ceil((sideTarget + maxW) / unitStep);

  // best[x] = أقل عدد صفائح يركّب x*unitStep، و comp[x] = عدد كل صفيحة.
  const best = new Array<number>(cap + 1).fill(Infinity);
  const comp = new Array<number[] | null>(cap + 1).fill(null);
  best[0] = 0;
  comp[0] = new Array<number>(weights.length).fill(0);

  weights.forEach((w, i) => {
    const step = w / unitStep;
    const limit = specs[i].pairs;
    if (limit === undefined) {
      for (let x = step; x <= cap; x++) {
        const prev = comp[x - step];
        if (!prev) continue;
        const next = prev.slice();
        next[i]++;
        if (better(best[x - step] + 1, next, best[x], comp[x])) {
          best[x] = best[x - step] + 1;
          comp[x] = next;
        }
      }
    } else {
      for (let k = 0; k < limit; k++) {
        for (let x = cap; x >= step; x--) {
          const prev = comp[x - step];
          if (!prev || prev[i] > k || prev[i] >= limit) continue;
          const next = prev.slice();
          next[i]++;
          if (better(best[x - step] + 1, next, best[x], comp[x])) {
            best[x] = best[x - step] + 1;
            comp[x] = next;
          }
        }
      }
    }
  });

  const targetUnits = sideTarget / unitStep;
  let lowerIdx = Math.min(cap, Math.floor(targetUnits));
  while (lowerIdx > 0 && comp[lowerIdx] === null) lowerIdx--;
  let upperIdx: number | null = Math.ceil(targetUnits);
  while (upperIdx <= cap && comp[upperIdx] === null) upperIdx++;
  if (upperIdx > cap) upperIdx = null;

  const pick = upperIdx !== null && upperIdx - targetUnits < targetUnits - lowerIdx ? upperIdx : lowerIdx;
  const counts = comp[pick] as number[];
  const perSide: PlateStack[] = [];
  counts.forEach((count, i) => {
    if (count > 0) perSide.push({ weight: specs[i].weight, count });
  });
  return result(perSide, pick * unitStep, lowerIdx * unitStep, upperIdx === null ? null : upperIdx * unitStep);
}

/** أصغر زيادة ممكنة على البار = ضعف أخف صفيحة. */
export function smallestBarIncrement(plates: readonly (number | PlateSpec)[]): number {
  const ws = plates.map((p) => (typeof p === "number" ? p : p.weight)).filter((w) => w > 0);
  return ws.length ? 2 * Math.min(...ws) : 0;
}
