/**
 * التدرج المزدوج (double progression) واقتراح المجموعة التالية.
 * 1) ارفع التكرارات داخل المدى بنفس الوزن.
 * 2) لما توصل الحد الأعلى في كل مجموعات العمل بأداء نظيف (RIR عند الهدف أو أعلى)
 *    زد أصغر قفزة متاحة وارجع لبداية المدى.
 * وزن البداية يأتي من جلسة التجربة الأولى، لا من جدول ثابت حسب الجنس.
 */
import type { LoadType, Target } from "@/lib/domain/types";
import { BIG_JUMP_RATIO, isWeighted, reduceLoad, resolveIncrementG, roundToAchievable, stepLoad } from "./load";
import { workSets } from "./history";
import type { LoadSettings, Reason, SetInput } from "./types";

export const DEFAULT_TARGET_RIR = 2;
/** زيادة هدف الوقت: 5 ث تحت الدقيقة، 10 ث فوقها، وسقف دقيقتين ثم ننتقل لنسخة أصعب. */
export const TIME_STEP_SEC = 5;
export const TIME_STEP_LONG_SEC = 10;
export const TIME_CAP_SEC = 120;
/** زيادة هدف المسافة 10%، مقرَّبة. */
export const DISTANCE_STEP_RATIO = 0.1;

export type ProgressionAction =
  | "trial"
  | "increase"
  | "add_reps"
  | "repeat"
  | "reduce"
  | "harder_variation"
  | "increase_time"
  | "increase_distance";

export interface ProgressionInput {
  loadType: LoadType;
  target: Target;
  /** RIR المستهدف؛ الافتراضي 2. */
  targetRir?: number;
  plannedSets: number;
  /** مجموعات آخر جلسة قابلة للمقارنة (نفس التمرين ونفس الجهاز)، أو null لأول مرة. */
  lastSets: readonly SetInput[] | null;
  settings?: LoadSettings;
}

export interface ProgressionSuggestion {
  action: ProgressionAction;
  weightG: number | null;
  /** مدى التكرارات المستهدف في الجلسة القادمة. */
  repTarget: { min: number; max: number } | null;
  /** الرقم المحدد الذي يحاول المستخدم الوصول له في كل مجموعة. */
  aimReps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  /** القفزة أكبر من 10% من الوزن الحالي. */
  bigJump: boolean;
  reason: Reason;
}

function base(action: ProgressionAction, reason: Reason, extra: Partial<ProgressionSuggestion> = {}): ProgressionSuggestion {
  return {
    action,
    weightG: null,
    repTarget: null,
    aimReps: null,
    durationSec: null,
    distanceM: null,
    bigJump: false,
    reason,
    ...extra,
  };
}

/** الوزن المرجعي للجلسة: الأكثر تكرارًا بين مجموعات العمل، وعند التعادل الأثقل. */
export function referenceWeightG(sets: readonly SetInput[]): number | null {
  const counts = new Map<number, number>();
  for (const s of sets) if (s.weightG !== null) counts.set(s.weightG, (counts.get(s.weightG) ?? 0) + 1);
  let best: number | null = null;
  let bestCount = 0;
  for (const [w, c] of counts) {
    if (c > bestCount || (c === bestCount && best !== null && w > best)) {
      best = w;
      bestCount = c;
    }
  }
  return best;
}

function isClean(sets: readonly SetInput[], targetRir: number): boolean {
  // RIR غير مسجل = لا دليل على أداء غير نظيف (موثق في docs/engine.md).
  return sets.every((s) => s.rir === null || s.rir >= targetRir);
}

function roundDistance(m: number): number {
  const step = m < 200 ? 5 : 50;
  return Math.max(step, Math.round(m / step) * step);
}

export function suggestProgression(input: ProgressionInput): ProgressionSuggestion {
  const { loadType, target, plannedSets } = input;
  const settings = input.settings ?? {};
  const targetRir = input.targetRir ?? DEFAULT_TARGET_RIR;
  const sets = input.lastSets ? workSets(input.lastSets) : [];
  const repTarget = target.kind === "reps" ? { min: target.min, max: target.max } : null;

  if (sets.length === 0) {
    return base("trial", { key: "progression.first_session", vars: { rir: targetRir } }, { repTarget });
  }

  if (target.kind === "time") {
    const done = sets.filter((s) => (s.durationSec ?? 0) > 0);
    const weightG = referenceWeightG(done);
    const hit = done.length >= plannedSets && done.every((s) => (s.durationSec ?? 0) >= target.seconds);
    if (hit && isClean(done, targetRir)) {
      if (target.seconds >= TIME_CAP_SEC) {
        return base("harder_variation", { key: "progression.time_cap", vars: { seconds: target.seconds } }, {
          weightG,
          durationSec: target.seconds,
        });
      }
      const step = target.seconds >= 60 ? TIME_STEP_LONG_SEC : TIME_STEP_SEC;
      const next = Math.min(TIME_CAP_SEC, target.seconds + step);
      return base("increase_time", { key: "progression.time_increase", vars: { step: next - target.seconds, seconds: next } }, {
        weightG,
        durationSec: next,
      });
    }
    return base("repeat", { key: "progression.time_hold", vars: { seconds: target.seconds } }, {
      weightG,
      durationSec: target.seconds,
    });
  }

  if (target.kind === "distance") {
    const done = sets.filter((s) => (s.distanceM ?? 0) > 0);
    const weightG = referenceWeightG(done);
    const hit = done.length >= plannedSets && done.every((s) => (s.distanceM ?? 0) >= target.meters);
    if (hit && isClean(done, targetRir)) {
      const next = Math.max(roundDistance(target.meters * (1 + DISTANCE_STEP_RATIO)), target.meters);
      return base("increase_distance", { key: "progression.distance_increase", vars: { meters: next } }, {
        weightG,
        distanceM: next,
      });
    }
    return base("repeat", { key: "progression.distance_hold", vars: { meters: target.meters } }, {
      weightG,
      distanceM: target.meters,
    });
  }

  const withReps = sets.filter((s) => s.reps !== null && s.reps > 0);
  if (withReps.length === 0) {
    return base("trial", { key: "progression.first_session", vars: { rir: targetRir } }, { repTarget });
  }

  if (target.kind === "amrap") {
    const best = Math.max(...withReps.map((s) => s.reps ?? 0));
    return base("add_reps", { key: "progression.amrap_beat", vars: { reps: best, aim: best + 1 } }, {
      weightG: referenceWeightG(withReps),
      aimReps: best + 1,
    });
  }

  const weighted = isWeighted(loadType);
  const refW = weighted ? referenceWeightG(withReps) : null;
  const ref = weighted && refW !== null ? withReps.filter((s) => s.weightG === refW) : withReps;
  const minDone = Math.min(...ref.map((s) => s.reps ?? 0));
  const complete = ref.length >= plannedSets;
  const hitTop = complete && minDone >= target.max;
  const clean = isClean(ref, targetRir);
  const currentW = weighted ? (refW ?? 0) : null;

  if (hitTop && clean) {
    if (!weighted || currentW === null) {
      return base("harder_variation", { key: "progression.bodyweight_top", vars: { max: target.max } }, {
        repTarget,
        aimReps: target.max,
      });
    }
    const next = stepLoad(currentW, loadType, "harder", settings);
    if (!next.changed) {
      const key = loadType === "assisted" ? "progression.assisted_done" : "progression.max_load";
      return base("harder_variation", { key, vars: { max: target.max } }, { weightG: currentW, repTarget, aimReps: target.max });
    }
    const delta = Math.abs(next.weightG - currentW);
    const bigJump = loadType !== "assisted" && currentW > 0 && delta / currentW > BIG_JUMP_RATIO;
    const key =
      loadType === "assisted"
        ? "progression.assisted_less"
        : loadType === "dumbbell_each"
          ? "progression.increase_dumbbell"
          : bigJump
            ? "progression.increase_big_jump"
            : "progression.increase";
    return base("increase", { key, vars: { deltaW: delta, weightW: next.weightG, min: target.min } }, {
      weightG: next.weightG,
      repTarget,
      aimReps: target.min,
      bigJump,
    });
  }

  if (hitTop && !clean) {
    return base("repeat", { key: "progression.top_not_clean", vars: { rir: targetRir, max: target.max } }, {
      weightG: currentW,
      repTarget,
      aimReps: target.max,
    });
  }

  const below = ref.filter((s) => (s.reps ?? 0) < target.min).length;
  if (below * 2 > ref.length) {
    if (weighted && currentW !== null) {
      const next = stepLoad(currentW, loadType, "easier", settings);
      if (next.changed) {
        const key = loadType === "assisted" ? "progression.assisted_more" : "progression.below_range";
        return base("reduce", { key, vars: { deltaW: Math.abs(currentW - next.weightG), weightW: next.weightG, min: target.min } }, {
          weightG: next.weightG,
          repTarget,
          aimReps: target.min,
        });
      }
    }
    return base("repeat", { key: "progression.below_range_no_load", vars: { min: target.min } }, {
      weightG: currentW,
      repTarget,
      aimReps: target.min,
    });
  }

  if (!complete) {
    return base("repeat", { key: "progression.finish_sets", vars: { sets: plannedSets, done: ref.length } }, {
      weightG: currentW,
      repTarget,
      aimReps: Math.min(target.max, Math.max(target.min, minDone)),
    });
  }

  const aim = Math.min(target.max, Math.max(target.min, minDone + 1));
  return base("add_reps", { key: "progression.add_reps", vars: { aim, max: target.max } }, {
    weightG: currentW,
    repTarget,
    aimReps: aim,
  });
}

/* ---------- وزن البداية من جلسة التجربة ---------- */

/** فوق هذا العدد من التكرارات الفعلية لا نحوّل بالمعادلة ونبقي وزن التجربة. */
export const TRIAL_MAX_EFFECTIVE_REPS = 15;

export interface TrialInput {
  loadType: LoadType;
  target: Target;
  targetRir?: number;
  trial: { weightG: number | null; reps: number | null; rir: number | null };
  settings?: LoadSettings;
}

export interface StartingWeight {
  weightG: number | null;
  reason: Reason;
}

/**
 * يحوّل مجموعة التجربة إلى وزن بداية يعطي «بداية المدى» عند RIR المستهدف:
 * التكرارات الفعلية = التكرارات + RIR. نسبة Epley بين عددي تكرارات (تحويل داخلي لا يُعرض كـ 1RM).
 * الوزن = وزن التجربة × (1 + فعلي التجربة ÷ 30) ÷ (1 + (حد أدنى + RIR الهدف) ÷ 30)، مقرَّب لأسفل.
 */
export function startingWeightFromTrial(input: TrialInput): StartingWeight {
  const { loadType, target, trial } = input;
  const settings = input.settings ?? {};
  const targetRir = input.targetRir ?? DEFAULT_TARGET_RIR;
  if (!isWeighted(loadType) || trial.weightG === null || trial.reps === null || trial.reps < 1) {
    return { weightG: null, reason: { key: "progression.first_session", vars: { rir: targetRir } } };
  }
  if (target.kind !== "reps" || loadType === "assisted") {
    return { weightG: trial.weightG, reason: { key: "progression.start_keep_trial" } };
  }
  const effTrial = trial.reps + (trial.rir ?? targetRir);
  const effTarget = target.min + targetRir;
  if (effTrial > TRIAL_MAX_EFFECTIVE_REPS || trial.weightG <= 0) {
    return { weightG: roundToAchievable(trial.weightG, loadType, settings, "down"), reason: { key: "progression.start_keep_trial" } };
  }
  const raw = (trial.weightG * (1 + effTrial / 30)) / (1 + effTarget / 30);
  const weightG = roundToAchievable(raw, loadType, settings, "down");
  return {
    weightG,
    reason: { key: "progression.start_from_trial", vars: { weightW: weightG, min: target.min, rir: targetRir } },
  };
}

/* ---------- اقتراح المجموعة التالية داخل الجلسة ---------- */

export const NEXT_SET_SMALL_DROP = 0.05;
export const NEXT_SET_BIG_DROP = 0.1;

export interface NextSetInput {
  loadType: LoadType;
  target: Target;
  targetRir?: number;
  prev: SetInput;
  settings?: LoadSettings;
}

export interface NextSetSuggestion {
  action: "keep" | "increase" | "reduce";
  weightG: number | null;
  repTarget: { min: number; max: number } | null;
  reason: Reason;
}

export function suggestNextSet(input: NextSetInput): NextSetSuggestion {
  const { loadType, target, prev } = input;
  const settings = input.settings ?? {};
  const targetRir = input.targetRir ?? DEFAULT_TARGET_RIR;
  const repTarget = target.kind === "reps" ? { min: target.min, max: target.max } : null;
  const keep = (key: Reason["key"], vars?: Reason["vars"]): NextSetSuggestion => ({
    action: "keep",
    weightG: prev.weightG,
    repTarget,
    reason: { key, vars },
  });

  if (target.kind !== "reps" || prev.reps === null) return keep("nextset.keep");
  const weighted = isWeighted(loadType) && prev.weightG !== null;

  if (prev.reps < target.min) {
    const deficit = target.min - prev.reps;
    if (weighted) {
      const fraction = deficit >= 3 ? NEXT_SET_BIG_DROP : NEXT_SET_SMALL_DROP;
      const next = reduceLoad(prev.weightG as number, fraction, loadType, settings);
      if (next.changed) {
        return {
          action: "reduce",
          weightG: next.weightG,
          repTarget,
          reason: { key: loadType === "assisted" ? "nextset.assist_more" : "nextset.below_min", vars: { weightW: next.weightG, min: target.min, reps: prev.reps } },
        };
      }
    }
    return keep("nextset.below_min_no_load", { min: target.min });
  }

  if (prev.rir !== null && prev.reps >= target.max && prev.rir >= targetRir + 2 && weighted) {
    const next = stepLoad(prev.weightG as number, loadType, "harder", settings);
    if (next.changed) {
      return {
        action: "increase",
        weightG: next.weightG,
        repTarget,
        reason: { key: loadType === "assisted" ? "nextset.assist_less" : "nextset.too_easy", vars: { weightW: next.weightG, rir: prev.rir } },
      };
    }
  }

  if (prev.rir !== null && prev.rir <= targetRir - 2 && prev.reps <= target.min + 1 && weighted) {
    const next = reduceLoad(prev.weightG as number, NEXT_SET_SMALL_DROP, loadType, settings);
    if (next.changed) {
      return {
        action: "reduce",
        weightG: next.weightG,
        repTarget,
        reason: { key: loadType === "assisted" ? "nextset.assist_more" : "nextset.too_hard", vars: { weightW: next.weightG, min: target.min, reps: prev.reps } },
      };
    }
  }

  return keep("nextset.keep", { min: target.min, max: target.max });
}

/** القفزة التي سيقترحها المحرك لهذا التمرين (تعرضها الواجهة في الإعدادات). */
export function incrementFor(loadType: LoadType, settings?: LoadSettings): number {
  return resolveIncrementG(loadType, settings);
}
