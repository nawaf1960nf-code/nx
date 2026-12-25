import { describe, expect, it } from "vitest";
import {
  calcPlates,
  checkReps,
  checkWeight,
  displayValue,
  formatNumber,
  formatSetWeight,
  formatWeight,
  fromGrams,
  normalizeDigits,
  parseDecimal,
  parseInteger,
  parseWeightInput,
  roundToStep,
  smallestBarIncrement,
  toArabicDigits,
  toGrams,
  warmupSets,
  FRACTIONAL_PLATES_KG,
  STANDARD_PLATES_KG,
} from "@/lib/units";

describe("digits", () => {
  it("converts Arabic-Indic and Persian digits to Latin", () => {
    expect(normalizeDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
    expect(normalizeDigits("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
    expect(normalizeDigits("٨٢٫٥ كجم")).toBe("82٫5 كجم");
    expect(toArabicDigits("82.5")).toBe("٨٢.٥");
  });

  it("parses every decimal separator the iPhone keyboards produce", () => {
    expect(parseDecimal("82.5")).toBe(82.5);
    expect(parseDecimal("82,5")).toBe(82.5);
    expect(parseDecimal("٨٢٫٥")).toBe(82.5);
    expect(parseDecimal("۸۲٫۵")).toBe(82.5);
    expect(parseDecimal("٨٢،٥")).toBe(82.5);
    expect(parseDecimal(" ١٠٠ ")).toBe(100);
    expect(parseDecimal(".5")).toBe(0.5);
    expect(parseDecimal("5.")).toBe(5);
    expect(parseDecimal("\u200f٦٠\u200e")).toBe(60);
  });

  it("handles thousands separators", () => {
    expect(parseDecimal("1,234.5")).toBe(1234.5);
    expect(parseDecimal("1.234,5")).toBe(1234.5);
    expect(parseDecimal("1,000,000")).toBe(1000000);
    expect(parseDecimal("١٬٢٣٤٫٥")).toBe(1234.5);
  });

  it("rejects garbage instead of guessing", () => {
    for (const bad of ["", " ", ".", ",", "abc", "12a", "-5", "1.2.3", "1,2,3", "1..2", "1.5,2.5,3", "٫", "1e3", "+5"]) {
      expect(parseDecimal(bad), bad).toBeNull();
    }
  });

  it("parses integers only when whole", () => {
    expect(parseInteger("١٢")).toBe(12);
    expect(parseInteger("12.5")).toBeNull();
    expect(parseInteger("x")).toBeNull();
  });

  it("formats without trailing zeros", () => {
    expect(formatNumber(82.5)).toBe("82.5");
    expect(formatNumber(80)).toBe("80");
    expect(formatNumber(82.25)).toBe("82.25");
    expect(formatNumber(82.5, { digits: "arab" })).toBe("٨٢٫٥");
    expect(formatNumber(100, { digits: "arab" })).toBe("١٠٠");
  });
});

describe("weight conversion", () => {
  it("stores integer grams with the exact pound definition", () => {
    expect(toGrams(82.5, "kg")).toBe(82500);
    expect(toGrams(0.1, "kg")).toBe(100);
    expect(toGrams(1, "lb")).toBe(454); // 453.59237 → 454
    expect(toGrams(100, "lb")).toBe(45359); // 45359.237
    expect(toGrams(45, "lb")).toBe(20412); // 20411.65665
    expect(toGrams(225, "lb")).toBe(102058); // 102058.28325
    expect(toGrams(2.5, "lb")).toBe(1134); // 1133.980925
    expect(fromGrams(82500, "kg")).toBe(82.5);
    expect(fromGrams(45359.237, "lb")).toBeCloseTo(100, 9);
    expect(() => toGrams(Number.NaN, "kg")).toThrow();
  });

  it("rounds for display: kg to 0.25 (or 0.5), lb to 0.5", () => {
    expect(roundToStep(45.359, 0.25)).toBe(45.25); // 181.436 خطوة → 181
    expect(roundToStep(45.375, 0.25)).toBe(45.5); // النصف يصعد
    expect(roundToStep(45.359, 0.5)).toBe(45.5); // 90.718 → 91
    expect(displayValue(45359, "kg")).toBe(45.25); // 100 رطل
    expect(displayValue(45359, "kg", 0.5)).toBe(45.5);
    expect(displayValue(45359, "lb")).toBe(100); // 99.9995 → 100
    expect(displayValue(60000, "lb")).toBe(132.5); // 132.277 → 132.5
    expect(displayValue(100000, "lb")).toBe(220.5); // 220.462 → 220.5
    expect(displayValue(82500, "kg")).toBe(82.5);
    expect(displayValue(1134, "lb")).toBe(2.5);
  });

  it("lb → grams → lb survives a round trip at display precision", () => {
    for (let half = 1; half <= 1000; half++) {
      const lb = half / 2;
      expect(displayValue(toGrams(lb, "lb"), "lb")).toBe(lb);
    }
    for (let q = 1; q <= 1600; q++) {
      const kg = q / 4;
      expect(displayValue(toGrams(kg, "kg"), "kg")).toBe(kg);
    }
  });

  it("formats weights", () => {
    expect(formatWeight(82500, "kg")).toBe("82.5");
    expect(formatWeight(82500, "kg", { withUnit: true })).toBe("82.5 كجم");
    expect(formatWeight(82500, "kg", { withUnit: true, locale: "en" })).toBe("82.5 kg");
    expect(formatWeight(60000, "lb", { digits: "arab", withUnit: true })).toBe("١٣٢٫٥ رطل");
  });

  it("shows exactly what the user typed when the unit matches", () => {
    const set = { weightG: 82300, enteredValue: 82.3, enteredUnit: "kg" as const };
    expect(formatSetWeight(set, "kg")).toBe("82.3");
    expect(formatSetWeight(set, "lb")).toBe("181.5"); // 181.44 → 181.5
    expect(formatSetWeight({ weightG: null, enteredValue: null, enteredUnit: null }, "kg")).toBeNull();
  });

  it("parses the weight field with optional unit", () => {
    expect(parseWeightInput("٨٢٫٥", "kg")).toEqual({ grams: 82500, value: 82.5, unit: "kg" });
    expect(parseWeightInput("185 lb", "kg")).toEqual({ grams: 83915, value: 185, unit: "lb" }); // 83914.588
    expect(parseWeightInput("٦٠ كجم", "lb")).toEqual({ grams: 60000, value: 60, unit: "kg" });
    expect(parseWeightInput("١٠٠ رطل", "kg")).toEqual({ grams: 45359, value: 100, unit: "lb" });
    expect(parseWeightInput("100", "lb")).toEqual({ grams: 45359, value: 100, unit: "lb" });
    expect(parseWeightInput("0", "kg")).toEqual({ grams: 0, value: 0, unit: "kg" });
    expect(parseWeightInput("-5", "kg")).toBeNull();
    expect(parseWeightInput("abc", "kg")).toBeNull();
    expect(parseWeightInput("", "kg")).toBeNull();
    expect(parseWeightInput("5000", "kg")).toBeNull(); // فوق طن
  });
});

describe("plate calculator", () => {
  it("100 kg on a 20 kg bar = 25 + 15 per side", () => {
    const r = calcPlates({ target: 100 });
    expect(r.perSide).toEqual([
      { weight: 25, count: 1 },
      { weight: 15, count: 1 },
    ]);
    expect(r.achieved).toBe(100);
    expect(r.achievedG).toBe(100000);
    expect(r.exact).toBe(true);
    expect(r.delta).toBe(0);
  });

  it("82.5 kg = 25 + 5 + 1.25 per side", () => {
    const r = calcPlates({ target: 82.5 });
    expect(r.perSide).toEqual([
      { weight: 25, count: 1 },
      { weight: 5, count: 1 },
      { weight: 1.25, count: 1 },
    ]);
    expect(r.exact).toBe(true);
  });

  it("180 kg = 3×25 + 5 per side", () => {
    const r = calcPlates({ target: 180 });
    expect(r.perSide).toEqual([
      { weight: 25, count: 3 },
      { weight: 5, count: 1 },
    ]);
  });

  it("returns the nearest achievable weight when the target is impossible", () => {
    // 83: الجهة 31.5 غير ممكنة بأصغر صفيحة 1.25 → 31.25 (82.5) أقرب من 32.5 (85).
    const r = calcPlates({ target: 83 });
    expect(r.achieved).toBe(82.5);
    expect(r.exact).toBe(false);
    expect(r.delta).toBe(-0.5);
    expect(r.lower).toBe(82.5);
    expect(r.upper).toBe(85);
    // 84: الجهة 32 → 32.5 (85) أقرب من 31.25 (82.5).
    expect(calcPlates({ target: 84 }).achieved).toBe(85);
    // تعادل تام 83.75 بين 82.5 و85 → نختار الأخف.
    expect(calcPlates({ target: 83.75 }).achieved).toBe(82.5);
  });

  it("uses fractional plates 1 and 0.5 when available", () => {
    const plates = [...STANDARD_PLATES_KG, 1, 0.5];
    const r = calcPlates({ target: 83, plates }); // الجهة 31.5 = 25 + 5 + 1 + 0.5
    expect(r.exact).toBe(true);
    expect(r.perSide).toEqual([
      { weight: 25, count: 1 },
      { weight: 5, count: 1 },
      { weight: 1, count: 1 },
      { weight: 0.5, count: 1 },
    ]);
    expect(smallestBarIncrement(plates)).toBe(1);
    expect(smallestBarIncrement(STANDARD_PLATES_KG)).toBe(2.5);
    expect([...FRACTIONAL_PLATES_KG]).toEqual([2.5, 1.25, 1, 0.5]);
  });

  it("beats greedy with odd plate sets", () => {
    // الجهة 6: الأكبر فالأكبر يأخذ 5 ثم يعلق؛ الصحيح 3 + 3.
    const r = calcPlates({ target: 32, bar: 20, plates: [5, 3] });
    expect(r.perSide).toEqual([{ weight: 3, count: 2 }]);
    expect(r.exact).toBe(true);
  });

  it("respects bar weight and limited plate pairs", () => {
    expect(calcPlates({ target: 55, bar: 15 }).perSide).toEqual([{ weight: 20, count: 1 }]);
    expect(calcPlates({ target: 40, bar: 10 }).perSide).toEqual([{ weight: 15, count: 1 }]);
    // زوج واحد فقط من 20 ولا يوجد 25: الجهة 40 = 20 + 10 + 10
    const r = calcPlates({ target: 100, plates: [{ weight: 20, pairs: 1 }, { weight: 10, pairs: 2 }, { weight: 5 }] });
    expect(r.perSide).toEqual([
      { weight: 20, count: 1 },
      { weight: 10, count: 2 },
    ]);
    expect(r.exact).toBe(true);
  });

  it("handles targets at or below the bar", () => {
    const r = calcPlates({ target: 20 });
    expect(r.perSide).toEqual([]);
    expect(r.achieved).toBe(20);
    expect(r.exact).toBe(true);
    const low = calcPlates({ target: 12 });
    expect(low.perSide).toEqual([]);
    expect(low.achieved).toBe(20);
    expect(low.exact).toBe(false);
  });

  it("works in pounds", () => {
    const r = calcPlates({ target: 225, unit: "lb" }); // الجهة 90 = 45 + 45
    expect(r.perSide).toEqual([{ weight: 45, count: 2 }]);
    expect(r.achievedG).toBe(102058);
    const r2 = calcPlates({ target: 135, unit: "lb" });
    expect(r2.perSide).toEqual([{ weight: 45, count: 1 }]);
  });
});

describe("warm-up sets", () => {
  it("100 kg barbell: bar×10, 40×8, 60×5, 80×3", () => {
    expect(warmupSets(100000).map((s) => [s.weightG, s.reps])).toEqual([
      [20000, 10],
      [40000, 8],
      [60000, 5],
      [80000, 3],
    ]);
  });

  it("60 kg barbell rounds to 2.5 kg jumps: 20, 25, 35, 47.5", () => {
    // 24 → 25، 36 → 35، 48 → 47.5
    expect(warmupSets(60000).map((s) => [s.weightG, s.reps])).toEqual([
      [20000, 10],
      [25000, 8],
      [35000, 5],
      [47500, 3],
    ]);
  });

  it("light barbell work never goes under the bar and drops duplicates", () => {
    // 30 كجم: 12 و18 تحت البار → تُحذف، 24 → 25
    expect(warmupSets(30000).map((s) => [s.weightG, s.reps])).toEqual([
      [20000, 10],
      [25000, 3],
    ]);
    expect(warmupSets(20000)).toEqual([]);
    // 25 كجم: 40/60/80% كلها تحت البار → البار فاضي فقط
    expect(warmupSets(25000).map((s) => [s.weightG, s.reps])).toEqual([[20000, 10]]);
  });

  it("machines and dumbbells have no bar set", () => {
    // 50 كجم جهاز: 20، 30، 40
    expect(warmupSets(50000, { loadType: "machine" }).map((s) => [s.weightG, s.reps])).toEqual([
      [20000, 8],
      [30000, 5],
      [40000, 3],
    ]);
    // دمبل 22 كجم بقفزة 2 كجم: 8.8 → 8، 13.2 → 14، 17.6 → 18
    expect(warmupSets(22000, { loadType: "dumbbell_each", stepG: 2000 }).map((s) => s.weightG)).toEqual([8000, 14000, 18000]);
  });

  it("returns nothing for load types without warm-up weights", () => {
    expect(warmupSets(0)).toEqual([]);
    expect(warmupSets(10000, { loadType: "bodyweight" })).toEqual([]);
    expect(warmupSets(10000, { loadType: "time" })).toEqual([]);
  });
});

describe("suspicious weight detector", () => {
  it("flags 800 after 80 and 8 after 80", () => {
    expect(checkWeight({ weightG: 800000, lastWeightG: 80000, loadType: "barbell_total" })).toEqual({
      suspicious: true,
      reason: "above_max",
      ratio: 10,
    });
    expect(checkWeight({ weightG: 400000, lastWeightG: 80000, loadType: "barbell_total" }).reason).toBe("jump_up");
    expect(checkWeight({ weightG: 8000, lastWeightG: 80000, loadType: "barbell_total" }).reason).toBe("jump_down");
    expect(checkWeight({ weightG: 8000, lastWeightG: 80000, loadType: "machine" }).reason).toBe("jump_down");
  });

  it("accepts normal progress and deloads", () => {
    expect(checkWeight({ weightG: 82500, lastWeightG: 80000, loadType: "barbell_total" }).suspicious).toBe(false);
    expect(checkWeight({ weightG: 120000, lastWeightG: 80000, loadType: "barbell_total" }).suspicious).toBe(false); // 1.5 بالضبط
    expect(checkWeight({ weightG: 40000, lastWeightG: 80000, loadType: "barbell_total" }).suspicious).toBe(false); // 0.5 بالضبط
    expect(checkWeight({ weightG: 122500, lastWeightG: 80000, loadType: "barbell_total" }).reason).toBe("jump_up");
    expect(checkWeight({ weightG: 37500, lastWeightG: 80000, loadType: "barbell_total" }).reason).toBe("jump_down");
  });

  it("does not nag about small weights doubling", () => {
    // 5 → 10 كجم دمبل: ضعف، لكن الفرق 5 كجم فقط.
    expect(checkWeight({ weightG: 10000, lastWeightG: 5000, loadType: "dumbbell_each" }).suspicious).toBe(false);
    expect(checkWeight({ weightG: 25000, lastWeightG: 2500, loadType: "dumbbell_each" }).reason).toBe("jump_up");
  });

  it("applies absolute bounds even with no history", () => {
    expect(checkWeight({ weightG: 120000, loadType: "dumbbell_each" }).reason).toBe("above_max");
    expect(checkWeight({ weightG: 2000, loadType: "barbell_total" }).reason).toBe("below_min");
    expect(checkWeight({ weightG: 60000, loadType: "barbell_total" })).toEqual({ suspicious: false, reason: null, ratio: null });
    expect(checkWeight({ weightG: 0, lastWeightG: 0, loadType: "bodyweight_plus" }).suspicious).toBe(false);
  });

  it("checks reps", () => {
    expect(checkReps(12)).toBe(true);
    expect(checkReps(120)).toBe(false);
    expect(checkReps(-1)).toBe(false);
    expect(checkReps(2.5)).toBe(false);
  });
});
