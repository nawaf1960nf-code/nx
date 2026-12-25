import { describe, expect, it } from "vitest";
import {
  E1RM_LABEL_KEY,
  REASONS,
  alternateRepRange,
  brzycki1RM,
  decideDeload,
  deloadSets,
  deloadWeightG,
  detectPerformanceDrop,
  detectPlateau,
  effectiveLoadG,
  epley1RM,
  estimate1RM,
  estimate1RMForSet,
  isPlateau,
  sessionPerformanceIndex,
  trendOf,
  WEIGHTED_LOAD_TYPES,
} from "@/lib/engine";

describe("الحد الأقصى التقديري (e1RM)", () => {
  it("Epley بأرقام محسوبة يدويًا", () => {
    // 100 × (1 + 5/30) = 100 × 1.16667 = 116.667 كجم
    expect(epley1RM(100_000, 5)).toBeCloseTo(116_666.67, 1);
    // 80 × (1 + 10/30) = 80 × 1.33333 = 106.667 كجم
    expect(epley1RM(80_000, 10)).toBeCloseTo(106_666.67, 1);
    // تكرار واحد = الوزن نفسه
    expect(epley1RM(100_000, 1)).toBe(100_000);
  });

  it("Brzycki بأرقام محسوبة يدويًا", () => {
    // 100 × 36 ÷ (37 − 5) = 3600 ÷ 32 = 112.5 كجم
    expect(brzycki1RM(100_000, 5)).toBe(112_500);
    // 80 × 36 ÷ 27 = 106.667 كجم
    expect(brzycki1RM(80_000, 10)).toBeCloseTo(106_666.67, 1);
  });

  it("دائمًا موسوم «تقديري» ومن 10 تكرارات أو أقل فقط", () => {
    const e = estimate1RM(100_000, 5);
    expect(e).toMatchObject({ valueG: 116_667, formula: "epley", estimated: true, labelKey: "label.estimated" });
    expect(REASONS[E1RM_LABEL_KEY].arM).toBe("تقديري");
    expect(estimate1RM(100_000, 10)?.valueG).toBe(133_333);
    expect(estimate1RM(100_000, 11)).toBeNull();
    expect(estimate1RM(100_000, 0)).toBeNull();
    expect(estimate1RM(0, 5)).toBeNull();
    expect(estimate1RM(null, 5)).toBeNull();
    expect(estimate1RM(100_000, 5.5)).toBeNull();
  });

  it("الحمل الفعلي لأنواع وزن الجسم يحتاج وزن الجسم", () => {
    expect(effectiveLoadG("barbell_total", 100_000)).toBe(100_000);
    expect(effectiveLoadG("bodyweight_plus", 10_000)).toBeNull();
    expect(effectiveLoadG("bodyweight_plus", 10_000, 80_000)).toBe(90_000);
    expect(effectiveLoadG("assisted", 30_000, 80_000)).toBe(50_000);
    expect(effectiveLoadG("time", null, 80_000)).toBeNull();
    // عقلة بوزن إضافي 10 لشخص 80: (80+10) × (1 + 5/30) = 90 × 1.16667 = 105 كجم
    expect(estimate1RMForSet({ loadType: "bodyweight_plus", weightG: 10_000, reps: 5 }, 80_000)?.valueG).toBe(105_000);
  });
});

describe("مؤشر الأداء وهبوط جلستين", () => {
  it("المؤشر = أفضل (وزن × (1 + تكرارات/30))", () => {
    // 100×5 → 116.667 ؛ 90×8 → 90 × 1.26667 = 114 → الأفضل 116.667
    const idx = sessionPerformanceIndex("barbell_total", [
      { weightG: 100_000, reps: 5, rir: 1 },
      { weightG: 90_000, reps: 8, rir: 1 },
      { weightG: 200_000, reps: 5, rir: 1, kind: "warmup" },
    ]);
    expect(idx).toBeCloseTo(116_666.67, 1);
    expect(sessionPerformanceIndex("bodyweight", [{ weightG: null, reps: 12, rir: 1 }, { weightG: null, reps: 9, rir: 0 }])).toBe(12);
    expect(sessionPerformanceIndex("time", [{ weightG: null, reps: null, rir: null, durationSec: 45 }])).toBe(45);
    // مساعد: مساعدة أقل = مؤشر أعلى. (80−30)×(1+8/30) = 63.33 مقابل (80−25)×(1+8/30) = 69.67
    const a = sessionPerformanceIndex("assisted", [{ weightG: 30_000, reps: 8, rir: 1 }]) as number;
    const b = sessionPerformanceIndex("assisted", [{ weightG: 25_000, reps: 8, rir: 1 }]) as number;
    expect(b).toBeGreaterThan(a);
    expect(sessionPerformanceIndex("barbell_total", [])).toBeNull();
  });

  it.each([
    // المرجع 100، الحد 98. كلاهما تحته، الهبوط 4% < 5% → ثبّت
    { name: "هبوط 4% → ثبّت", indices: [100, 97, 96], action: "hold", w: 100_000, key: "drop.hold" },
    // الهبوط 7% → خفّف 5%: 100 → 95
    { name: "هبوط 7% → خفّف 5%", indices: [100, 95, 93], action: "reduce", w: 95_000, key: "drop.reduce" },
    // الهبوط 12% → خفّف 10%: 100 → 90
    { name: "هبوط 12% → خفّف 10%", indices: [100, 90, 88], action: "reduce", w: 90_000, key: "drop.reduce" },
    { name: "جلسة واحدة نازلة فقط → لا شيء", indices: [100, 100, 90], action: "none", w: 100_000, key: null },
    { name: "رجع قريب من المرجع → لا شيء", indices: [100, 97, 99], action: "none", w: 100_000, key: null },
    { name: "تذبذب أقل من 2% → لا شيء", indices: [100, 99, 98.5], action: "none", w: 100_000, key: null },
    { name: "أقل من 3 جلسات → لا شيء", indices: [100, 80], action: "none", w: 100_000, key: null },
  ])("$name", ({ indices, action, w, key }) => {
    const r = detectPerformanceDrop({ indices, loadType: "barbell_total", currentWeightG: 100_000 });
    expect(r.action).toBe(action);
    expect(r.suggestedWeightG).toBe(w);
    expect(r.reason?.key ?? null).toBe(key);
    expect(r.dropped).toBe(action !== "none");
    // سؤال النوم والأكل يظهر مع أي هبوط فقط
    expect(r.prompt).toEqual(action === "none" ? null : { key: "prompt.sleep_food", questions: ["sleep", "food"] });
  });

  it("وزن الجسم: يثبّت (لا وزن يُخفَّف)، والمساعد: مساعدة أكثر", () => {
    expect(detectPerformanceDrop({ indices: [20, 17, 16], loadType: "bodyweight", currentWeightG: null }).action).toBe("hold");
    const r = detectPerformanceDrop({ indices: [100, 92, 90], loadType: "assisted", currentWeightG: 30_000 });
    expect(r.action).toBe("reduce");
    expect(r.suggestedWeightG).toBe(35_000);
    expect(r.reason?.key).toBe("drop.assist_more");
  });
});

describe("التخفيف (deload)", () => {
  it("اتجاه آخر تغيّرين", () => {
    expect(trendOf([100, 98, 96])).toBe("down");
    expect(trendOf([100, 102, 104])).toBe("up");
    // 99.5 ليست أقل من 100 − 1% (=99) → ثابت
    expect(trendOf([100, 99.5, 99])).toBe("flat");
    expect(trendOf([100, 98, 99])).toBe("flat");
    expect(trendOf([100, 98])).toBe("flat");
  });

  it.each([
    { weeks: 8, perf: [100, 101, 102], ready: [8, 8, 8], due: true, urgency: "required", trigger: "max_weeks" },
    { weeks: 9, perf: [], ready: [], due: true, urgency: "required", trigger: "max_weeks" },
    { weeks: 6, perf: [100, 101, 102], ready: [8, 8, 8], due: true, urgency: "suggested", trigger: "scheduled" },
    { weeks: 7, perf: [100, 101, 102], ready: [8, 8, 8], due: true, urgency: "suggested", trigger: "scheduled" },
    { weeks: 5, perf: [100, 101, 102], ready: [8, 8, 8], due: false, urgency: "none", trigger: "none" },
    { weeks: 4, perf: [100, 98, 96], ready: [8, 7, 6], due: true, urgency: "required", trigger: "early_fatigue" },
    // الأداء نازل لكن الجاهزية ثابتة → لا تخفيف مبكر (لازم الاثنين)
    { weeks: 4, perf: [100, 98, 96], ready: [8, 8, 8], due: false, urgency: "none", trigger: "none" },
    { weeks: 4, perf: [100, 100, 100], ready: [8, 7, 6], due: false, urgency: "none", trigger: "none" },
    // أقل من 3 أسابيع منذ آخر تخفيف → لا تخفيف مبكر
    { weeks: 2, perf: [100, 98, 96], ready: [8, 7, 6], due: false, urgency: "none", trigger: "none" },
  ])("$weeks أسابيع، $trigger", ({ weeks, perf, ready, due, urgency, trigger }) => {
    const d = decideDeload({ weeksSinceDeload: weeks, weeklyPerformance: perf, weeklyReadiness: ready });
    expect(d).toMatchObject({ due, urgency, trigger });
    expect(d.prescription).toEqual(due ? { loadFactor: 0.9, setsFactor: 0.5, minRir: 4 } : null);
  });

  it("وزن ومجموعات أسبوع التخفيف", () => {
    // 100 × 0.9 = 90
    expect(deloadWeightG(100_000, "barbell_total")).toBe(90_000);
    // 62.5 × 0.9 = 56.25 → لأسفل على 2.5 = 55
    expect(deloadWeightG(62_500, "barbell_total")).toBe(55_000);
    expect(deloadWeightG(30_000, "assisted")).toBe(30_000);
    // ⌈3×0.5⌉ = 2 ، ⌈4×0.5⌉ = 2 ، ⌈5×0.5⌉ = 3 ، 1 يبقى 1
    expect([1, 2, 3, 4, 5].map((s) => deloadSets(s))).toEqual([1, 1, 2, 2, 3]);
  });

  it("خاصية: التخفيف لا يزيد الوزن ولا المجموعات أبدًا، حتى بمعامل خاطئ", () => {
    for (const loadType of WEIGHTED_LOAD_TYPES) {
      for (let w = 0; w <= 200_000; w += 1250) {
        for (const f of [0.5, 0.9, 1, 1.3, -1]) {
          const d = deloadWeightG(w, loadType, {}, f);
          expect(d).toBeLessThanOrEqual(w);
          expect(d).toBeGreaterThanOrEqual(0);
        }
      }
    }
    for (let s = 1; s <= 10; s++) for (const f of [0.5, 1, 2]) expect(deloadSets(s, f)).toBeLessThanOrEqual(s);
  });
});

describe("كشف الثبات", () => {
  const base = { loadType: "barbell_total" as const, target: { kind: "reps" as const, min: 8, max: 12 }, sets: 3 };

  it("الثبات = 3 أسابيع بلا تحسّن فوق 1%", () => {
    // أفضل الأسبوعين الأخيرين 100.9 ≤ 100 × 1.01 = 101 → ثبات
    expect(isPlateau([100, 100.5, 100.9])).toBe(true);
    expect(isPlateau([90, 100, 100, 100])).toBe(true);
    expect(isPlateau([100, 102, 103])).toBe(false);
    expect(isPlateau([100, 100])).toBe(false);
  });

  it("لا ثبات → لا تغيير", () => {
    expect(detectPlateau({ ...base, weeklyBest: [100, 102, 104] })).toEqual({ plateau: false, change: null, reason: null });
  });

  it("تغيير واحد فقط، بالترتيب، ويتخطى ما جُرّب", () => {
    const stalled = [100, 100, 100];
    const r1 = detectPlateau({ ...base, weeklyBest: stalled, alternativeIds: ["db_bench"] });
    expect(r1.change).toEqual({ kind: "micro_load", incrementG: 500 });
    const r2 = detectPlateau({ ...base, weeklyBest: stalled, tried: ["micro_load"], alternativeIds: ["db_bench"] });
    expect(r2.change).toEqual({ kind: "add_set", sets: 4 });
    const r3 = detectPlateau({ ...base, weeklyBest: stalled, tried: ["micro_load", "add_set"], alternativeIds: ["db_bench"] });
    // 8–12 → الحد الأدنى max(3, 8−3)=5 ، الأعلى max(5+2, 12−4)=8
    expect(r3.change).toEqual({ kind: "change_rep_range", target: { kind: "reps", min: 5, max: 8 } });
    const r4 = detectPlateau({ ...base, weeklyBest: stalled, tried: ["micro_load", "add_set", "change_rep_range"], alternativeIds: ["db_bench"] });
    expect(r4.change).toEqual({ kind: "swap_variation", exerciseId: "db_bench" });
    const r5 = detectPlateau({ ...base, weeklyBest: stalled, tried: ["micro_load", "add_set", "change_rep_range", "swap_variation"] });
    expect(r5).toMatchObject({ plateau: true, change: null, reason: { key: "plateau.exhausted" } });
  });

  it("شروط كل تغيير", () => {
    const stalled = [100, 100, 100];
    // القفزات الصغيرة مفعلة أصلًا → ينتقل لإضافة مجموعة
    expect(detectPlateau({ ...base, weeklyBest: stalled, settings: { microLoading: true } }).change?.kind).toBe("add_set");
    // 4 مجموعات أو حجم العضلة مرتفع → لا يضيف مجموعة
    expect(detectPlateau({ ...base, sets: 4, weeklyBest: stalled, tried: ["micro_load"] }).change?.kind).toBe("change_rep_range");
    expect(detectPlateau({ ...base, weeklyBest: stalled, tried: ["micro_load"], muscleVolumeHigh: true }).change?.kind).toBe("change_rep_range");
    // وزن الجسم: لا قفزات → إضافة مجموعة
    expect(detectPlateau({ ...base, loadType: "bodyweight", weeklyBest: stalled }).change?.kind).toBe("add_set");
    // المدى الثقيل يتحول لأخف: 4–6 → 7–10
    expect(alternateRepRange(4, 6)).toEqual({ min: 7, max: 10 });
    expect(alternateRepRange(10, 15)).toEqual({ min: 7, max: 11 });
  });
});
