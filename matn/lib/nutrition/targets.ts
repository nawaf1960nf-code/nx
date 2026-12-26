/**
 * أهداف التغذية اليومية. السعرات والبروتين من محرك المدرب (lib/engine/nutrition) بأرضياته،
 * وهنا فقط: تجميع المدخلات من ملف المستخدم، واشتقاق مستوى النشاط، وهدف الماء.
 * هدف الماء ليس في المحرك: قاعدة عامة تقريبية (30 مل لكل كيلو) موثقة هنا ولها اختبار.
 */
import type { Goal, Sex } from "@/lib/domain/types";
import { MAX_WEEKLY_LOSS_RATIO, calorieTarget, proteinTarget, type ActivityLevel, type CalorieTarget, type ProteinTarget } from "@/lib/engine";

export const NUTRITION_EXTRA_KEY = "nutrition";

export const ACTIVITY_LEVELS: readonly ActivityLevel[] = ["sedentary", "light", "moderate", "active", "very_active"];

/** سرعات النزول المتاحة (نسبة من الوزن أسبوعيًا). السقف هو سقف المحرك 1%. */
export const LOSS_PACES = [0.0025, 0.005, 0.0075, MAX_WEEKLY_LOSS_RATIO] as const;

/**
 * مستوى النشاط من عدد أيام التمرين، بافتراض عمل مكتبي:
 * 0–1 خامل، 2–3 خفيف، 4–5 متوسط، 6+ نشيط. المستخدم يقدر يغيّره.
 */
export function activityFromDays(daysPerWeek: number | null): ActivityLevel {
  const d = daysPerWeek ?? 0;
  if (d <= 1) return "sedentary";
  if (d <= 3) return "light";
  if (d <= 5) return "moderate";
  return "active";
}

export const WATER_ML_PER_KG = 30;
export const WATER_MIN_ML = 1500;
export const WATER_MAX_ML = 4000;
export const WATER_STEP_ML = 250;

/** الماء: 30 مل لكل كيلو، مقرّب لأقرب 250 مل، بين 1500 و4000. إرشاد عام لا رقم طبي. */
export function waterTargetMl(weightKg: number): number {
  const raw = Math.round((weightKg * WATER_ML_PER_KG) / WATER_STEP_ML) * WATER_STEP_ML;
  return Math.min(WATER_MAX_ML, Math.max(WATER_MIN_ML, raw));
}

export interface NutritionPrefs {
  activity: ActivityLevel | null;
  /** سرعة النزول المختارة؛ null = افتراضي المحرك. */
  pace: number | null;
  /** هدف ماء كتبه المستخدم (مل)؛ null = المحسوب. */
  waterGoalMl: number | null;
  favourites: Favourite[];
}

export interface Favourite {
  id: string;
  label: string;
  proteinG: number;
  kcal: number;
}

export const DEFAULT_PREFS: NutritionPrefs = { activity: null, pace: null, waterGoalMl: null, favourites: [] };

export const FAVOURITE_LIMIT = 12;
export const FAVOURITE_LABEL_MAX = 30;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function readPrefs(extra: Record<string, unknown> | undefined): NutritionPrefs {
  const raw = extra?.[NUTRITION_EXTRA_KEY];
  if (!isObj(raw)) return DEFAULT_PREFS;
  const favourites: Favourite[] = [];
  if (Array.isArray(raw.favourites)) {
    for (const f of raw.favourites) {
      if (!isObj(f) || typeof f.id !== "string" || typeof f.label !== "string") continue;
      const proteinG = typeof f.proteinG === "number" && f.proteinG >= 0 ? f.proteinG : 0;
      const kcal = typeof f.kcal === "number" && f.kcal >= 0 ? f.kcal : 0;
      if (proteinG === 0 && kcal === 0) continue;
      favourites.push({ id: f.id, label: f.label.slice(0, FAVOURITE_LABEL_MAX), proteinG, kcal });
    }
  }
  return {
    activity: ACTIVITY_LEVELS.includes(raw.activity as ActivityLevel) ? (raw.activity as ActivityLevel) : null,
    pace: typeof raw.pace === "number" && (LOSS_PACES as readonly number[]).includes(raw.pace) ? raw.pace : null,
    waterGoalMl: typeof raw.waterGoalMl === "number" && raw.waterGoalMl >= 500 && raw.waterGoalMl <= 6000 ? raw.waterGoalMl : null,
    favourites: favourites.slice(0, FAVOURITE_LIMIT),
  };
}

export type MissingField = "sex" | "age" | "height" | "weight";

export interface TargetsInput {
  sex: Sex | null;
  age: number | null;
  heightCm: number | null;
  /** آخر وزن جسم مسجل (أو وزن الإعداد الأولي). */
  weightG: number | null;
  goal: Goal;
  daysPerWeek: number | null;
  pregnantOrBreastfeeding: boolean;
  prefs: NutritionPrefs;
}

export type Targets =
  | { ready: false; missing: MissingField[] }
  | {
      ready: true;
      weightKg: number;
      activity: ActivityLevel;
      activityDerived: boolean;
      calories: CalorieTarget;
      protein: ProteinTarget;
      waterMl: number;
      waterCustom: boolean;
      /** هل للهدف عجز سعرات (يظهر اختيار سرعة النزول). */
      losing: boolean;
    };

/** الأهداف كلها، أو قائمة ما ينقص لحسابها. لا رقم بلا مدخلاته. */
export function buildTargets(input: TargetsInput): Targets {
  const missing: MissingField[] = [];
  if (!input.sex) missing.push("sex");
  if (input.age === null) missing.push("age");
  if (input.heightCm === null) missing.push("height");
  if (input.weightG === null || !(input.weightG > 0)) missing.push("weight");
  if (missing.length > 0 || !input.sex || input.age === null || input.heightCm === null || input.weightG === null) return { ready: false, missing };

  const weightKg = input.weightG / 1000;
  const activity = input.prefs.activity ?? activityFromDays(input.daysPerWeek);
  const calories = calorieTarget({
    sex: input.sex,
    weightKg,
    heightCm: input.heightCm,
    age: input.age,
    activity,
    goal: input.goal,
    ...(input.prefs.pace !== null ? { weeklyLossRatio: input.prefs.pace } : {}),
    pregnantOrBreastfeeding: input.pregnantOrBreastfeeding,
  });
  return {
    ready: true,
    weightKg,
    activity,
    activityDerived: input.prefs.activity === null,
    calories,
    protein: proteinTarget(weightKg, input.goal),
    waterMl: input.prefs.waterGoalMl ?? waterTargetMl(weightKg),
    waterCustom: input.prefs.waterGoalMl !== null,
    losing: calories.dailyDeficit > 0 || calories.clampedByFloor,
  };
}
