/**
 * أهداف التغذية وسجلها. الأرقام محسوبة يدويًا من معادلات المحرك (Mifflin-St Jeor)، مكتوبة في التعليق فوق كل حالة.
 */
import { describe, expect, it } from "vitest";
import type { NutritionLog } from "@/lib/domain/types";
import { ENTRY_LIMIT, QUICK_ADD, dayEntries, dayTotals, lastSevenDays, liveLogs, validAmount, weeklyAverages } from "@/lib/nutrition/log";
import { DEFAULT_PREFS, FAVOURITE_LIMIT, activityFromDays, buildTargets, readPrefs, waterTargetMl, type TargetsInput } from "@/lib/nutrition/targets";

const base: TargetsInput = { sex: "male", age: 30, heightCm: 180, weightG: 80_000, goal: "fat_loss", daysPerWeek: 4, pregnantOrBreastfeeding: false, prefs: DEFAULT_PREFS };

describe("أهداف التغذية", () => {
  it("رجل 80 كجم، 180 سم، 30 سنة، 4 أيام تمرين، هدف نزول", () => {
    // BMR = 10×80 + 6.25×180 − 5×30 + 5 = 800 + 1125 − 150 + 5 = 1780
    // 4 أيام → نشاط متوسط ×1.55 → 2759
    // عجز نصف بالمئة: 0.005 × 80 × 7700 ÷ 7 = 440 → 2319
    // بروتين 1.8–2.4 جم/كجم: 144–192، المنتصف 168 → أقرب 5 = 170
    // ماء: 80 × 30 = 2400 → أقرب 250 = 2500
    const t = buildTargets(base);
    if (!t.ready) throw new Error("expected ready");
    expect(t.activity).toBe("moderate");
    expect(t.activityDerived).toBe(true);
    expect(t.calories.bmr).toBe(1780);
    expect(t.calories.tdee).toBe(2759);
    expect(t.calories.target).toBe(2319);
    expect(t.calories.dailyDeficit).toBe(440);
    expect(t.calories.floor).toBe(1780);
    expect(t.calories.clampedByFloor).toBe(false);
    expect(t.calories.reason).toEqual({ key: "nutrition.deficit", vars: { deficit: 440 } });
    expect(t.protein).toMatchObject({ minG: 144, maxG: 192, targetG: 170 });
    expect(t.waterMl).toBe(2500);
    expect(t.losing).toBe(true);
  });

  it("الأرضية: امرأة 55 كجم بأسرع نزول لا تنزل تحت معدل الأيض", () => {
    // BMR = 550 + 1000 − 125 − 161 = 1264. خامل ×1.2 = 1516.8
    // عجز 1%: 0.01 × 55 × 7700 ÷ 7 = 605 → 911.8 < الأرضية max(1264, 1200) = 1264
    const t = buildTargets({ ...base, sex: "female", age: 25, heightCm: 160, weightG: 55_000, daysPerWeek: 1, prefs: { ...DEFAULT_PREFS, pace: 0.01 } });
    if (!t.ready) throw new Error("expected ready");
    expect(t.activity).toBe("sedentary");
    expect(t.calories.floor).toBe(1264);
    expect(t.calories.target).toBe(1264);
    expect(t.calories.clampedByFloor).toBe(true);
    expect(t.calories.reason).toEqual({ key: "nutrition.floor", vars: { floor: 1264 } });
    expect(t.calories.target).toBeGreaterThanOrEqual(1200);
  });

  it("الأرضية المطلقة 1500 للرجال و1200 للنساء حين يكون الأيض أقل", () => {
    // رجل 50 كجم، 155 سم، 70 سنة: BMR = 500 + 968.75 − 350 + 5 = 1123.75 → الأرضية 1500
    const m = buildTargets({ ...base, age: 70, heightCm: 155, weightG: 50_000, prefs: { ...DEFAULT_PREFS, activity: "very_active", pace: 0.01 } });
    if (!m.ready) throw new Error("expected ready");
    // TDEE = 1123.75 × 1.9 = 2135.125؛ عجز 0.01×50×1100 = 550 → 1585.1 ≥ 1500
    expect(m.calories.floor).toBe(1500);
    expect(m.calories.target).toBe(1585);
    // امرأة 45 كجم، 150 سم، 60 سنة: BMR = 450 + 937.5 − 300 − 161 = 926.5 → الأرضية 1200
    const f = buildTargets({ ...base, sex: "female", age: 60, heightCm: 150, weightG: 45_000, prefs: { ...DEFAULT_PREFS, activity: "active", pace: 0.01 } });
    if (!f.ready) throw new Error("expected ready");
    // TDEE = 926.5 × 1.725 = 1598.2؛ عجز 0.01×45×1100 = 495 → 1103.2 < 1200 → 1200
    expect(f.calories.floor).toBe(1200);
    expect(f.calories.target).toBe(1200);
    expect(f.calories.clampedByFloor).toBe(true);
  });

  it("سرعة النزول لا تتجاوز 1% من الوزن أسبوعيًا مهما طُلب", () => {
    // رجل 100 كجم، 185 سم، 30 سنة: BMR = 1000 + 1156.25 − 150 + 5 = 2011.25؛ نشيط ×1.725 = 3469.4
    // طُلب 2% → يُقص إلى 1%: 0.01 × 100 × 1100 = 1100 → 2369
    const t = buildTargets({ ...base, heightCm: 185, weightG: 100_000, prefs: { ...DEFAULT_PREFS, activity: "active", pace: 0.02 } });
    if (!t.ready) throw new Error("expected ready");
    expect(t.calories.target).toBe(2369);
    expect(t.calories.clampedByRate).toBe(true);
    expect(t.calories.expectedWeeklyLossKg).toBe(1);
  });

  it("تحت 18 والحمل: لا عجز سعرات", () => {
    const minor = buildTargets({ ...base, age: 16 });
    if (!minor.ready) throw new Error("expected ready");
    expect(minor.calories.dailyDeficit).toBe(0);
    expect(minor.calories.reason.key).toBe("nutrition.minor_no_deficit");
    expect(minor.losing).toBe(false);
    const preg = buildTargets({ ...base, sex: "female", pregnantOrBreastfeeding: true });
    if (!preg.ready) throw new Error("expected ready");
    expect(preg.calories.dailyDeficit).toBe(0);
    expect(preg.calories.reason.key).toBe("nutrition.pregnancy_no_deficit");
  });

  it("بناء العضل: فائض 10% بسقف 400", () => {
    // TDEE 2759 → 10% = 275.9 → 3035
    const t = buildTargets({ ...base, goal: "muscle" });
    if (!t.ready) throw new Error("expected ready");
    expect(t.calories.target).toBe(3035);
    // بروتين 1.6–2.2: 128–176، المنتصف 152 → 150
    expect(t.protein).toMatchObject({ minG: 128, maxG: 176, targetG: 150 });
    expect(t.losing).toBe(false);
  });

  it("لا رقم بلا مدخلاته: يرجع قائمة الناقص", () => {
    expect(buildTargets({ ...base, sex: null, age: null, heightCm: null, weightG: null })).toEqual({ ready: false, missing: ["sex", "age", "height", "weight"] });
    expect(buildTargets({ ...base, weightG: 0 })).toEqual({ ready: false, missing: ["weight"] });
  });

  it("الماء: 30 مل/كجم مقرّب لـ250 بين 1500 و4000، وهدف المستخدم يغلب", () => {
    expect(waterTargetMl(80)).toBe(2500); // 2400 → 2500
    expect(waterTargetMl(70)).toBe(2000); // 2100 → 2000
    expect(waterTargetMl(40)).toBe(1500); // 1200 → الحد الأدنى
    expect(waterTargetMl(150)).toBe(4000); // 4500 → الحد الأعلى
    const t = buildTargets({ ...base, prefs: { ...DEFAULT_PREFS, waterGoalMl: 3000 } });
    if (!t.ready) throw new Error("expected ready");
    expect(t.waterMl).toBe(3000);
    expect(t.waterCustom).toBe(true);
  });

  it("النشاط من أيام التمرين", () => {
    expect([null, 0, 1, 2, 3, 4, 5, 6, 7].map(activityFromDays)).toEqual(["sedentary", "sedentary", "sedentary", "light", "light", "moderate", "moderate", "active", "active"]);
  });

  it("قراءة الإعدادات تتجاهل القيم الغريبة", () => {
    expect(readPrefs(undefined)).toEqual(DEFAULT_PREFS);
    expect(readPrefs({ nutrition: "x" })).toEqual(DEFAULT_PREFS);
    const p = readPrefs({ nutrition: { activity: "flying", pace: 0.5, waterGoalMl: -3, favourites: [{ id: "a", label: "لبن", proteinG: 20, kcal: 150 }, { id: "b", label: "فارغ", proteinG: 0, kcal: 0 }, { id: "c", label: "x", proteinG: -4, kcal: "many" }, 7] } });
    expect(p.activity).toBeNull();
    expect(p.pace).toBeNull();
    expect(p.waterGoalMl).toBeNull();
    expect(p.favourites).toEqual([{ id: "a", label: "لبن", proteinG: 20, kcal: 150 }]);
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `f${i}`, label: `x${i}`, proteinG: 10, kcal: 0 }));
    expect(readPrefs({ nutrition: { favourites: many } }).favourites).toHaveLength(FAVOURITE_LIMIT);
  });
});

function log(id: string, date: string, unit: NutritionLog["unit"], amount: number, deletedAt: string | null = null): NutritionLog {
  return { id, userId: "u", date, kind: unit === "g" ? "protein" : unit === "kcal" ? "calories" : "water", amount, unit, loggedAt: `${date}T10:00:00.000Z`, createdAt: `${date}T10:00:00.000Z`, updatedAt: `${date}T10:00:00.000Z`, deletedAt, deviceId: "d", version: 1 } as unknown as NutritionLog;
}

describe("سجل التغذية", () => {
  const logs = [
    log("a", "2026-03-06", "g", 30),
    log("b", "2026-03-06", "g", 25),
    log("c", "2026-03-06", "kcal", 600),
    log("d", "2026-03-06", "ml", 250),
    log("e", "2026-03-06", "ml", 500, "2026-03-06T12:00:00.000Z"),
    log("f", "2026-03-05", "g", 100),
    log("g", "2026-03-03", "g", 80),
    log("h", "2026-02-27", "g", 999),
  ];

  it("مجموع اليوم يتجاهل المحذوف", () => {
    expect(dayTotals(logs, "2026-03-06")).toEqual({ protein: 55, calories: 600, water: 250 });
    expect(dayTotals(logs, "2026-03-04")).toEqual({ protein: 0, calories: 0, water: 0 });
    expect(liveLogs(logs)).toHaveLength(7);
    expect(dayEntries(logs, "2026-03-06").map((l) => l.id)).not.toContain("e");
    expect(dayEntries(logs, "2026-03-06")).toHaveLength(4);
  });

  it("متوسط الأسبوع على الأيام المسجَّلة فقط (لا يقسم على أيام فارغة)", () => {
    // آخر 7 أيام حتى 6 مارس = 28 فبراير..6 مارس. بروتين: 55 + 100 + 80 = 235 على 3 أيام → 78
    const w = weeklyAverages(logs, "2026-03-06");
    expect(w.protein).toEqual({ daysLogged: 3, avg: 78 });
    expect(w.calories).toEqual({ daysLogged: 1, avg: 600 });
    expect(w.water).toEqual({ daysLogged: 1, avg: 250 });
    const empty = weeklyAverages([], "2026-03-06");
    expect(empty.protein.daysLogged).toBe(0);
    expect(empty.protein.avg).toBeNull();
  });

  it("آخر سبعة أيام بالترتيب", () => {
    const days = lastSevenDays(logs, "2026-03-06");
    expect(days.map((d) => d.date)).toEqual(["2026-02-28", "2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06"]);
    expect(days[5].totals.protein).toBe(100);
  });

  it("حدود الإدخال", () => {
    for (const kind of ["protein", "calories", "water"] as const) {
      const { min, max } = ENTRY_LIMIT[kind];
      expect(validAmount(kind, min)).toBe(true);
      expect(validAmount(kind, max)).toBe(true);
      expect(validAmount(kind, max + 1)).toBe(false);
      expect(validAmount(kind, 0)).toBe(false);
      expect(validAmount(kind, -5)).toBe(false);
      expect(validAmount(kind, Number.NaN)).toBe(false);
      for (const q of QUICK_ADD[kind]) expect(validAmount(kind, q)).toBe(true);
    }
  });
});
