import type { LoadType } from "@/lib/domain/types";

export interface WarmupStep {
  /** نسبة من وزن العمل. */
  pct: number;
  reps: number;
}

export interface WarmupSet {
  weightG: number;
  reps: number;
  /** النسبة الفعلية بعد التقريب (0 = البار فاضي). */
  pct: number;
  barOnly: boolean;
}

export interface WarmupOptions {
  loadType?: LoadType;
  barG?: number;
  /** أصغر قفزة وزن ممكنة على هذا الجهاز/البار. الافتراضي 2.5 كجم. */
  stepG?: number;
  scheme?: readonly WarmupStep[];
  barOnlyReps?: number;
}

/** 40% × 8 ثم 60% × 5 ثم 80% × 3. المدرب يقدر يمرر مخططًا آخر. */
export const DEFAULT_WARMUP_SCHEME: readonly WarmupStep[] = [
  { pct: 0.4, reps: 8 },
  { pct: 0.6, reps: 5 },
  { pct: 0.8, reps: 3 },
];

const NO_WARMUP: ReadonlySet<LoadType> = new Set<LoadType>(["bodyweight", "band", "time", "distance", "assisted"]);

/**
 * مجموعات الإحماء لوزن عمل معيّن.
 * - البار: تبدأ بالبار فاضي إذا وزن العمل أثقل من البار، ولا تنزل أي مجموعة تحت وزن البار.
 * - كل وزن يُقرَّب لأقرب قفزة ممكنة، وتُحذف المجموعة إذا ساوت اللي قبلها أو وصلت وزن العمل.
 */
export function warmupSets(workG: number, opts: WarmupOptions = {}): WarmupSet[] {
  const loadType = opts.loadType ?? "barbell_total";
  if (!(workG > 0) || NO_WARMUP.has(loadType)) return [];
  const stepG = opts.stepG ?? 2500;
  const isBar = loadType === "barbell_total";
  const barG = isBar ? (opts.barG ?? 20000) : 0;
  const scheme = opts.scheme ?? DEFAULT_WARMUP_SCHEME;
  const sets: WarmupSet[] = [];
  let last = 0;

  if (isBar && workG > barG) {
    sets.push({ weightG: barG, reps: opts.barOnlyReps ?? 10, pct: 0, barOnly: true });
    last = barG;
  }
  for (const step of scheme) {
    let w = Math.round((workG * step.pct) / stepG) * stepG;
    if (isBar) {
      // فوق البار نقرّب على قفزات الصفائح محسوبة من وزن البار.
      w = barG + Math.round((workG * step.pct - barG) / stepG) * stepG;
      if (w < barG) w = barG;
    }
    if (w <= last || w >= workG || w <= 0) continue;
    sets.push({ weightG: w, reps: step.reps, pct: Math.round((w / workG) * 100) / 100, barOnly: false });
    last = w;
  }
  return sets;
}
