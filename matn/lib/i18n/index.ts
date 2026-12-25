import {
  DEFAULT_VOICE,
  dirOf,
  formatDate,
  formatNumber,
  localeOf,
  translate,
  translateCount,
  type NumberOptions,
  type Vars,
  type Voice,
} from "./core";
import { messages, type MessageKey } from "./messages";

export * from "./core";
export { messages, type MessageKey } from "./messages";

/** قواعد المعدودات المتاحة: المفاتيح التي تنتهي بـ .other. */
export type CountKey = {
  [K in MessageKey]: K extends `${infer Base}.other` ? Base : never;
}[MessageKey];

export interface Translator {
  voice: Voice;
  locale: "ar" | "en";
  dir: "rtl" | "ltr";
  /** ترجمة مفتاح. المتغيرات تُعزل اتجاهيًا والأرقام تُنسّق غربية. */
  t: (key: MessageKey, vars?: Vars) => string;
  /** ترجمة معدودة حسب قواعد الجمع: tn("count.sets", 3) → «3 مجموعات». */
  tn: (base: CountKey, count: number, vars?: Vars) => string;
  num: (value: number, options?: NumberOptions) => string;
  date: (value: Date, options: Intl.DateTimeFormatOptions) => string;
  /** يختار النص المناسب من محتوى ثنائي اللغة (أسماء التمارين والبرامج). */
  pick: (text: { ar: string; en: string }) => string;
}

const CACHE = new Map<Voice, Translator>();

/** مترجم لصيغة محددة. صالح في السيرفر والمتصفح (دالة صافية). */
export function getTranslator(voice: Voice = DEFAULT_VOICE): Translator {
  let translator = CACHE.get(voice);
  if (!translator) {
    const locale = localeOf(voice);
    translator = {
      voice,
      locale,
      dir: dirOf(voice),
      t: (key, vars) => translate(messages, voice, key, vars),
      tn: (base, count, vars) => translateCount(messages, voice, base, count, vars),
      num: formatNumber,
      date: (value, options) => formatDate(value, voice, options),
      pick: (text) => text[locale],
    };
    CACHE.set(voice, translator);
  }
  return translator;
}

/** اختصار: t(key, vars) بالصيغة الافتراضية (عربي مذكر). */
export function t(key: MessageKey, vars?: Vars): string {
  return getTranslator(DEFAULT_VOICE).t(key, vars);
}
