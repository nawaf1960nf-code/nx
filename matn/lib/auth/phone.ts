/**
 * رقم الجوال السعودي → صيغة E.164 الموحدة `+9665XXXXXXXX`.
 * يقبل: 05XXXXXXXX، 5XXXXXXXX، 9665…، +9665…، 009665…، بأرقام عربية أو فارسية، ومع مسافات وشرطات وأقواس.
 */

const ARABIC_ZERO = 0x0660;
const PERSIAN_ZERO = 0x06f0;

/** يحوّل الأرقام العربية (٠-٩) والفارسية (۰-۹) إلى لاتينية. */
export function toLatinDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= ARABIC_ZERO && code <= ARABIC_ZERO + 9) out += String(code - ARABIC_ZERO);
    else if (code >= PERSIAN_ZERO && code <= PERSIAN_ZERO + 9) out += String(code - PERSIAN_ZERO);
    else out += ch;
  }
  return out;
}

export const SAUDI_MOBILE_E164 = /^\+9665[0-9]{8}$/;

/** يرجع الرقم بصيغة E.164 أو null إذا لم يكن جوالًا سعوديًا صالحًا. */
export function normalizeSaudiPhone(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const latin = toLatinDigits(input).trim();
  // علامة + مقبولة في البداية فقط، والفواصل المقبولة: مسافة، شرطة، نقطة، أقواس، وعلامات الاتجاه غير المرئية.
  if (!/^\+?[0-9\s\-.()\u200e\u200f\u202a-\u202e\u2066-\u2069]+$/.test(latin)) return null;
  const plus = latin.startsWith("+");
  const digits = latin.replace(/[^0-9]/g, "");
  let national: string;
  if (plus) {
    if (!digits.startsWith("966")) return null;
    national = digits.slice(3);
  } else if (digits.startsWith("00966")) national = digits.slice(5);
  else if (digits.startsWith("966")) national = digits.slice(3);
  else if (digits.startsWith("05")) national = digits.slice(1);
  else national = digits;
  // بعد مفتاح الدولة يكتب بعض الناس الصفر: +966 05x…
  if (national.length === 10 && national.startsWith("05")) national = national.slice(1);
  return /^5[0-9]{8}$/.test(national) ? `+966${national}` : null;
}

/** للعرض: 05X XXX XXXX. */
export function formatSaudiPhone(e164: string): string {
  if (!SAUDI_MOBILE_E164.test(e164)) return e164;
  const n = `0${e164.slice(4)}`;
  return `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
}
