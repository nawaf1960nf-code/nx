/**
 * أنواع دخل/خرج محرك المدرب. الأنواع الأساسية تبقى في lib/domain/types.ts.
 * كل اقتراح يرجع نتيجة مقروءة آليًا + سبب (مفتاح ترجمة + متغيرات).
 */
import type { Exercise, SetLog } from "@/lib/domain/types";
import type { ReasonKey } from "./reasons";

/**
 * متغيرات السبب. اصطلاح: أي متغير ينتهي اسمه بـ W قيمته وزن بالجرام،
 * والواجهة تعرضه بوحدة المستخدم (انظر formatReason).
 */
export type ReasonVars = Record<string, string | number>;

export interface Reason {
  key: ReasonKey;
  vars?: ReasonVars;
}

/** ما يحتاجه المحرك من التمرين (بدون نصوص ولا وسائط). */
export type ExerciseInfo = Pick<
  Exercise,
  "id" | "category" | "primary" | "secondary" | "equipment" | "loadType" | "level" | "places" | "stressedJoints"
> &
  Partial<Pick<Exercise, "alternativeIds" | "easierId" | "harderId" | "popularity" | "unilateral">>;

/** إعدادات الحمل لتمرين/جهاز معيّن، يعدّلها المستخدم. */
export interface LoadSettings {
  /** قفزة ثابتة بالجرام (تتجاوز الافتراضي). */
  incrementG?: number;
  /** المستخدم عنده أوزان صغيرة (0.5/1.25) فيُقترح أصغر قفزة. */
  microLoading?: boolean;
  /** قائمة الأوزان المتاحة فعلًا (مثلًا درجات عمود الجهاز أو رف الدمبل). */
  availableG?: number[];
  minG?: number;
  maxG?: number;
}

/** مجموعة منفَّذة كما يحتاجها المحرك (جزء من SetLog). */
export type SetInput = Pick<SetLog, "weightG" | "reps" | "rir"> &
  Partial<Pick<SetLog, "kind" | "durationSec" | "distanceM" | "deletedAt">>;

export type Trend = "up" | "flat" | "down";
