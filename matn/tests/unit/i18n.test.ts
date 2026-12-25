import { describe, expect, it } from "vitest";
import {
  VOICES,
  defineMessages,
  dirOf,
  formatDate,
  formatNumber,
  g,
  getTranslator,
  isVoice,
  isolate,
  localeOf,
  messages,
  pluralCategory,
  t,
  translate,
  translateCount,
} from "@/lib/i18n";
import { messageModules } from "@/lib/i18n/messages";

const FSI = "\u2068";
const PDI = "\u2069";
const ARABIC_INDIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/;

describe("الصيغ الثلاث", () => {
  it("يختار المذكر والمؤنث والإنجليزي من نفس المفتاح", () => {
    expect(getTranslator("ar-m").t("today.start")).toBe("ابدأ التمرين");
    expect(getTranslator("ar-f").t("today.start")).toBe("ابدئي التمرين");
    expect(getTranslator("en").t("today.start")).toBe("Start workout");
  });

  it("النص غير المجنَّس واحد للصيغتين العربيتين", () => {
    expect(getTranslator("ar-m").t("sync.local")).toBe("محفوظ على الجوال");
    expect(getTranslator("ar-f").t("sync.local")).toBe("محفوظ على الجوال");
  });

  it("t الافتراضية عربي مذكر", () => {
    expect(t("readiness.fatigue.1")).toBe("مرهق");
    expect(getTranslator("ar-f").t("readiness.fatigue.1")).toBe("مرهقة");
  });

  it("الاتجاه واللغة يتبعان الصيغة", () => {
    expect(dirOf("ar-m")).toBe("rtl");
    expect(dirOf("ar-f")).toBe("rtl");
    expect(dirOf("en")).toBe("ltr");
    expect(localeOf("ar-f")).toBe("ar");
    expect(getTranslator("en").dir).toBe("ltr");
  });

  it("isVoice يرفض القيم الغريبة", () => {
    expect(isVoice("ar-f")).toBe(true);
    expect(isVoice("fr")).toBe(false);
    expect(isVoice(null)).toBe(false);
  });

  it("مفتاح غير موجود يرجع المفتاح نفسه بدل الانهيار", () => {
    const dict = defineMessages({ a: { ar: "أ", en: "A" } });
    expect(translate(dict, "ar-m", "missing" as "a")).toBe("missing");
  });
});

describe("المتغيرات", () => {
  it("يعزل المتغير اتجاهيًا وينسّق الرقم", () => {
    expect(t("today.week", { week: 3, total: 16 })).toBe(`الأسبوع ${FSI}3${PDI} من ${FSI}16${PDI}`);
  });

  it("يعزل الاسم الإنجليزي داخل الجملة العربية", () => {
    expect(t("stepper.increase", { label: "Bench Press" })).toBe(`زيادة ${FSI}Bench Press${PDI}`);
    expect(isolate("x")).toBe(`${FSI}x${PDI}`);
  });

  it("متغير ناقص يبقى ظاهرًا ولا يُحذف بصمت", () => {
    expect(t("today.week", { week: 3 })).toContain("{total}");
  });

  it("g تبني صيغتين", () => {
    expect(g("ابدأ", "ابدئي")).toEqual({ m: "ابدأ", f: "ابدئي" });
  });
});

describe("الأرقام", () => {
  it("دائمًا أرقام غربية بنقطة عشرية", () => {
    expect(formatNumber(82.5)).toBe("82.5");
    expect(formatNumber(1234)).toBe("1234");
    expect(formatNumber(1234.5, { grouping: true })).toBe("1,234.5");
    expect(formatNumber(100)).toBe("100");
  });

  it("يقرّب إلى خانتين افتراضيًا ويحترم الحد الأدنى", () => {
    expect(formatNumber(2.4999)).toBe("2.5");
    expect(formatNumber(61.236)).toBe("61.24");
    expect(formatNumber(60, { minFraction: 1 })).toBe("60.0");
    expect(formatNumber(7.25, { maxFraction: 0 })).toBe("7");
  });

  it("الإشارة: ناقص حقيقي وموجب اختياري", () => {
    expect(formatNumber(-2.5)).toBe("\u22122.5");
    expect(formatNumber(2.5, { signed: true })).toBe("+2.5");
    expect(formatNumber(0, { signed: true })).toBe("0");
  });

  it("قيمة غير صالحة ترجع شرطة لا NaN", () => {
    expect(formatNumber(Number.NaN)).toBe("–");
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe("–");
  });

  it("لا أرقام هندية في أي صيغة", () => {
    for (const voice of VOICES) {
      const tr = getTranslator(voice);
      expect(tr.num(1234567.89)).not.toMatch(ARABIC_INDIC_DIGITS);
      expect(tr.tn("count.sets", 19)).not.toMatch(ARABIC_INDIC_DIGITS);
      expect(tr.date(new Date("2026-12-26T12:00:00Z"), { day: "numeric", month: "long", timeZone: "UTC" })).not.toMatch(
        ARABIC_INDIC_DIGITS,
      );
    }
  });
});

describe("المعدودات", () => {
  it("فئات الجمع العربية", () => {
    expect(pluralCategory("ar-m", 1)).toBe("one");
    expect(pluralCategory("ar-m", 2)).toBe("two");
    expect(pluralCategory("ar-m", 6)).toBe("few");
    expect(pluralCategory("ar-m", 19)).toBe("many");
    expect(pluralCategory("ar-m", 100)).toBe("other");
    expect(pluralCategory("en", 1)).toBe("one");
    expect(pluralCategory("en", 6)).toBe("other");
  });

  it("يختار الصيغة الصحيحة ويرجع إلى other", () => {
    const tr = getTranslator("ar-m");
    expect(tr.tn("count.exercises", 1)).toBe("تمرين واحد");
    expect(tr.tn("count.exercises", 2)).toBe("تمرينان");
    expect(tr.tn("count.exercises", 6)).toBe(`${FSI}6${PDI} تمارين`);
    expect(tr.tn("count.sets", 19)).toBe(`${FSI}19${PDI} مجموعة`);
    expect(tr.tn("count.minutes", 62)).toBe(`${FSI}62${PDI} دقيقة`);
    expect(getTranslator("en").tn("count.sets", 1)).toBe(`${FSI}1${PDI} set`);
    expect(getTranslator("en").tn("count.sets", 19)).toBe(`${FSI}19${PDI} sets`);
  });

  it("translateCount يعمل مع قاموس مستقل", () => {
    const dict = defineMessages({ "x.other": { ar: "{n} شي", en: "{n} things" } });
    expect(translateCount(dict, "en", "x", 4)).toBe(`${FSI}4${PDI} things`);
  });
});

describe("التاريخ", () => {
  it("ميلادي بالعربية والإنجليزية", () => {
    const date = new Date("2026-12-26T12:00:00Z");
    expect(formatDate(date, "ar-m", { weekday: "long", timeZone: "UTC" })).toBe("السبت");
    expect(formatDate(date, "ar-f", { month: "long", timeZone: "UTC" })).toBe("ديسمبر");
    expect(formatDate(date, "en", { weekday: "long", timeZone: "UTC" })).toBe("Saturday");
  });
});

describe("سلامة القاموس", () => {
  const entries = Object.entries(messages);

  it("كل مفتاح له نص عربي (بصيغتيه إن وُجدت) وإنجليزي غير فارغ", () => {
    for (const [key, entry] of entries) {
      expect(entry.en.trim(), key).not.toBe("");
      if (typeof entry.ar === "string") {
        expect(entry.ar.trim(), key).not.toBe("");
      } else {
        expect(entry.ar.m.trim(), key).not.toBe("");
        expect(entry.ar.f.trim(), key).not.toBe("");
        expect(entry.ar.m, `${key}: الصيغتان متطابقتان، استخدم نصًا واحدًا`).not.toBe(entry.ar.f);
      }
    }
  });

  it("نفس المتغيرات في كل الصيغ", () => {
    const vars = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [key, entry] of entries) {
      const ar = typeof entry.ar === "string" ? [entry.ar] : [entry.ar.m, entry.ar.f];
      // المفرد والمثنى العربيان يُكتبان بدون رقم («تمرين واحد»، «تمرينان»).
      if (/\.(one|two)$/.test(key)) continue;
      for (const text of ar) expect(vars(text), key).toEqual(vars(entry.en));
    }
  });

  it("لا مفتاح مكرر بين ملفات القاموس", () => {
    const seen = new Map<string, string>();
    for (const [moduleName, moduleMessages] of Object.entries(messageModules)) {
      for (const key of Object.keys(moduleMessages)) {
        expect(seen.get(key), `${key} مكرر في ${moduleName}`).toBeUndefined();
        seen.set(key, moduleName);
      }
    }
    expect(seen.size).toBe(entries.length);
  });

  it("لا ثلاث نقاط متتالية ولا نص «قريبًا»", () => {
    for (const [key, entry] of entries) {
      const texts = [entry.en, ...(typeof entry.ar === "string" ? [entry.ar] : [entry.ar.m, entry.ar.f])];
      for (const text of texts) {
        expect(text, key).not.toContain("...");
        expect(text, key).not.toMatch(/قريب[اً]+\b|coming soon/i);
      }
    }
  });

  it("كل قاعدة معدود لها صيغة other", () => {
    const bases = new Set(
      entries.map(([key]) => /^(count\..+)\.(zero|one|two|few|many|other)$/.exec(key)?.[1]).filter(Boolean),
    );
    for (const base of bases) expect(`${base}.other` in messages, String(base)).toBe(true);
  });
});
