/**
 * شاشة السلامة. المحرك لا يشخّص: فقط يوقف التمرين ويوجّه للطبيب أو الطوارئ.
 * - أعراض الخطر: ألم حاد، ألم صدر، دوخة، ضيق نفس غير طبيعي، إغماء.
 * - الحمل وما بعد الولادة: لا نبني برنامجًا قبل موافقة الطبيب.
 * - لا أدوية ولا هرمونات: المدرب لا يقترحها ولا يجيب عن جرعاتها.
 */
import type { Reason } from "./types";

export const RED_FLAGS = ["sharp_pain", "chest_pain", "dizziness", "abnormal_breathlessness", "fainting"] as const;
export type RedFlag = (typeof RED_FLAGS)[number];

export type SafetyAction = "continue" | "stop_see_doctor" | "emergency";

export interface SafetyScreenResult {
  action: SafetyAction;
  stopWorkout: boolean;
  /** سبب لكل عرض + التوجيه العام في أول القائمة. */
  reasons: Reason[];
}

/** الرقم يُمرَّر من الواجهة حسب البلد؛ الافتراضي الهلال الأحمر السعودي. */
export const DEFAULT_EMERGENCY_NUMBER = "997";

/**
 * أي عرض خطر → أوقف التمرين وراجع طبيب.
 * طوارئ فورًا إذا: العرض شديد، أو إغماء، أو ألم صدر مع أي عرض آخر.
 * ألم الصدر لوحده: توقف + طبيب، والنص يقول اتصل بالطوارئ إذا ما خف خلال دقائق.
 */
export function screenSymptoms(input: {
  symptoms: readonly RedFlag[];
  severe?: boolean;
  emergencyNumber?: string;
}): SafetyScreenResult {
  const symptoms = [...new Set(input.symptoms)].filter((s) => RED_FLAGS.includes(s));
  if (symptoms.length === 0) return { action: "continue", stopWorkout: false, reasons: [] };
  const number = input.emergencyNumber ?? DEFAULT_EMERGENCY_NUMBER;
  const emergency =
    input.severe === true ||
    symptoms.includes("fainting") ||
    (symptoms.includes("chest_pain") && symptoms.length > 1);
  const head: Reason = emergency
    ? { key: "safety.emergency", vars: { number } }
    : symptoms.includes("chest_pain")
      ? { key: "safety.chest_pain_stop", vars: { number } }
      : { key: "safety.stop_see_doctor" };
  const details: Reason[] = symptoms.map((s) => ({ key: `safety.symptom.${s}` as Reason["key"] }));
  return { action: emergency ? "emergency" : "stop_see_doctor", stopWorkout: true, reasons: [head, ...details] };
}

export interface ClearanceInput {
  pregnant?: boolean;
  /** أسابيع منذ الولادة، إن وُجدت. */
  postpartumWeeks?: number | null;
  /** حالة قلبية معروفة أو ألم صدر مع المجهود. */
  heartCondition?: boolean;
  /** المستخدم أكّد أن عنده موافقة طبيب. */
  doctorCleared?: boolean;
}

/** ما بعد الولادة يعتبر حتى 12 أسبوعًا (الفحص المعتاد عند 6 أسابيع، ونأخذ هامشًا). */
export const POSTPARTUM_WEEKS = 12;

export interface ClearanceResult {
  canBuildProgram: boolean;
  requiresDoctorClearance: boolean;
  cause: "none" | "pregnancy" | "postpartum" | "heart";
  reason: Reason;
}

export function programClearance(input: ClearanceInput): ClearanceResult {
  const postpartum =
    input.postpartumWeeks !== null && input.postpartumWeeks !== undefined && input.postpartumWeeks < POSTPARTUM_WEEKS;
  const cause: ClearanceResult["cause"] = input.pregnant ? "pregnancy" : postpartum ? "postpartum" : input.heartCondition ? "heart" : "none";
  if (cause === "none") {
    return { canBuildProgram: true, requiresDoctorClearance: false, cause, reason: { key: "clearance.ok" } };
  }
  if (input.doctorCleared) {
    return { canBuildProgram: true, requiresDoctorClearance: true, cause, reason: { key: "clearance.cleared" } };
  }
  return {
    canBuildProgram: false,
    requiresDoctorClearance: true,
    cause,
    reason: { key: `clearance.${cause}` as Reason["key"] },
  };
}

/** مواضيع ممنوعة على المدرب (والمحادثة تستخدم نفس القائمة). */
export const PROHIBITED_TOPICS = ["steroids", "hormones", "sarms", "prescription_drugs", "diuretics", "stimulant_abuse"] as const;
export type ProhibitedTopic = (typeof PROHIBITED_TOPICS)[number];

export function substancePolicy(): { allowed: false; reason: Reason } {
  return { allowed: false, reason: { key: "safety.no_substances" } };
}
