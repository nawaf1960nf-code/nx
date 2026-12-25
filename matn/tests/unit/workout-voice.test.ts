import { describe, expect, it } from "vitest";
import { normalizeSpoken, parseSpokenSet } from "@/lib/workout/voice-parse";

const p = (text: string) => {
  const r = parseSpokenSet(text);
  return r ? { weight: r.weight, unit: r.unit, reps: r.reps, rir: r.rir } : null;
};

describe("parseSpokenSet: جمل عربية", () => {
  it("ثمانين كيلو عشر تكرارات", () => {
    expect(p("ثمانين كيلو عشر تكرارات")).toEqual({ weight: 80, unit: "kg", reps: 10, rir: null });
  });
  it("مية وعشرين كيلو ثمان مرات", () => {
    expect(p("مية وعشرين كيلو ثمان مرات")).toEqual({ weight: 120, unit: "kg", reps: 8, rir: null });
  });
  it("سبعة وستين ونص كيلو ١٢ تكرار باقي اثنين", () => {
    expect(p("سبعة وستين ونص كيلو ١٢ تكرار باقي اثنين")).toEqual({ weight: 67.5, unit: "kg", reps: 12, rir: 2 });
  });
  it("أرقام عربية مع «في»", () => {
    expect(p("٨٠ في ١٠")).toEqual({ weight: 80, unit: null, reps: 10, rir: null });
  });
  it("أرقام لاتينية مع ×", () => {
    expect(p("82.5 x 6")).toEqual({ weight: 82.5, unit: null, reps: 6, rir: null });
    expect(p("100×5")).toEqual({ weight: 100, unit: null, reps: 5, rir: null });
  });
  it("الأعداد من 11 إلى 19 بصيغها", () => {
    expect(p("خمسطعش كيلو اثنعش تكرار")).toEqual({ weight: 15, unit: "kg", reps: 12, rir: null });
    expect(p("خمسة عشر كيلو احدى عشر تكرار")).toEqual({ weight: 15, unit: "kg", reps: 11, rir: null });
  });
  it("مئتين وخمسة وعشرين", () => {
    expect(p("مئتين وخمسة وعشرين كيلو خمس تكرارات")).toEqual({ weight: 225, unit: "kg", reps: 5, rir: null });
  });
  it("الرطل", () => {
    expect(p("مية وخمسة وثلاثين رطل ثمان تكرارات")).toEqual({ weight: 135, unit: "lb", reps: 8, rir: null });
    expect(p("135 lb 8 reps")).toEqual({ weight: 135, unit: "lb", reps: 8, rir: null });
  });
  it("تكرارات فقط أو وزن فقط", () => {
    expect(p("١٢ تكرار")).toEqual({ weight: null, unit: null, reps: 12, rir: null });
    expect(p("ستين كيلو")).toEqual({ weight: 60, unit: "kg", reps: null, rir: null });
  });
  it("الكسر بعد الوحدة: ثمانين كيلو ونص", () => {
    expect(p("ثمانين كيلو ونص عشر تكرارات")).toEqual({ weight: 80.5, unit: "kg", reps: 10, rir: null });
  });
  it("ربع: اثنين وعشرين وربع", () => {
    expect(p("اثنين وعشرين وربع كيلو ثمان تكرارات")?.weight).toBe(22.25);
  });
  it("التكرارات قبل الوزن: 10 في 80 كيلو", () => {
    expect(p("10 في 80 كيلو")).toEqual({ weight: 80, unit: "kg", reps: 10, rir: null });
  });
  it("الخزان", () => {
    expect(p("ثمانين كيلو ثمان تكرارات باقي ثلاثة")?.rir).toBe(3);
  });
  it("إنجليزي", () => {
    expect(p("80 kg 10 reps")).toEqual({ weight: 80, unit: "kg", reps: 10, rir: null });
  });
});

describe("parseSpokenSet: لا يخمّن", () => {
  it("كلام بلا أرقام يرجع null", () => {
    expect(p("الجهاز مشغول")).toBeNull();
    expect(p("")).toBeNull();
    expect(p("   ")).toBeNull();
  });
  it("وزن غير معقول يُهمل", () => {
    expect(p("5000 كيلو")).toBeNull();
  });
  it("تكرارات بكسر تُقلب مع الوزن إن أمكن", () => {
    expect(p("10 في 82.5")).toEqual({ weight: 82.5, unit: null, reps: 10, rir: null });
  });
});

describe("normalizeSpoken", () => {
  it("يوحّد الألف والتاء المربوطة والأرقام", () => {
    expect(normalizeSpoken("  أربعة  كيلو ٫ ")).toContain("اربعه");
    expect(normalizeSpoken("٨٠")).toBe("80");
  });
});
