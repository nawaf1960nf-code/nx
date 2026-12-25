/** مستوى المستخدم من اختبار المستوى. النتيجة في settings.extra تحت "level"، والحساب من المحرك. */
import type { ISODate, Level } from "@/lib/domain/types";
import { conservativeStart } from "@/lib/engine";
import { effectiveLevel } from "@/lib/onboarding/safety";
import type { OnboardingProfile } from "@/lib/onboarding/types";

export const LEVEL_EXTRA_KEY = "level";

export interface StoredLevel {
  tested: Level;
  testedOn: ISODate;
  points: number;
  max: number;
}

const LEVELS: readonly Level[] = ["beginner", "intermediate", "advanced"];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function readLevel(extra: Record<string, unknown> | undefined): StoredLevel | null {
  const raw = extra?.[LEVEL_EXTRA_KEY];
  if (!isObj(raw) || !LEVELS.includes(raw.tested as Level) || typeof raw.testedOn !== "string") return null;
  return {
    tested: raw.tested as Level,
    testedOn: raw.testedOn,
    points: typeof raw.points === "number" ? raw.points : 0,
    max: typeof raw.max === "number" ? raw.max : 0,
  };
}

/**
 * المستوى المعتمد: قواعد السلامة أولًا (قاصر/حمل → مبتدئ)، ثم الأدنى بين المُعلن والمُختبَر (قاعدة المحرك).
 * بلا ملف إعداد: نتيجة الاختبار إن وُجدت. null = لا نعرف المستوى بعد.
 */
export function userLevel(profile: OnboardingProfile | null, stored: StoredLevel | null, nowYear: number): Level | null {
  if (!profile) return stored?.tested ?? null;
  // effectiveLevel يرجع مبتدئ قسرًا للقاصر والحامل/بعد الولادة حتى لو أعلن مستوى أعلى: لا يُتجاوز باختبار جيد.
  if (effectiveLevel({ ...profile, experience: "advanced" }, nowYear) === "beginner") return "beginner";
  const unsure = profile.experience === null || profile.experience === "unsure";
  if (!stored) return profile.experience === null ? null : effectiveLevel(profile, nowYear);
  // «مو متأكد» + اختبار: الاختبار هو المرجع. غير ذلك: الأدنى بين المُعلن والمُختبَر.
  if (unsure) return stored.tested;
  return conservativeStart(profile.experience as Level, stored.tested);
}
