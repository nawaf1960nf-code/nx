import { describe, expect, it } from "vitest";
import {
  bmrMifflin,
  bodyFatNavy,
  calorieTarget,
  proteinTarget,
  tdee,
  weightChangeRate,
  weightMovingAverage,
  type ActivityLevel,
} from "@/lib/engine";
import type { Goal, Sex } from "@/lib/domain/types";

const MAN = { sex: "male" as const, weightKg: 80, heightCm: 180, age: 30 };
const WOMAN = { sex: "female" as const, weightKg: 60, heightCm: 165, age: 30 };

describe("BMR و TDEE (Mifflin-St Jeor)", () => {
  it("المعادلة الصحيحة لكل جنس", () => {
    // رجل: 10×80 + 6.25×180 − 5×30 + 5 = 800 + 1125 − 150 + 5 = 1780
    expect(bmrMifflin(MAN)).toBe(1780);
    // امرأة: 10×60 + 6.25×165 − 5×30 − 161 = 600 + 1031.25 − 150 − 161 = 1320.25
    expect(bmrMifflin(WOMAN)).toBe(1320.25);
    // نفس القياسات: الفرق بين الجنسين 166 بالضبط (+5 مقابل −161)
    expect(bmrMifflin({ ...WOMAN, sex: "male" }) - bmrMifflin(WOMAN)).toBe(166);
  });

  it("معاملات النشاط", () => {
    // 1780 × 1.55 = 2759
    expect(tdee(1780, "moderate")).toBeCloseTo(2759, 6);
    expect(tdee(1780, "sedentary")).toBeCloseTo(2136, 6);
    expect(tdee(1780, "very_active")).toBeCloseTo(3382, 6);
  });
});

describe("السعرات المستهدفة وحدود الأمان", () => {
  it("نزول نصف بالمئة أسبوعيًا", () => {
    // العجز = 0.005 × 80 × 7700 ÷ 7 = 440 → 2759 − 440 = 2319
    // النزول المتوقع = 440 × 7 ÷ 7700 = 0.4 كجم
    const t = calorieTarget({ ...MAN, activity: "moderate", goal: "fat_loss" });
    expect(t).toMatchObject({ bmr: 1780, tdee: 2759, target: 2319, dailyDeficit: 440, expectedWeeklyLossKg: 0.4, floor: 1780, clampedByFloor: false, clampedByRate: false, estimated: true });
    expect(t.reason.key).toBe("nutrition.deficit");
  });

  it("طلب 2% أسبوعيًا يُقص إلى 1%", () => {
    // 0.01 × 80 × 7700 ÷ 7 = 880 → 2759 − 880 = 1879 (فوق الأرضية 1780) ؛ النزول 0.8 كجم = 1% من 80
    const t = calorieTarget({ ...MAN, activity: "moderate", goal: "fat_loss", weeklyLossRatio: 0.02 });
    expect(t).toMatchObject({ target: 1879, dailyDeficit: 880, expectedWeeklyLossKg: 0.8, clampedByRate: true, clampedByFloor: false });
    expect(t.reason.key).toBe("nutrition.rate_capped");
  });

  it("لا ننزل تحت الأرضية", () => {
    // TDEE = 1320.25 × 1.2 = 1584.3 ؛ الأرضية = max(1320, 1200) = 1320
    // عجز 1% = 0.01 × 60 × 7700 ÷ 7 = 660 → 924.3 < 1320 → الهدف 1320
    // العجز الفعلي = 264.3 → النزول = 264.3 × 7 ÷ 7700 = 0.24 كجم
    const t = calorieTarget({ ...WOMAN, activity: "sedentary", goal: "fat_loss", weeklyLossRatio: 0.01 });
    expect(t).toMatchObject({ tdee: 1584, target: 1320, floor: 1320, dailyDeficit: 264, expectedWeeklyLossKg: 0.24, clampedByFloor: true });
    expect(t.reason.key).toBe("nutrition.floor");
  });

  it("الأرضية المطلقة 1500 للرجال و1200 للنساء عندما يكون BMR أقل", () => {
    // امرأة 45 كجم، 150 سم، 60 سنة: 450 + 937.5 − 300 − 161 = 926.5 → الأرضية 1200
    const small = calorieTarget({ sex: "female", weightKg: 45, heightCm: 150, age: 60, activity: "active", goal: "fat_loss", weeklyLossRatio: 0.01 });
    expect(small.floor).toBe(1200);
    expect(small.target).toBeGreaterThanOrEqual(1200);
    // رجل 50 كجم، 160 سم، 70 سنة: 500 + 1000 − 350 + 5 = 1155 → الأرضية 1500
    expect(calorieTarget({ sex: "male", weightKg: 50, heightCm: 160, age: 70, activity: "active", goal: "fat_loss" }).floor).toBe(1500);
  });

  it("بناء عضل: فائض 10% بسقف 400", () => {
    // 2759 × 0.1 = 275.9 → 3034.9 ≈ 3035
    const t = calorieTarget({ ...MAN, activity: "moderate", goal: "muscle" });
    expect(t).toMatchObject({ target: 3035, dailyDeficit: -276, expectedWeeklyLossKg: 0 });
    // رجل 120 كجم نشيط جدًا: الفائض يقف عند 400
    const big = calorieTarget({ sex: "male", weightKg: 120, heightCm: 190, age: 25, activity: "very_active", goal: "muscle" });
    expect(big.target - big.tdee).toBe(400);
  });

  it("ثبات للأهداف الأخرى، ولا عجز لمن تحت 18 أو للحامل", () => {
    expect(calorieTarget({ ...MAN, activity: "moderate", goal: "general" })).toMatchObject({ target: 2759, dailyDeficit: 0 });
    expect(calorieTarget({ ...MAN, age: 16, activity: "moderate", goal: "fat_loss" })).toMatchObject({ dailyDeficit: 0, reason: { key: "nutrition.minor_no_deficit" } });
    expect(calorieTarget({ ...WOMAN, activity: "light", goal: "lean", pregnantOrBreastfeeding: true })).toMatchObject({ dailyDeficit: 0, reason: { key: "nutrition.pregnancy_no_deficit" } });
  });

  it("خاصية: الهدف لا ينزل تحت الأرضية ولا يتجاوز النزول 1% أسبوعيًا لأي مدخل", () => {
    const activities: ActivityLevel[] = ["sedentary", "light", "moderate", "active", "very_active"];
    const goals: Goal[] = ["fat_loss", "lean"];
    for (const sex of ["male", "female"] as Sex[])
      for (let w = 40; w <= 160; w += 15)
        for (let h = 145; h <= 200; h += 11)
          for (const age of [18, 35, 60, 80])
            for (const activity of activities)
              for (const goal of goals)
                for (const ratio of [0.0025, 0.005, 0.01, 0.03]) {
                  const t = calorieTarget({ sex, weightKg: w, heightCm: h, age, activity, goal, weeklyLossRatio: ratio });
                  // إذا كان الاحتياج نفسه تحت الأرضية نبقى عند الاحتياج (لا نزيد الأكل فوقه)
                  expect(t.target).toBeGreaterThanOrEqual(Math.min(t.floor, t.tdee) - 1);
                  expect(t.dailyDeficit).toBeGreaterThanOrEqual(0);
                  expect(t.expectedWeeklyLossKg).toBeLessThanOrEqual(w * 0.01 + 0.01);
                }
  });
});

describe("البروتين", () => {
  it("حسب الهدف", () => {
    // بناء 80 كجم: 1.6–2.2 جم/كجم → 128–176 ؛ المنتصف 1.9×80 = 152 → أقرب 5 = 150
    expect(proteinTarget(80, "muscle")).toMatchObject({ minG: 128, maxG: 176, targetG: 150 });
    // نزول 80 كجم: 1.8–2.4 → 144–192 ؛ المنتصف 168 → أقرب 5 = 170
    expect(proteinTarget(80, "fat_loss")).toMatchObject({ minG: 144, maxG: 192, targetG: 170 });
    // عام 60 كجم: 1.2–1.6 → 72–96 ؛ المنتصف 84 → 85
    expect(proteinTarget(60, "general")).toMatchObject({ minG: 72, maxG: 96, targetG: 85 });
  });
});

describe("نسبة الدهون (طريقة البحرية الأمريكية)", () => {
  it("رجل: طول 180، رقبة 40، خصر 90", () => {
    // log10(90−40=50) = 1.69897 ؛ log10(180) = 2.25527
    // المقام = 1.0324 − 0.19077×1.69897 + 0.15456×2.25527 = 1.0324 − 0.32411 + 0.34857 = 1.05686
    // 495 ÷ 1.05686 − 450 = 468.37 − 450 = 18.4%
    expect(bodyFatNavy({ sex: "male", heightCm: 180, neckCm: 40, waistCm: 90 })).toEqual({ percent: 18.4, method: "us_navy", estimated: true });
  });

  it("امرأة: طول 165، رقبة 32، خصر 75، ورك 100", () => {
    // log10(75+100−32=143) = 2.15534 ؛ log10(165) = 2.21748
    // المقام = 1.29579 − 0.35004×2.15534 + 0.221×2.21748 = 1.29579 − 0.75445 + 0.49006 = 1.03140
    // 495 ÷ 1.03140 − 450 = 479.93 − 450 = 29.9%
    expect(bodyFatNavy({ sex: "female", heightCm: 165, neckCm: 32, waistCm: 75, hipCm: 100 })).toEqual({ percent: 29.9, method: "us_navy", estimated: true });
  });

  it("ترجع null إذا نقص قياس أو كان غير منطقي", () => {
    expect(bodyFatNavy({ sex: "male", heightCm: 180, neckCm: 40 })).toBeNull();
    expect(bodyFatNavy({ sex: "male", heightCm: 180, waistCm: 90 })).toBeNull();
    expect(bodyFatNavy({ sex: "male", neckCm: 40, waistCm: 90 })).toBeNull();
    expect(bodyFatNavy({ sex: "female", heightCm: 165, neckCm: 32, waistCm: 75 })).toBeNull(); // الورك مطلوب للنساء
    expect(bodyFatNavy({ sex: "female", heightCm: 165, neckCm: 32, waistCm: 75, hipCm: null })).toBeNull();
    expect(bodyFatNavy({ sex: "male", heightCm: 180, neckCm: 90, waistCm: 80 })).toBeNull(); // خصر أصغر من الرقبة
    expect(bodyFatNavy({ sex: "male", heightCm: 180, neckCm: 40, waistCm: 0 })).toBeNull();
  });
});

describe("متوسط الوزن المتحرك 7 أيام", () => {
  it("نافذة تقويمية", () => {
    const avg = weightMovingAverage([
      { date: "2026-01-01", weightG: 80_000 },
      { date: "2026-01-02", weightG: 79_600 },
      { date: "2026-01-03", weightG: 79_900 },
      { date: "2026-01-08", weightG: 79_000 },
    ]);
    expect(avg[0]).toEqual({ date: "2026-01-01", avgG: 80_000, n: 1 });
    // (80000 + 79600 + 79900) ÷ 3 = 79833.33
    expect(avg[2]).toEqual({ date: "2026-01-03", avgG: 79_833, n: 3 });
    // نافذة 8 يناير = من 2 إلى 8: (79600 + 79900 + 79000) ÷ 3 = 79500 (1 يناير خرج)
    expect(avg[3]).toEqual({ date: "2026-01-08", avgG: 79_500, n: 3 });
  });

  it("قياسان في نفس اليوم = يوم واحد بمتوسطهما، والترتيب لا يهم", () => {
    const avg = weightMovingAverage([
      { date: "2026-01-02", weightG: 79_000 },
      { date: "2026-01-01", weightG: 80_000 },
      { date: "2026-01-01", weightG: 81_000 },
    ]);
    // اليوم الأول 80500 ؛ الثاني (80500 + 79000) ÷ 2 = 79750
    expect(avg).toEqual([
      { date: "2026-01-01", avgG: 80_500, n: 1 },
      { date: "2026-01-02", avgG: 79_750, n: 2 },
    ]);
  });

  it("سرعة النزول والتنبيه فوق 1% أسبوعيًا", () => {
    // 80 → 79 في 14 يومًا = −0.5 كجم/أسبوع = 0.625% → آمن
    const ok = weightChangeRate([{ date: "2026-01-01", avgG: 80_000, n: 7 }, { date: "2026-01-15", avgG: 79_000, n: 7 }]);
    expect(ok).toMatchObject({ weeklyChangeG: -500, tooFast: false });
    expect(ok?.weeklyRatio).toBeCloseTo(-0.00625, 6);
    // 80 → 78 في 14 يومًا = −1 كجم/أسبوع = 1.25% → سريع
    const fast = weightChangeRate([{ date: "2026-01-01", avgG: 80_000, n: 7 }, { date: "2026-01-15", avgG: 78_000, n: 7 }]);
    expect(fast).toMatchObject({ weeklyChangeG: -1000, tooFast: true, reason: { key: "nutrition.losing_too_fast", vars: { pct: 1.3 } } });
    // أقل من 7 أيام → لا حكم
    expect(weightChangeRate([{ date: "2026-01-01", avgG: 80_000, n: 1 }, { date: "2026-01-04", avgG: 78_000, n: 3 }])).toBeNull();
  });
});
