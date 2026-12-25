/**
 * كشف الثبات: تمرين ما تحسّن 3 أسابيع → تغيير واحد محدد فقط.
 * الثبات = أفضل مؤشر في الأسبوعين الأخيرين لا يتجاوز الأسبوع الأول من الثلاثة بأكثر من 1%.
 * (الهبوط الواضح له قاعدة أخرى في performance.ts.)
 * ترتيب الاختيار — الأقل تغييرًا أولًا:
 *   1. قفزات صغيرة (إن كان الوزن يسمح ولم تُفعَّل).
 *   2. إضافة مجموعة (إن كانت المجموعات ≤ 3 وحجم العضلة ليس مرتفعًا).
 *   3. تغيير مدى التكرارات.
 *   4. تبديل التمرين ببديل.
 * ما جُرّب من قبل يُتخطى، حتى لا نكرر نفس النصيحة.
 */
import type { LoadType, Target } from "@/lib/domain/types";
import { isWeighted, MICRO_STEPS_G, resolveIncrementG } from "./load";
import type { LoadSettings, Reason } from "./types";

export const PLATEAU_WEEKS = 3;
export const PLATEAU_TOLERANCE = 0.01;
export const PLATEAU_MAX_SETS_FOR_ADD = 3;

export type PlateauChangeKind = "micro_load" | "add_set" | "change_rep_range" | "swap_variation";

export type PlateauChange =
  | { kind: "micro_load"; incrementG: number }
  | { kind: "add_set"; sets: number }
  | { kind: "change_rep_range"; target: { kind: "reps"; min: number; max: number } }
  | { kind: "swap_variation"; exerciseId: string };

export interface PlateauInput {
  /** أفضل مؤشر أداء لكل أسبوع تدرّب فيه التمرين (نفس السياق)، من الأقدم للأحدث. */
  weeklyBest: readonly number[];
  loadType: LoadType;
  target: Target;
  sets: number;
  settings?: LoadSettings;
  /** حالة حجم العضلة الأساسية هذا الأسبوع. */
  muscleVolumeHigh?: boolean;
  /** بدائل متاحة للمستخدم (مفلترة حسب المعدات والإصابات). */
  alternativeIds?: readonly string[];
  /** تغييرات جُرّبت لهذا التمرين من قبل. */
  tried?: readonly PlateauChangeKind[];
}

export interface PlateauResult {
  plateau: boolean;
  /** تغيير واحد فقط، أو null إذا لا ثبات أو لم يبقَ ما يُقترح. */
  change: PlateauChange | null;
  reason: Reason | null;
}

export function isPlateau(weeklyBest: readonly number[]): boolean {
  if (weeklyBest.length < PLATEAU_WEEKS) return false;
  const [first, ...rest] = weeklyBest.slice(-PLATEAU_WEEKS);
  if (!(first > 0)) return false;
  return Math.max(...rest) <= first * (1 + PLATEAU_TOLERANCE);
}

/** مدى بديل: المدى الثقيل (حد أعلى ≤ 8) يتحول لأخف وأكثر تكرارًا، والباقي يتحول لأثقل. */
export function alternateRepRange(min: number, max: number): { min: number; max: number } {
  if (max <= 8) return { min: min + 3, max: max + 4 };
  const newMin = Math.max(3, min - 3);
  return { min: newMin, max: Math.max(newMin + 2, max - 4) };
}

export function detectPlateau(input: PlateauInput): PlateauResult {
  if (!isPlateau(input.weeklyBest)) return { plateau: false, change: null, reason: null };
  const tried = new Set(input.tried ?? []);
  const settings = input.settings ?? {};

  if (!tried.has("micro_load") && isWeighted(input.loadType) && input.loadType !== "assisted") {
    const micro = MICRO_STEPS_G[input.loadType];
    const current = resolveIncrementG(input.loadType, settings);
    const smallest = micro.length ? Math.min(...micro) : current;
    if (!settings.microLoading && !settings.availableG?.length && smallest < current) {
      return {
        plateau: true,
        change: { kind: "micro_load", incrementG: smallest },
        reason: { key: "plateau.micro_load", vars: { weeks: PLATEAU_WEEKS, deltaW: smallest } },
      };
    }
  }

  if (!tried.has("add_set") && input.sets <= PLATEAU_MAX_SETS_FOR_ADD && !input.muscleVolumeHigh) {
    return {
      plateau: true,
      change: { kind: "add_set", sets: input.sets + 1 },
      reason: { key: "plateau.add_set", vars: { weeks: PLATEAU_WEEKS, sets: input.sets + 1 } },
    };
  }

  if (!tried.has("change_rep_range") && input.target.kind === "reps") {
    const next = alternateRepRange(input.target.min, input.target.max);
    return {
      plateau: true,
      change: { kind: "change_rep_range", target: { kind: "reps", ...next } },
      reason: { key: "plateau.rep_range", vars: { weeks: PLATEAU_WEEKS, min: next.min, max: next.max } },
    };
  }

  if (!tried.has("swap_variation") && input.alternativeIds && input.alternativeIds.length > 0) {
    return {
      plateau: true,
      change: { kind: "swap_variation", exerciseId: input.alternativeIds[0] },
      reason: { key: "plateau.swap", vars: { weeks: PLATEAU_WEEKS, exerciseId: input.alternativeIds[0] } },
    };
  }

  return { plateau: true, change: null, reason: { key: "plateau.exhausted", vars: { weeks: PLATEAU_WEEKS } } };
}
