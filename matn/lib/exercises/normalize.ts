// توحيد النص للبحث: عربي (تشكيل، تطويل، همزات، تاء مربوطة، ألف مقصورة، أرقام) + إنجليزي.

const DIGIT_MAP: Record<string, string> = {};
"٠١٢٣٤٥٦٧٨٩".split("").forEach((d, i) => (DIGIT_MAP[d] = String(i)));
"۰۱۲۳۴۵۶۷۸۹".split("").forEach((d, i) => (DIGIT_MAP[d] = String(i)));

/** يحوّل النص لصيغة موحّدة للمطابقة. لا يُستخدم للعرض. */
export function normalizeSearchText(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "") // التشكيل والتطويل
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩۰-۹]/g, (d) => DIGIT_MAP[d] ?? d)
    .replace(/[^a-z0-9\u0621-\u064A]+/g, " ")
    .trim();
}

/** كلمات الاستعلام بعد التوحيد؛ «ال» التعريف تُزال من أول الكلمة الطويلة. */
export function searchTokens(query: string): string[] {
  const norm = normalizeSearchText(query);
  if (!norm) return [];
  return norm.split(" ").map((t) => (t.length > 4 && t.startsWith("ال") ? t.slice(2) : t));
}
