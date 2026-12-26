/** قراءة الملف من الإعدادات بتسامح (أي قيمة غريبة تُهمل)، وترتيب الشاشات، وفحص المدخلات. */
import type { Joint, Sex } from "@/lib/domain/types";
import {
  DAYS_OPTIONS,
  EXPERIENCE_OPTIONS,
  HOME_EXTRAS,
  INJURY_JOINTS,
  LIMITS,
  MINUTES_OPTIONS,
  ONBOARDING_EXTRA_KEY,
  ONBOARDING_GOALS,
  PLACE_OPTIONS,
  STEP_IDS,
  WOMENS_HEALTH_OPTIONS,
  type HomeExtra,
  type OnboardingProfile,
  type StepId,
} from "./types";

export function emptyProfile(sex: Sex | null = null): OnboardingProfile {
  return {
    status: "draft",
    step: "sex",
    sex,
    name: "",
    birthYear: null,
    heightCm: null,
    weightG: null,
    goal: null,
    experience: null,
    daysPerWeek: null,
    sessionMinutes: null,
    place: null,
    homeExtras: [],
    injuries: null,
    womensHealth: null,
    doctorCleared: false,
    completedAt: null,
  };
}

function oneOf<T extends string | number>(value: unknown, options: readonly T[]): T | null {
  return options.includes(value as T) ? (value as T) : null;
}

function intIn(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** يقرأ ما حُفظ في settings.extra؛ يرجع null إذا لم يبدأ المستخدم الأسئلة أبدًا. */
export function readProfile(extra: Record<string, unknown> | undefined, sex: Sex | null = null): OnboardingProfile | null {
  const raw = extra?.[ONBOARDING_EXTRA_KEY];
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const base = emptyProfile(sex);
  const status = oneOf(r.status, ["draft", "done", "skipped"] as const) ?? "draft";
  const injuries = Array.isArray(r.injuries) ? (r.injuries.filter((j) => INJURY_JOINTS.includes(j as (typeof INJURY_JOINTS)[number])) as Joint[]) : null;
  return {
    ...base,
    status,
    step: oneOf(r.step, STEP_IDS) ?? "sex",
    sex: oneOf(r.sex, ["male", "female"] as const) ?? sex,
    name: typeof r.name === "string" ? r.name.slice(0, LIMITS.nameLength) : "",
    birthYear: intIn(r.birthYear, 1900, 2200),
    heightCm: intIn(r.heightCm, LIMITS.heightCm.min, LIMITS.heightCm.max),
    weightG: intIn(r.weightG, LIMITS.weightKg.min * 1000, LIMITS.weightKg.max * 1000),
    goal: oneOf(r.goal, ONBOARDING_GOALS),
    experience: oneOf(r.experience, EXPERIENCE_OPTIONS),
    daysPerWeek: oneOf(r.daysPerWeek, DAYS_OPTIONS),
    sessionMinutes: oneOf(r.sessionMinutes, MINUTES_OPTIONS),
    place: oneOf(r.place, PLACE_OPTIONS),
    homeExtras: Array.isArray(r.homeExtras) ? (r.homeExtras.filter((e) => HOME_EXTRAS.includes(e as HomeExtra)) as HomeExtra[]) : [],
    injuries,
    womensHealth: oneOf(r.womensHealth, WOMENS_HEALTH_OPTIONS),
    doctorCleared: r.doctorCleared === true,
    completedAt: typeof r.completedAt === "string" ? r.completedAt : null,
  };
}

/**
 * الشاشات بالترتيب لهذا المستخدم: المعدات لمن اختار البيت بدمبل فقط،
 * وسؤال الحمل والولادة للنساء فقط.
 */
export function stepsFor(profile: Pick<OnboardingProfile, "sex" | "place">): StepId[] {
  return STEP_IDS.filter((s) => {
    if (s === "equipment") return profile.place === "home_dumbbell";
    if (s === "health") return profile.sex === "female";
    return true;
  });
}

export function nextStep(profile: Pick<OnboardingProfile, "sex" | "place">, current: StepId): StepId {
  const steps = stepsFor(profile);
  const i = steps.indexOf(current);
  // شاشة لم تعد ضمن المسار (مثل المعدات بعد تغيير المكان): أول شاشة بعدها في الترتيب العام.
  if (i === -1) return steps.find((s) => STEP_IDS.indexOf(s) > STEP_IDS.indexOf(current)) ?? "result";
  return steps[Math.min(i + 1, steps.length - 1)];
}

export function prevStep(profile: Pick<OnboardingProfile, "sex" | "place">, current: StepId): StepId | null {
  const steps = stepsFor(profile);
  const i = steps.indexOf(current);
  if (i === -1) return [...steps].reverse().find((s) => STEP_IDS.indexOf(s) < STEP_IDS.indexOf(current)) ?? null;
  return i > 0 ? steps[i - 1] : null;
}

/** أسئلة لا بد منها حتى نقترح برنامجًا؛ الباقي يُتخطى. */
export const REQUIRED_STEPS: readonly StepId[] = ["sex", "goal", "experience", "days", "place"];

export function isAnswered(profile: OnboardingProfile, step: StepId): boolean {
  switch (step) {
    case "sex":
      return profile.sex !== null;
    case "name":
      return profile.name.trim().length > 0;
    case "age":
      return profile.birthYear !== null;
    case "height":
      return profile.heightCm !== null;
    case "weight":
      return profile.weightG !== null;
    case "goal":
      return profile.goal !== null;
    case "experience":
      return profile.experience !== null;
    case "days":
      return profile.daysPerWeek !== null;
    case "minutes":
      return profile.sessionMinutes !== null;
    case "place":
      return profile.place !== null;
    case "equipment":
      return true;
    case "injuries":
      return profile.injuries !== null;
    case "health":
      return profile.womensHealth !== null;
    case "result":
      return profile.status === "done";
  }
}

/** أول شاشة مطلوبة لم يُجب عنها، أو null إذا اكتملت. */
export function firstMissingRequired(profile: OnboardingProfile): StepId | null {
  return REQUIRED_STEPS.find((s) => !isAnswered(profile, s)) ?? null;
}

/** أين نكمل: الشاشة المحفوظة ما دامت ضمن المسار وكل المطلوب قبلها مُجاب. */
export function resumeStep(profile: OnboardingProfile): StepId {
  const steps = stepsFor(profile);
  const saved = steps.includes(profile.step) ? profile.step : nextStep(profile, profile.step);
  const missing = firstMissingRequired(profile);
  if (missing && steps.indexOf(missing) < steps.indexOf(saved)) return missing;
  return saved;
}

export type FieldError = "empty" | "invalid" | "too_low" | "too_high";
export type FieldResult = { ok: true; value: number } | { ok: false; error: FieldError };

function range(value: number | null, min: number, max: number): FieldResult {
  if (value === null || !Number.isFinite(value)) return { ok: false, error: "invalid" };
  if (value < min) return { ok: false, error: "too_low" };
  if (value > max) return { ok: false, error: "too_high" };
  return { ok: true, value };
}

/** العمر بالسنوات ← سنة الميلاد (نخزّن السنة حتى لا يشيخ الرقم). */
export function validateAge(age: number | null, nowYear: number): FieldResult {
  const r = range(age === null ? null : Math.round(age), LIMITS.age.min, LIMITS.age.max);
  return r.ok ? { ok: true, value: nowYear - r.value } : r;
}

export function validateHeightCm(cm: number | null): FieldResult {
  return range(cm === null ? null : Math.round(cm), LIMITS.heightCm.min, LIMITS.heightCm.max);
}

/** الوزن بالجرام (بعد التحويل من وحدة المستخدم). */
export function validateWeightG(weightG: number | null): FieldResult {
  return range(weightG === null ? null : Math.round(weightG), LIMITS.weightKg.min * 1000, LIMITS.weightKg.max * 1000);
}
