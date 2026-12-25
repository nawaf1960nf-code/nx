import type { SetLog, Unit } from "@/lib/domain/types";
import { formatNumber, normalizeDigits, parseDecimal, type NumberFormatOptions } from "./digits";

/** تعريف الرطل الدولي بالضبط: 1 lb = 0.45359237 kg. */
export const GRAMS_PER_LB = 453.59237;
export const GRAMS_PER_KG = 1000;

/** أكبر وزن نقبله كإدخال أصلًا (طن واحد). أي شي فوقه خطأ كتابة. */
export const MAX_WEIGHT_G = 1_000_000;

/** يحوّل قيمة بوحدتها إلى جرام صحيح (هكذا تُخزَّن كل الأوزان). */
export function toGrams(value: number, unit: Unit): number {
  if (!Number.isFinite(value)) throw new RangeError("weight must be a finite number");
  return Math.round(value * (unit === "kg" ? GRAMS_PER_KG : GRAMS_PER_LB));
}

/** القيمة الدقيقة بدون تقريب. للعرض استخدم displayValue. */
export function fromGrams(grams: number, unit: Unit): number {
  return grams / (unit === "kg" ? GRAMS_PER_KG : GRAMS_PER_LB);
}

/** خطوة تقريب العرض: الكيلو لأقرب 0.25 (أو 0.5 باختيار المستخدم)، والرطل لأقرب 0.5. */
export const DISPLAY_STEP: Record<Unit, number> = { kg: 0.25, lb: 0.5 };

export function roundToStep(value: number, step: number): number {
  if (!(step > 0)) throw new RangeError("step must be positive");
  // +1e-9 حتى لا يسقط 0.125/0.25 = 0.49999999 تحت النصف بسبب الكسور الثنائية.
  const rounded = Math.round(value / step + 1e-9) * step;
  return Math.round(rounded * 1000) / 1000;
}

/** القيمة المعروضة بعد التحويل والتقريب. */
export function displayValue(grams: number, unit: Unit, step: number = DISPLAY_STEP[unit]): number {
  return roundToStep(fromGrams(grams, unit), step);
}

export interface WeightFormatOptions extends NumberFormatOptions {
  step?: number;
  /** يضيف اسم الوحدة. الافتراضي false. */
  withUnit?: boolean;
  locale?: "ar" | "en";
}

export const UNIT_LABEL: Record<Unit, { ar: string; en: string }> = {
  kg: { ar: "كجم", en: "kg" },
  lb: { ar: "رطل", en: "lb" },
};

export function formatWeight(grams: number, unit: Unit, opts: WeightFormatOptions = {}): string {
  const text = formatNumber(displayValue(grams, unit, opts.step), opts);
  return opts.withUnit ? `${text} ${UNIT_LABEL[unit][opts.locale ?? "ar"]}` : text;
}

/**
 * وزن مجموعة مسجلة: إذا المستخدم كتبها بنفس وحدة العرض نعرض ما كتبه بالحرف
 * (حتى لو 82.3)، وإلا نحوّل ونقرّب.
 */
export function formatSetWeight(
  set: Pick<SetLog, "weightG" | "enteredValue" | "enteredUnit">,
  unit: Unit,
  opts: WeightFormatOptions = {},
): string | null {
  if (set.weightG === null) return null;
  if (set.enteredUnit === unit && set.enteredValue !== null) {
    const text = formatNumber(set.enteredValue, { ...opts, maxDecimals: opts.maxDecimals ?? 3 });
    return opts.withUnit ? `${text} ${UNIT_LABEL[unit][opts.locale ?? "ar"]}` : text;
  }
  return formatWeight(set.weightG, unit, opts);
}

export interface ParsedWeight {
  grams: number;
  /** القيمة كما كُتبت (تُحفظ في enteredValue). */
  value: number;
  unit: Unit;
}

const UNIT_SUFFIXES: { re: RegExp; unit: Unit }[] = [
  { re: /(kgs?|kilos?|كجم|كغم|كغ|كيلوجرام|كيلوغرام|كيلو|ك)$/i, unit: "kg" },
  { re: /(lbs?|pounds?|رطل|باوند|ارطال|أرطال)$/i, unit: "lb" },
];

/**
 * يقرأ ما كتبه المستخدم في خانة الوزن: "٨٢٫٥" أو "82,5" أو "185 lb" أو "٦٠ كجم".
 * يرجع null إذا النص ليس وزنًا صالحًا (سالب، نص، أو فوق طن).
 */
export function parseWeightInput(raw: string, defaultUnit: Unit): ParsedWeight | null {
  if (typeof raw !== "string") return null;
  let text = normalizeDigits(raw).trim();
  let unit = defaultUnit;
  for (const { re, unit: u } of UNIT_SUFFIXES) {
    if (re.test(text)) {
      unit = u;
      text = text.replace(re, "").trim();
      break;
    }
  }
  const value = parseDecimal(text);
  if (value === null || value < 0) return null;
  const grams = toGrams(value, unit);
  if (grams > MAX_WEIGHT_G) return null;
  return { grams, value, unit };
}
