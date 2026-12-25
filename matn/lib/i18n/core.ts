/**
 * نواة ترجمة صغيرة بثلاث صيغ: عربي مذكر، عربي مؤنث، إنجليزي.
 * لماذا داخلية: مكتبات الترجمة لا تعالج تذكير/تأنيث المخاطَب مباشرة،
 * ونحتاج أن يعرّف كل مفتاح صيغتيه في نفس السطر (ابدأ / ابدئي).
 */

export const VOICES = ["ar-m", "ar-f", "en"] as const;
export type Voice = (typeof VOICES)[number];
export const DEFAULT_VOICE: Voice = "ar-m";

/** نص عربي له صيغة مذكر وصيغة مؤنث. */
export interface Gendered {
  readonly m: string;
  readonly f: string;
}

export interface Entry {
  readonly ar: string | Gendered;
  readonly en: string;
}

export type Dict = Readonly<Record<string, Entry>>;
export type Vars = Readonly<Record<string, string | number>>;

/** مساعد الصيغتين: g("ابدأ", "ابدئي"). */
export function g(m: string, f: string): Gendered {
  return { m, f };
}

/** يحافظ على مفاتيح القاموس كأنواع حرفية ويتحقق من شكل كل مدخل. */
export function defineMessages<const T extends Dict>(messages: T): T {
  return messages;
}

export function isVoice(value: unknown): value is Voice {
  return typeof value === "string" && (VOICES as readonly string[]).includes(value);
}

export function localeOf(voice: Voice): "ar" | "en" {
  return voice === "en" ? "en" : "ar";
}

export function dirOf(voice: Voice): "rtl" | "ltr" {
  return voice === "en" ? "ltr" : "rtl";
}

/* عزل اتجاهي: يمنع رقمًا أو اسمًا إنجليزيًا من قلب ترتيب الجملة العربية. */
const FSI = "\u2068";
const PDI = "\u2069";

/** يعزل قيمة داخل نص عادي (حيث لا يمكن استخدام <bdi>، مثل aria-label). */
export function isolate(value: string): string {
  return `${FSI}${value}${PDI}`;
}

const NUMBER_FORMATTERS = new Map<string, Intl.NumberFormat>();

export interface NumberOptions {
  /** أقصى عدد خانات عشرية (الافتراضي 2). */
  maxFraction?: number;
  /** أقل عدد خانات عشرية (الافتراضي 0). */
  minFraction?: number;
  /** فواصل الآلاف (الافتراضي بدون، حتى لا تلتبس مع الفاصلة العشرية). */
  grouping?: boolean;
  /** إظهار إشارة + للموجب (للفروقات). */
  signed?: boolean;
}

/**
 * الأرقام دائمًا غربية (0-9) بنقطة عشرية في كل الصيغ، حتى تتطابق مع ما
 * يكتبه المستخدم على لوحة الأرقام ومع أرقام أقراص الحديد في النادي.
 */
export function formatNumber(value: number, options: NumberOptions = {}): string {
  if (!Number.isFinite(value)) return "–";
  const { maxFraction = 2, minFraction = 0, grouping = false, signed = false } = options;
  const key = `${maxFraction}|${minFraction}|${grouping}|${signed}`;
  let formatter = NUMBER_FORMATTERS.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: maxFraction,
      minimumFractionDigits: Math.min(minFraction, maxFraction),
      useGrouping: grouping,
      signDisplay: signed ? "exceptZero" : "auto",
      numberingSystem: "latn",
    });
    NUMBER_FORMATTERS.set(key, formatter);
  }
  // ناقص حقيقي (U+2212) يرسمه خط العرض أعرض وأوضح من الشرطة.
  return formatter.format(value).replace("-", "\u2212");
}

const PLACEHOLDER = /\{(\w+)\}/g;

function interpolate(template: string, vars: Vars | undefined): string {
  if (!vars) return template;
  return template.replace(PLACEHOLDER, (match, name: string) => {
    const value = vars[name];
    if (value === undefined) return match;
    return isolate(typeof value === "number" ? formatNumber(value) : value);
  });
}

function pick(entry: Entry, voice: Voice): string {
  if (voice === "en") return entry.en;
  if (typeof entry.ar === "string") return entry.ar;
  return voice === "ar-f" ? entry.ar.f : entry.ar.m;
}

/** ترجمة مفتاح بصيغة محددة. مفتاح غير موجود يرجع المفتاح نفسه (يظهر في الاختبار). */
export function translate<D extends Dict>(dict: D, voice: Voice, key: keyof D & string, vars?: Vars): string {
  const entry = dict[key];
  if (!entry) return key;
  return interpolate(pick(entry, voice), vars);
}

const PLURAL_RULES = { ar: new Intl.PluralRules("ar"), en: new Intl.PluralRules("en") };

export type PluralCategory = Intl.LDMLPluralRule;

/** فئة الجمع حسب CLDR (العربية: zero/one/two/few/many/other). */
export function pluralCategory(voice: Voice, count: number): PluralCategory {
  return PLURAL_RULES[localeOf(voice)].select(count);
}

/**
 * ترجمة معدودة: يبحث عن `${base}.${category}` ثم `${base}.other`.
 * المتغير {n} يُملأ بالعدد تلقائيًا.
 */
export function translateCount<D extends Dict>(
  dict: D,
  voice: Voice,
  base: string,
  count: number,
  vars?: Vars,
): string {
  const exact = `${base}.${pluralCategory(voice, count)}`;
  const key = exact in dict ? exact : `${base}.other`;
  return translate(dict, voice, key as keyof D & string, { n: count, ...vars });
}

const DATE_LOCALE: Record<Voice, string> = {
  "ar-m": "ar-SA-u-ca-gregory-nu-latn",
  "ar-f": "ar-SA-u-ca-gregory-nu-latn",
  en: "en-GB",
};

/** تاريخ ميلادي بأرقام غربية. مرّر timeZone عند العرض من السيرفر لتفادي اختلاف الترطيب. */
export function formatDate(date: Date, voice: Voice, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(DATE_LOCALE[voice], options).format(date);
}
