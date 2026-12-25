/** توحيد النص العربي والإنجليزي قبل مطابقة النية. دالة صافية. */

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/**
 * - أحرف صغيرة، وأرقام عربية/فارسية → لاتينية.
 * - حذف التشكيل والتطويل.
 * - توحيد الهمزات: أ إ آ ٱ → ا، ؤ → و، ئ → ي.
 * - ة → ه، ى → ي.
 * - علامات الترقيم → مسافة، ومسافات متكررة → واحدة.
 */
export function normalizeText(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}.%]+/gu, " ")
    .replace(/\.(?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokens(normalized: string): string[] {
  return normalized.length ? normalized.split(" ") : [];
}
