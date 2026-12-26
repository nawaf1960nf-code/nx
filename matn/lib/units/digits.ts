/**
 * الأرقام: تحويل الأرقام العربية (٠-٩) والفارسية (۰-۹) إلى لاتينية، وقراءة الكسور
 * بكل الفواصل التي تطلعها لوحات مفاتيح الآيفون: "٫" و"," و".".
 */

const ARABIC_INDIC_ZERO = 0x0660; // ٠
const EASTERN_ZERO = 0x06f0; // ۰
const LATIN_ZERO = 0x30;

/** يحوّل أي رقم عربي/فارسي إلى لاتيني ويترك الباقي كما هو. */
export function normalizeDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    const cp = ch.codePointAt(0) as number;
    if (cp >= ARABIC_INDIC_ZERO && cp <= ARABIC_INDIC_ZERO + 9) {
      out += String.fromCharCode(LATIN_ZERO + (cp - ARABIC_INDIC_ZERO));
    } else if (cp >= EASTERN_ZERO && cp <= EASTERN_ZERO + 9) {
      out += String.fromCharCode(LATIN_ZERO + (cp - EASTERN_ZERO));
    } else {
      out += ch;
    }
  }
  return out;
}

/** يحوّل الأرقام اللاتينية إلى عربية (٠-٩) للعرض فقط. */
export function toArabicDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => String.fromCharCode(ARABIC_INDIC_ZERO + Number(d)));
}

// مسافات وعلامات اتجاه غير مرئية يلصقها النسخ واللصق.
const INVISIBLE = /[\s\u00a0\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;

/**
 * يقرأ رقمًا عشريًا موجبًا. يرجع null إذا النص ليس رقمًا.
 *
 * القاعدة: فاصل واحد (أيًا كان) = فاصلة عشرية، لأن الأوزان تُكتب "82,5" و"82.5" و"٨٢٫٥".
 * فاصلان من نوعين = الأخير عشري والباقي آلاف ("1,234.5"). تكرار نفس الفاصل = آلاف ("1,000,000").
 */
export function parseDecimal(raw: string): number | null {
  if (typeof raw !== "string") return null;
  let s = normalizeDigits(raw).replace(INVISIBLE, "");
  s = s.replace(/\u066c/g, ""); // ٬ فاصل الآلاف العربي
  s = s.replace(/\u066b/g, "."); // ٫ الفاصلة العشرية العربية
  s = s.replace(/\u060c/g, ","); // ، الفاصلة العربية تُكتب بالغلط مكان العشرية
  if (s === "" || !/^[0-9.,]+$/.test(s) || !/[0-9]/.test(s)) return null;

  const dots = (s.match(/\./g) ?? []).length;
  const commas = (s.match(/,/g) ?? []).length;
  let normalized: string;

  if (dots === 0 && commas === 0) {
    normalized = s;
  } else if (dots > 0 && commas > 0) {
    const lastDot = s.lastIndexOf(".");
    const lastComma = s.lastIndexOf(",");
    const decimalSep = lastDot > lastComma ? "." : ",";
    const thousandsSep = decimalSep === "." ? "," : ".";
    if ((decimalSep === "." ? dots : commas) !== 1) return null;
    const [intPart, fracPart] = s.split(decimalSep);
    normalized = `${intPart.split(thousandsSep).join("")}.${fracPart}`;
  } else {
    const sep = dots > 0 ? "." : ",";
    const count = dots + commas;
    if (count === 1) {
      normalized = s.replace(sep, ".");
    } else {
      const groups = s.split(sep);
      const valid = groups[0].length >= 1 && groups[0].length <= 3 && groups.slice(1).every((g) => g.length === 3);
      if (!valid) return null;
      normalized = groups.join("");
    }
  }

  if (normalized === "." || normalized === "") return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** عدد صحيح موجب (تكرارات، ثوانٍ). يرفض الكسور. */
export function parseInteger(raw: string): number | null {
  const value = parseDecimal(raw);
  if (value === null || !Number.isInteger(value)) return null;
  return value;
}

export interface NumberFormatOptions {
  /** أقصى عدد خانات عشرية (الأصفار الزائدة تُحذف). الافتراضي 2. */
  maxDecimals?: number;
  digits?: "latin" | "arab";
}

/** يعرض رقمًا بدون أصفار زائدة: 82.50 → "82.5"، وبالأرقام العربية "٨٢٫٥". */
export function formatNumber(value: number, opts: NumberFormatOptions = {}): string {
  const maxDecimals = opts.maxDecimals ?? 2;
  const fixed = value.toFixed(maxDecimals);
  const trimmed = fixed.includes(".") ? fixed.replace(/0+$/, "").replace(/\.$/, "") : fixed;
  const clean = trimmed === "-0" ? "0" : trimmed;
  if (opts.digits === "arab") return toArabicDigits(clean).replace(".", "\u066b");
  return clean;
}
