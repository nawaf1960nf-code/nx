/**
 * إجابات أسئلة البداية. تُحفظ داخل UserSettings.extra تحت مفتاح "onboarding" (عبر lib/db)،
 * والجنس والوحدة في حقلي UserSettings.sex و unit. خاصة بالمستخدم ولا تُطبع في السجل.
 */
import type { EquipmentId, ISODateTime, Joint, Level, Sex } from "@/lib/domain/types";

export const ONBOARDING_EXTRA_KEY = "onboarding";

export const ONBOARDING_GOALS = ["fat_loss", "muscle", "lean", "general", "strength"] as const;
export type OnboardingGoal = (typeof ONBOARDING_GOALS)[number];

export const EXPERIENCE_OPTIONS = ["beginner", "intermediate", "advanced", "unsure"] as const;
export type ExperienceAnswer = (typeof EXPERIENCE_OPTIONS)[number];

export const PLACE_OPTIONS = ["gym", "home_dumbbell", "home_bodyweight"] as const;
export type PlaceAnswer = (typeof PLACE_OPTIONS)[number];

/** معدات البيت التي نسأل عنها (الدمبل مفترض في خيار «بيت بدمبل»). */
export const HOME_EXTRAS = ["band", "bench", "pullup_bar", "kettlebell"] as const satisfies readonly EquipmentId[];
export type HomeExtra = (typeof HOME_EXTRAS)[number];

export const INJURY_JOINTS = ["shoulder", "elbow", "wrist", "lower_back", "hip", "knee", "ankle", "neck"] as const satisfies readonly Joint[];

export const WOMENS_HEALTH_OPTIONS = ["none", "pregnant", "postpartum", "skip"] as const;
export type WomensHealthAnswer = (typeof WOMENS_HEALTH_OPTIONS)[number];

export const DAYS_OPTIONS = [2, 3, 4, 5, 6] as const;
export const MINUTES_OPTIONS = [30, 45, 60, 75, 90] as const;

export const STEP_IDS = [
  "sex",
  "name",
  "age",
  "height",
  "weight",
  "goal",
  "experience",
  "days",
  "minutes",
  "place",
  "equipment",
  "injuries",
  "health",
  "result",
] as const;
export type StepId = (typeof STEP_IDS)[number];

export type OnboardingStatus = "draft" | "done" | "skipped";

export interface OnboardingProfile {
  status: OnboardingStatus;
  /** آخر شاشة وصلها المستخدم، للإكمال لاحقًا. */
  step: StepId;
  sex: Sex | null;
  name: string;
  birthYear: number | null;
  heightCm: number | null;
  weightG: number | null;
  goal: OnboardingGoal | null;
  experience: ExperienceAnswer | null;
  daysPerWeek: number | null;
  sessionMinutes: number | null;
  place: PlaceAnswer | null;
  /** إضافات البيت المتوفرة. */
  homeExtras: HomeExtra[];
  /** null = لم يُجب بعد؛ [] = لا شيء. */
  injuries: Joint[] | null;
  womensHealth: WomensHealthAnswer | null;
  /** المستخدمة أكّدت أن عندها موافقة طبيبها. */
  doctorCleared: boolean;
  completedAt: ISODateTime | null;
}

export const LIMITS = {
  age: { min: 13, max: 90 },
  heightCm: { min: 120, max: 230 },
  weightKg: { min: 30, max: 300 },
  nameLength: 40,
} as const;

/** سن الرشد التدريبي: تحته بداية محافظة وتمرين بإشراف بالغ. */
export const ADULT_AGE = 18;

export const LEVELS_ORDER: readonly Level[] = ["beginner", "intermediate", "advanced"];
