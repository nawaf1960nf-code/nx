// أنواع مشتقة من Exercise (مصدر الحقيقة: lib/domain/types.ts) — لا تعريف جديد لشكل السجل هنا.
import type { EquipmentId, Exercise, ExerciseCategory, Level, MuscleId, Place } from "@/lib/domain/types";

export type ExerciseMechanic = "compound" | "isolation";

/** مدخل الفهرس الخفيف: كل حقول Exercise عدا النصوص الطويلة، مع حقلين إضافيين من المستورد. */
export type ExerciseIndexEntry = Omit<Exercise, "steps" | "mistakes" | "breathing"> & {
  /** مركّب أو عزل؛ يُستخدم في الترتيب فقط (غير موجود في Exercise). */
  mechanic: ExerciseMechanic;
  /** معرف التمرين في free-exercise-db إن كان مأخوذًا منه. */
  sourceId?: string;
};

/** النصوص الطويلة لتمرين واحد، تُحمَّل عند فتح التمرين. */
export type ExerciseDetail = Pick<Exercise, "steps" | "mistakes" | "breathing">;
export type ExerciseDetailChunk = Record<string, ExerciseDetail>;

export interface ExerciseFilters {
  /** أي عضلة من القائمة (أساسية أو ثانوية). */
  muscles?: readonly MuscleId[];
  /** مع muscles: العضلات الأساسية فقط. */
  primaryOnly?: boolean;
  /** التمرين يستخدم أيًّا من هذه المعدات. */
  equipment?: readonly EquipmentId[];
  /** كل معدات التمرين متوفرة ضمن هذه القائمة (وزن الجسم متوفر دائمًا). */
  availableEquipment?: readonly EquipmentId[];
  level?: Level | readonly Level[];
  place?: Place;
  category?: ExerciseCategory | readonly ExerciseCategory[];
  /** ما اجتاز مراجعتي العضلات والنص فقط. */
  reviewedOnly?: boolean;
  limit?: number;
}

export interface OwnerProgramLink {
  alternativeId: string | null;
  barbellOptionId: string | null;
  alternativeLabelAr: string | null;
  barbellOptionLabelAr: string | null;
}
