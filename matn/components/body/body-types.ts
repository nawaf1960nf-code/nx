import type { MuscleId, Sex } from "@/lib/domain/types";

export type BodySide = "front" | "back";

export interface BodyHighlight {
  primary: readonly MuscleId[];
  secondary: readonly MuscleId[];
}

/** ألوان المجسم. تُقرأ من رموز التصميم (متغيرات CSS) إن لم تُمرَّر. */
export interface BodyColors {
  idle: string;
  primary: string;
  secondary: string;
  selected: string;
  heat: string;
  /** العظام والرأس والأطراف غير القابلة للاختيار. */
  base: string;
  /** حدود الرسم الثنائي. */
  outline: string;
}

export interface BodyViewProps {
  sex: Sex;
  highlight?: BodyHighlight;
  selected?: readonly MuscleId[];
  onToggle?: (muscle: MuscleId) => void;
  /** 0..1 لكل عضلة (خريطة حمل الأسبوع). */
  heat?: Partial<Record<MuscleId, number>>;
  /** false = عرض فقط: بلا تدوير ولا اختيار. */
  interactive?: boolean;
}

export type MuscleState = "selected" | "primary" | "secondary" | "heat" | "idle";

export function muscleState(
  id: MuscleId,
  { highlight, selected, heat }: Pick<BodyViewProps, "highlight" | "selected" | "heat">,
): MuscleState {
  if (selected?.includes(id)) return "selected";
  if (highlight?.primary.includes(id)) return "primary";
  if (highlight?.secondary.includes(id)) return "secondary";
  if ((heat?.[id] ?? 0) > 0) return "heat";
  return "idle";
}
