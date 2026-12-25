/**
 * هل نعرض المجسم ثلاثي الأبعاد أم الرسم البديل؟
 * القرار المسبق بدون تحميل three: دعم WebGL2 وقدرة الجهاز. القياس الفعلي لسرعة الرسم يتم بعد التحميل في المشهد.
 */

export type BodyRenderMode = "3d" | "2d";
export type FallbackReason = "no-webgl" | "weak-device" | "save-data" | "load-error" | "context-lost" | "slow" | "forced";

interface NavigatorHints {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

let cached: { mode: BodyRenderMode; reason?: FallbackReason } | null = null;

export function detectBodyRenderMode(): { mode: BodyRenderMode; reason?: FallbackReason } {
  if (cached) return cached;
  cached = detect();
  return cached;
}

function detect(): { mode: BodyRenderMode; reason?: FallbackReason } {
  if (typeof window === "undefined") return { mode: "2d", reason: "no-webgl" };
  try {
    const canvas = document.createElement("canvas");
    // failIfMajorPerformanceCaveat لا نستخدمه: يرفض بعض الأجهزة السليمة؛ القياس الفعلي يحسم لاحقًا.
    const gl = canvas.getContext("webgl2");
    if (!gl) return { mode: "2d", reason: "no-webgl" };
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    return { mode: "2d", reason: "no-webgl" };
  }
  const hints = navigator as Navigator & NavigatorHints;
  // سفاري لا يعرّف deviceMemory ويثبّت hardwareConcurrency على قيمة صغيرة في آيفون، فلا نحكم عليه بهما:
  // في سفاري يحسم القياس الفعلي بعد التحميل. في كروم/أندرويد القيمتان موثوقتان.
  if (typeof hints.deviceMemory === "number") {
    if (hints.deviceMemory <= 2) return { mode: "2d", reason: "weak-device" };
    if (typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 2) return { mode: "2d", reason: "weak-device" };
  }
  if (hints.connection?.saveData) return { mode: "2d", reason: "save-data" };
  return { mode: "3d" };
}

/** الحد الذي نعتبر تحته الرسم بطيئًا (وسيط زمن الإطار بالمللي ثانية ≈ أقل من 22 إطار/ث). */
export const SLOW_FRAME_MS = 45;

const SLOW_KEY = "matn-body-slow";

/** نتذكر أن الجهاز بطيء حتى لا نعيد تحميل المجسم كل مرة ثم نتراجع. */
export function rememberSlowDevice(): void {
  try {
    window.sessionStorage.setItem(SLOW_KEY, "1");
  } catch {
    /* تخزين محجوب: نعيد القياس المرة القادمة */
  }
}

export function wasSlowDevice(): boolean {
  try {
    return window.sessionStorage.getItem(SLOW_KEY) === "1";
  } catch {
    return false;
  }
}
