import { describe, expect, it } from "vitest";
import { clientAddress, MemoryRateStore, RATE_RULES, SHARED_ADDRESS, sharedBucketPolicy } from "@/lib/auth/rate-limit";
import { fullNameSchema, hasForbiddenNameChars, hasInvisibleNameChars } from "@/lib/auth/schemas";
import { partnerSchemas } from "@/lib/partner";
import { isCalendarDate, readOutline, trainerSchemas } from "@/lib/trainer";

/** إصلاحات المراجعة الأمنية الثانية (docs/review/security/AUDIT2.md): الجزء الذي يعمل بلا قاعدة ولا متصفح. */

const INVISIBLE: [string, string][] = [
  ["LRM", "\u200e"], ["RLM", "\u200f"], ["ALM", "\u061c"], ["ZWSP", "\u200b"], ["ZWNJ", "\u200c"], ["ZWJ", "\u200d"], ["LS", "\u2028"], ["PS", "\u2029"],
  ["LRE", "\u202a"], ["RLO", "\u202e"], ["WJ", "\u2060"], ["LRI", "\u2066"], ["PDI", "\u2069"], ["BOM", "\ufeff"], ["SHY", "\u00ad"], ["HANGUL FILLER", "\u3164"],
  ["VS16", "\ufe0f"], ["NEL", "\u0085"], ["BEL", "\u0007"], ["TAG", "\u{e0041}"],
];

describe("AUD-11b: name filter", () => {
  it.each(INVISIBLE)("rejects %s inside a name", (_label, ch) => {
    expect(hasInvisibleNameChars(`Ad${ch}min`)).toBe(true);
    expect(hasForbiddenNameChars(`Ad${ch}min`)).toBe(true);
    const parsed = fullNameSchema.safeParse(`Ad${ch}min`);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues[0].message).toBe("name_invalid");
  });
  it("accepts ordinary names in Arabic, Latin and CJK, with marks, hyphens and apostrophes; collapses plain spaces only", () => {
    for (const ok of ["سارة القحطاني", "عبد الله", "محمّد", "Jean-Luc O'Neil", "Zoë Müller", "李小龙"]) {
      expect(hasForbiddenNameChars(ok), ok).toBe(false);
      expect(fullNameSchema.parse(ok)).toBe(ok.normalize("NFC"));
    }
    expect(fullNameSchema.parse("  سارة \t  القحطاني\u00a0 ")).toBe("سارة القحطاني");
    expect(fullNameSchema.safeParse("سارة\nالقحطاني").success).toBe(false);
    expect(fullNameSchema.safeParse("<b>سارة</b>").success).toBe(false);
  });
  it("P8-04: the trainer display name refuses the same invisible characters; angle brackets stay plain text", () => {
    for (const [label, ch] of INVISIBLE.filter(([l]) => !["BEL", "NEL"].includes(l))) expect(trainerSchemas.enable.safeParse({ name: `Coach${ch}T` }).success, label).toBe(false);
    expect(trainerSchemas.enable.parse({ name: " Coach <T> " }).name).toBe("Coach <T>");
    expect(trainerSchemas.enable.parse({ name: "الكابتن طارق" }).name).toBe("الكابتن طارق");
  });
});

describe("RL-01: the shared bucket", () => {
  const headers = (h: Record<string, string>) => ({ get: (name: string) => h[name] ?? null });
  it("a request without the trusted header (or with a malformed one) is in the shared bucket, whatever other headers it sends", () => {
    expect(clientAddress(headers({ "x-forwarded-for": "1.2.3.4" }), null)).toBe(SHARED_ADDRESS);
    expect(clientAddress(headers({ "x-forwarded-for": "1.2.3.4" }), "x-real-ip")).toBe(SHARED_ADDRESS);
    expect(clientAddress(headers({ "x-real-ip": "not an address" }), "x-real-ip")).toBe(SHARED_ADDRESS);
    expect(clientAddress(headers({ "x-real-ip": "203.0.113.9" }), "x-real-ip")).toBe("203.0.113.9");
  });
  it("a full per-address counter refuses a real address, but only asks for a human check in the shared bucket", () => {
    expect(sharedBucketPolicy("203.0.113.9", true)).toBe("refuse");
    expect(sharedBucketPolicy(SHARED_ADDRESS, true)).toBe("human");
    // بلا فحص إنسان متاح (تشغيل محلي بلا مفاتيح) لا بديل عن الرفض
    expect(sharedBucketPolicy(SHARED_ADDRESS, false)).toBe("refuse");
  });
  it("one visitor exhausting the shared login counter does not change the decision for a real address", async () => {
    const store = new MemoryRateStore(() => 0);
    for (let i = 0; i < 25; i++) await store.hit(`login:${SHARED_ADDRESS}`, RATE_RULES.loginIp);
    expect((await store.peek(`login:${SHARED_ADDRESS}`, RATE_RULES.loginIp)).allowed).toBe(false);
    expect((await store.hit("login:203.0.113.9", RATE_RULES.loginIp)).allowed).toBe(true);
  });
});

describe("I-7 / I-6 / I-1: request schemas", () => {
  it("a date that is not in the calendar is a validation error (422), not a database error", () => {
    for (const ok of ["2026-12-01", "2024-02-29", "1900-01-01"]) expect(isCalendarDate(ok), ok).toBe(true);
    for (const bad of ["2026-13-45", "2026-02-30", "2025-02-29", "0000-00-00", "2026-00-10", "1899-12-31", "2026-1-1", "x"]) expect(isCalendarDate(bad), bad).toBe(false);
    const link = "00000000-0000-4000-8000-000000000001";
    expect(trainerSchemas.weights.safeParse({ linkId: link, rows: [{ date: "2026-12-01", weightG: 70000 }] }).success).toBe(true);
    expect(trainerSchemas.weights.safeParse({ linkId: link, rows: [{ date: "2026-13-45", weightG: 70000 }] }).success).toBe(false);
    expect(trainerSchemas.weights.safeParse({ linkId: link, rows: [{ date: "2026-02-30", weightG: 70000 }] }).success).toBe(false);
  });
  it("turning trainer mode off needs an explicit confirm: true and nothing else", () => {
    expect(trainerSchemas.disable.safeParse({ confirm: true }).success).toBe(true);
    for (const bad of [{}, { confirm: false }, { confirm: "true" }, { confirm: true, extra: 1 }]) expect(trainerSchemas.disable.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
  it("peeking at a partner invite takes a well-formed code only", () => {
    expect(partnerSchemas.peek.parse({ code: "abcd-efgh-jklm" }).code).toBe("ABCDEFGHJKLM");
    for (const bad of [{ code: "ABCDEFGHJKL" }, { code: "ABCDEFGHJKLM", shares: {} }, { code: { $ne: "" } }, {}]) expect(partnerSchemas.peek.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});

describe("P8-01: the outline the database now sends is exactly what the trainer screen reads", () => {
  it("readOutline accepts the projected shape (no extra keys needed) and items keep sets and rep range", () => {
    const projected = {
      id: "mine", title: { ar: "برنامجي", en: "Mine" }, daysPerWeek: 4,
      days: [{ id: "d1", name: { ar: "يوم", en: "Day" }, blocks: [{ items: [
        { id: "i1", exerciseId: "bench", sets: 3, name: { ar: "ضغط", en: "Bench" }, target: { kind: "reps", min: 6, max: 8 } },
        { id: "i2", exerciseId: "plank", sets: 2, target: { kind: "time" } },
      ] }] }],
    };
    expect(readOutline(projected)).toEqual({
      id: "mine", title: { ar: "برنامجي", en: "Mine" },
      days: [{ id: "d1", name: { ar: "يوم", en: "Day" }, items: [
        { id: "i1", exerciseId: "bench", name: { ar: "ضغط", en: "Bench" }, sets: 3, reps: { min: 6, max: 8 } },
        { id: "i2", exerciseId: "plank", name: null, sets: 2, reps: null },
      ] }],
    });
    // شكل فارغ ترجعه القاعدة لبرنامج مشوَّه: يُقرأ كمخطط بلا أيام، لا استثناء
    expect(readOutline({ id: "x", title: { ar: "", en: "" }, daysPerWeek: null, days: [] })).toEqual({ id: "x", title: { ar: "", en: "" }, days: [] });
    expect(readOutline(null)).toBeNull();
  });
});
