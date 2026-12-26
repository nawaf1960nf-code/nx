import { nt } from "./text";

export const MAIN = nt("الأساسي", "Main lifts");
export const ACCESSORY = nt("المساعد", "Accessories");
export const CORE = nt("الجذع", "Core");
export const CONDITIONING = nt("اللياقة", "Conditioning");
export const CIRCUIT = nt("دائرة لياقة", "Conditioning circuit");

/** أسبوع يبدأ من يوم بداية المستخدم: اليوم الأول = أول خانة. */
export const WEEK_3: readonly (string | null)[] = ["a", null, "b", null, "c", null, null];
export const WEEK_4: readonly (string | null)[] = ["a", "b", null, "c", "d", null, null];
/** ثلاثة أيام أساسية ويوم رابع اختياري. */
export const WEEK_3_PLUS_1: readonly (string | null)[] = ["a", null, "b", null, "c", "d", null];
export const WEEK_6: readonly (string | null)[] = ["a", "b", "c", "d", "e", "f", null];
