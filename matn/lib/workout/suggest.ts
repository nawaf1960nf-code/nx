/**
 * اقتراح وزن اليوم: يجمع آخر أداء من القاعدة مع هدف البند ويسأل المحرك.
 * لا معادلات هنا؛ الأرقام كلها من lib/engine.
 */
import type { LoadType, SetLog } from "@/lib/domain/types";
import { roundToAchievable, suggestNextSet, suggestProgression, type LoadSettings, type NextSetSuggestion, type ProgressionSuggestion, type Reason } from "@/lib/engine";
import type { PlanItem } from "./plan";

export interface TodaySuggestion {
  weightG: number | null;
  reps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  reason: Reason;
  /** سبب إضافي إذا خُفِّف الوزن بسبب الجاهزية. */
  readinessApplied: boolean;
  action: ProgressionSuggestion["action"];
}

type LastSet = Pick<SetLog, "weightG" | "reps" | "rir" | "kind" | "durationSec" | "distanceM" | "deletedAt">;

/** اقتراح أول مجموعة اليوم من آخر جلسة قابلة للمقارنة. */
export function suggestToday(input: {
  item: Pick<PlanItem, "target" | "rir" | "sets" | "plannedSets">;
  loadType: LoadType;
  lastSets: readonly LastSet[] | null;
  loadFactor?: number;
  settings?: LoadSettings;
}): TodaySuggestion {
  const { item, loadType, lastSets } = input;
  const s = suggestProgression({
    loadType,
    target: item.target,
    ...(item.rir !== undefined ? { targetRir: item.rir } : {}),
    plannedSets: item.plannedSets,
    lastSets,
    ...(input.settings ? { settings: input.settings } : {}),
  });
  let weightG = s.weightG;
  let readinessApplied = false;
  const factor = input.loadFactor ?? 1;
  if (weightG !== null && weightG > 0 && factor < 1 && loadType !== "assisted") {
    const reduced = roundToAchievable(weightG * factor, loadType, input.settings ?? {}, "down");
    if (reduced < weightG) {
      weightG = reduced;
      readinessApplied = true;
    }
  }
  return {
    weightG,
    reps: s.aimReps ?? (item.target.kind === "reps" ? item.target.min : null),
    durationSec: s.durationSec ?? (item.target.kind === "time" ? item.target.seconds : null),
    distanceM: s.distanceM ?? (item.target.kind === "distance" ? item.target.meters : null),
    reason: s.reason,
    readinessApplied,
    action: s.action,
  };
}

/** اقتراح المجموعة التالية داخل الجلسة من المجموعة التي انتهت للتو. */
export function suggestAfterSet(input: {
  item: Pick<PlanItem, "target" | "rir">;
  loadType: LoadType;
  prev: Pick<SetLog, "weightG" | "reps" | "rir">;
  settings?: LoadSettings;
}): NextSetSuggestion {
  return suggestNextSet({
    loadType: input.loadType,
    target: input.item.target,
    ...(input.item.rir !== undefined ? { targetRir: input.item.rir } : {}),
    prev: input.prev,
    ...(input.settings ? { settings: input.settings } : {}),
  });
}
