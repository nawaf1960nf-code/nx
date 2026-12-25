/**
 * قواعد السلامة في البداية. لا تشخيص ولا نصيحة طبية:
 * - الحمل وما بعد الولادة: قرار المحرك (programClearance)؛ لا برنامج قبل تأكيد موافقة الطبيب.
 * - تحت 18: المحرك ليس فيه قاعدة للتمرين (فقط nutrition.minor_no_deficit للسعرات)، فالقاعدة هنا:
 *   مستوى مبتدئ دائمًا، برامج مبتدئ فقط، وملاحظة التمرين بإشراف بالغ.
 * - حمل أو بعد ولادة مع موافقة الطبيب: مستوى مبتدئ أيضًا (أحوط خيار عندنا).
 */
import type { Level } from "@/lib/domain/types";
import { conservativeStart, programClearance, type ClearanceResult } from "@/lib/engine";
import { ADULT_AGE, type OnboardingProfile } from "./types";

export function ageOf(profile: Pick<OnboardingProfile, "birthYear">, nowYear: number): number | null {
  return profile.birthYear === null ? null : nowYear - profile.birthYear;
}

export function isMinor(profile: Pick<OnboardingProfile, "birthYear">, nowYear: number): boolean {
  const age = ageOf(profile, nowYear);
  return age !== null && age < ADULT_AGE;
}

/**
 * المستوى الذي نبني عليه: «مو متأكد» أو بلا إجابة = مبتدئ (بداية المحرك المحافظة)،
 * والقاصر مبتدئ مهما قال.
 */
export function effectiveLevel(
  profile: Pick<OnboardingProfile, "experience" | "birthYear"> & Partial<Pick<OnboardingProfile, "sex" | "womensHealth">>,
  nowYear: number,
): Level {
  if (isMinor(profile, nowYear)) return "beginner";
  // حمل أو بعد ولادة (حتى مع موافقة الطبيب): بداية مبتدئ.
  if (profile.sex === "female" && (profile.womensHealth === "pregnant" || profile.womensHealth === "postpartum")) return "beginner";
  const stated: Level = profile.experience === null || profile.experience === "unsure" ? "beginner" : profile.experience;
  // بلا اختبار مستوى بعد: المحرك يأخذ الأدنى بين المُعلن والمُختبَر، وهنا لا يوجد مُختبَر.
  return conservativeStart(stated, null);
}

/** أسابيع ما بعد الولادة غير معروفة عندنا: نعاملها كحديثة (0) حتى يطلب المحرك الموافقة. */
export function clearanceOf(profile: Pick<OnboardingProfile, "sex" | "womensHealth" | "doctorCleared">): ClearanceResult {
  const female = profile.sex === "female";
  return programClearance({
    pregnant: female && profile.womensHealth === "pregnant",
    postpartumWeeks: female && profile.womensHealth === "postpartum" ? 0 : null,
    doctorCleared: profile.doctorCleared,
  });
}

/** لا يبدأ أي برنامج (جاهز أو مبني) قبل موافقة الطبيب عند الحمل أو بعد الولادة. */
export function canStartProgram(profile: Pick<OnboardingProfile, "sex" | "womensHealth" | "doctorCleared"> | null): boolean {
  return profile === null || clearanceOf(profile).canBuildProgram;
}
