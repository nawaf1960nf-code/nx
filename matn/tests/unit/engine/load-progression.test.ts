import { describe, expect, it } from "vitest";
import type { LoadType, Target } from "@/lib/domain/types";
import {
  DEFAULT_STEP_G,
  WEIGHTED_LOAD_TYPES,
  formatReason,
  reduceLoad,
  resolveIncrementG,
  roundToAchievable,
  startingWeightFromTrial,
  stepLoad,
  suggestNextSet,
  suggestProgression,
  type LoadSettings,
  type ProgressionAction,
  type SetInput,
} from "@/lib/engine";
import { sets } from "./fixtures";

const R = (min: number, max: number): Target => ({ kind: "reps", min, max });
const kg = (n: number) => Math.round(n * 1000);

describe("القفزات والتقريب", () => {
  it("القفزة الافتراضية لكل نوع حمل", () => {
    expect(resolveIncrementG("barbell_total")).toBe(2500);
    expect(resolveIncrementG("dumbbell_each")).toBe(2500);
    expect(resolveIncrementG("machine")).toBe(5000);
    expect(resolveIncrementG("cable")).toBe(2500);
    expect(resolveIncrementG("assisted")).toBe(5000);
    expect(resolveIncrementG("bodyweight")).toBe(0);
    expect(resolveIncrementG("time")).toBe(0);
  });

  it("القفزات الصغيرة (كيلو أو أقل) متاحة عند تفعيلها، والقفزة المخصصة تتقدم على الكل", () => {
    expect(resolveIncrementG("barbell_total", { microLoading: true })).toBe(500);
    expect(resolveIncrementG("dumbbell_each", { microLoading: true })).toBe(500);
    expect(resolveIncrementG("machine", { microLoading: true })).toBe(1000);
    expect(resolveIncrementG("cable", { microLoading: true })).toBe(1250);
    expect(resolveIncrementG("barbell_total", { incrementG: 1250, microLoading: true })).toBe(1250);
  });

  it("التقريب لأقرب وزن ممكن", () => {
    // 61.3 كجم على شبكة 2.5: 61.3 ÷ 2.5 = 24.52 → أسفل 24×2.5 = 60، أعلى 25×2.5 = 62.5، الأقرب 62.5
    expect(roundToAchievable(61_300, "barbell_total", {}, "down")).toBe(60_000);
    expect(roundToAchievable(61_300, "barbell_total", {}, "up")).toBe(62_500);
    expect(roundToAchievable(61_300, "barbell_total", {}, "nearest")).toBe(62_500);
    expect(roundToAchievable(-5000, "barbell_total")).toBe(0);
  });

  it("عمود جهاز غير منتظم: نختار من القائمة فقط", () => {
    const stack: LoadSettings = { availableG: [5000, 10_000, 16_000, 23_000, 30_000] };
    expect(roundToAchievable(18_000, "machine", stack, "down")).toBe(16_000);
    expect(roundToAchievable(18_000, "machine", stack, "up")).toBe(23_000);
    expect(roundToAchievable(18_000, "machine", stack, "nearest")).toBe(16_000);
    expect(roundToAchievable(99_000, "machine", stack, "up")).toBe(30_000);
    expect(stepLoad(16_000, "machine", "harder", stack)).toEqual({ weightG: 23_000, changed: true });
    expect(stepLoad(30_000, "machine", "harder", stack)).toEqual({ weightG: 30_000, changed: false });
    expect(stepLoad(5000, "machine", "easier", stack)).toEqual({ weightG: 5000, changed: false });
  });

  it("الجهاز المساعد: الأصعب = مساعدة أقل، ولا ينزل تحت الصفر", () => {
    expect(stepLoad(30_000, "assisted", "harder")).toEqual({ weightG: 25_000, changed: true });
    expect(stepLoad(30_000, "assisted", "easier")).toEqual({ weightG: 35_000, changed: true });
    expect(stepLoad(0, "assisted", "harder")).toEqual({ weightG: 0, changed: false });
    expect(stepLoad(3000, "assisted", "harder")).toEqual({ weightG: 0, changed: true });
  });

  it("التخفيف بنسبة: يقرّب لأسفل وينزل خطوة على الأقل", () => {
    // 100 × 0.95 = 95 → على الشبكة
    expect(reduceLoad(100_000, 0.05, "barbell_total").weightG).toBe(95_000);
    // 20 × 0.95 = 19 → لأسفل على شبكة 2.5 = 17.5
    expect(reduceLoad(20_000, 0.05, "dumbbell_each").weightG).toBe(17_500);
    // 40 × 0.9 = 36 → لأسفل على شبكة 5 = 35
    expect(reduceLoad(40_000, 0.1, "machine").weightG).toBe(35_000);
    // مساعد: خطوة (≤5%) أو خطوتان (>5%) من المساعدة الإضافية
    expect(reduceLoad(30_000, 0.05, "assisted").weightG).toBe(35_000);
    expect(reduceLoad(30_000, 0.1, "assisted").weightG).toBe(40_000);
  });
});

describe("التدرج المزدوج — جدول الحالات", () => {
  interface Case {
    name: string;
    loadType: LoadType;
    target: Target;
    planned: number;
    last: SetInput[] | null;
    rir?: number;
    settings?: LoadSettings;
    action: ProgressionAction;
    weightG?: number | null;
    aimReps?: number | null;
    key: string;
    extra?: { durationSec?: number; distanceM?: number; bigJump?: boolean };
  }
  const cases: Case[] = [
    { name: "أول مرة → جلسة تجربة بدون وزن مقترح", loadType: "barbell_total", target: R(8, 12), planned: 3, last: null, action: "trial", weightG: null, key: "progression.first_session" },
    { name: "كل المجموعات على الحد الأعلى وRIR نظيف → +2.5 والرجوع لـ 8", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [12, 12, 12]), action: "increase", weightG: kg(62.5), aimReps: 8, key: "progression.increase" },
    { name: "تجاوز الحد الأعلى يعتبر وصولًا", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [14, 13, 12], 3), action: "increase", weightG: kg(62.5), aimReps: 8, key: "progression.increase" },
    { name: "RIR غير مسجل لا يمنع الزيادة", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [12, 12, 12], null), action: "increase", weightG: kg(62.5), aimReps: 8, key: "progression.increase" },
    { name: "وصل الحد الأعلى لكن آخر مجموعة عند الفشل → يعيد نفس الوزن", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [12, 12, 12], [2, 1, 0]), action: "repeat", weightG: kg(60), aimReps: 12, key: "progression.top_not_clean" },
    { name: "مجموعة واحدة ناقصة تكرار → نفس الوزن وهدف 12", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [12, 12, 11]), action: "add_reps", weightG: kg(60), aimReps: 12, key: "progression.add_reps" },
    { name: "وسط المدى → +1 على أقل مجموعة (9 → 10)", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [10, 10, 9]), action: "add_reps", weightG: kg(60), aimReps: 10, key: "progression.add_reps" },
    { name: "مجموعة واحدة من ثلاث تحت المدى → يبقى ويهدف للحد الأدنى", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [8, 7, 8]), action: "add_reps", weightG: kg(60), aimReps: 8, key: "progression.add_reps" },
    { name: "أغلب المجموعات تحت المدى → ينزل قفزة (57.5)", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [7, 6, 6]), action: "reduce", weightG: kg(57.5), aimReps: 8, key: "progression.below_range" },
    { name: "مجموعتان من ثلاث فقط → يكمّل المجموعات أول", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [12, 12]), action: "repeat", weightG: kg(60), aimReps: 12, key: "progression.finish_sets" },
    { name: "قفزة صغيرة مفعلة → +0.5 كجم", loadType: "barbell_total", target: R(8, 12), planned: 3, last: sets(kg(60), [12, 12, 12]), settings: { microLoading: true }, action: "increase", weightG: kg(60.5), aimReps: 8, key: "progression.increase" },
    { name: "قفزة مخصصة 1.25", loadType: "barbell_total", target: R(3, 6), planned: 4, last: sets(kg(100), [6, 6, 6, 6]), settings: { incrementG: 1250 }, action: "increase", weightG: kg(101.25), aimReps: 3, key: "progression.increase" },
    { name: "دمبل: الزيادة لكل يد (30 → 32.5)", loadType: "dumbbell_each", target: R(8, 12), planned: 3, last: sets(kg(30), [12, 12, 12]), action: "increase", weightG: kg(32.5), aimReps: 8, key: "progression.increase_dumbbell", extra: { bigJump: false } },
    { name: "دمبل خفيف: القفزة 25% → تنبيه قفزة كبيرة", loadType: "dumbbell_each", target: R(10, 15), planned: 3, last: sets(kg(10), [15, 15, 15]), action: "increase", weightG: kg(12.5), aimReps: 10, key: "progression.increase_dumbbell", extra: { bigJump: true } },
    { name: "كيبل خفيف: 10 → 12.5 قفزة كبيرة", loadType: "cable", target: R(10, 15), planned: 3, last: sets(kg(10), [15, 15, 15]), action: "increase", weightG: kg(12.5), aimReps: 10, key: "progression.increase_big_jump", extra: { bigJump: true } },
    { name: "جهاز: قفزة 5", loadType: "machine", target: R(8, 12), planned: 3, last: sets(kg(60), [12, 12, 12]), action: "increase", weightG: kg(65), aimReps: 8, key: "progression.increase" },
    { name: "جهاز بعمود محدد: الدرجة التالية من القائمة", loadType: "machine", target: R(8, 12), planned: 3, last: sets(kg(41), [12, 12, 12]), settings: { availableG: [34_000, 41_000, 48_000] }, action: "increase", weightG: kg(48), aimReps: 8, key: "progression.increase_big_jump", extra: { bigJump: true } },
    { name: "آخر العمود → نسخة أصعب", loadType: "machine", target: R(8, 12), planned: 3, last: sets(kg(48), [12, 12, 12]), settings: { availableG: [34_000, 41_000, 48_000] }, action: "harder_variation", weightG: kg(48), key: "progression.max_load" },
    { name: "مساعد: التدرج = مساعدة أقل (30 → 25)", loadType: "assisted", target: R(6, 10), planned: 3, last: sets(kg(30), [10, 10, 10]), action: "increase", weightG: kg(25), aimReps: 6, key: "progression.assisted_less", extra: { bigJump: false } },
    { name: "مساعد عند الصفر → جاهز بدون مساعدة", loadType: "assisted", target: R(6, 10), planned: 3, last: sets(0, [10, 10, 10]), action: "harder_variation", weightG: 0, key: "progression.assisted_done" },
    { name: "مساعد تحت المدى → مساعدة أكثر (30 → 35)", loadType: "assisted", target: R(6, 10), planned: 3, last: sets(kg(30), [4, 4, 3]), action: "reduce", weightG: kg(35), aimReps: 6, key: "progression.assisted_more" },
    { name: "وزن الجسم عند الحد الأعلى → نسخة أصعب", loadType: "bodyweight", target: R(8, 15), planned: 3, last: sets(null, [15, 15, 15]), action: "harder_variation", weightG: null, key: "progression.bodyweight_top" },
    { name: "وزن الجسم وسط المدى → +1", loadType: "bodyweight", target: R(8, 15), planned: 3, last: sets(null, [10, 9, 8]), action: "add_reps", weightG: null, aimReps: 9, key: "progression.add_reps" },
    { name: "وزن الجسم تحت المدى → لا وزن يُنقص", loadType: "bodyweight", target: R(8, 15), planned: 3, last: sets(null, [5, 4, 4]), action: "repeat", weightG: null, aimReps: 8, key: "progression.below_range_no_load" },
    { name: "وزن الجسم + إضافي يبدأ من صفر → +2.5", loadType: "bodyweight_plus", target: R(6, 10), planned: 3, last: sets(0, [10, 10, 10]), action: "increase", weightG: kg(2.5), aimReps: 6, key: "progression.increase" },
    { name: "وقت: كمّل 30 ث → 35", loadType: "time", target: { kind: "time", seconds: 30 }, planned: 3, last: sets(null, [0, 0, 0], 2, { reps: null, durationSec: 30 }), action: "increase_time", key: "progression.time_increase", extra: { durationSec: 35 } },
    { name: "وقت: فوق الدقيقة يزيد 10 ث", loadType: "time", target: { kind: "time", seconds: 60 }, planned: 2, last: sets(null, [0, 0], 2, { reps: null, durationSec: 65 }), action: "increase_time", key: "progression.time_increase", extra: { durationSec: 70 } },
    { name: "وقت: السقف دقيقتان → نسخة أصعب", loadType: "time", target: { kind: "time", seconds: 120 }, planned: 2, last: sets(null, [0, 0], 2, { reps: null, durationSec: 120 }), action: "harder_variation", key: "progression.time_cap", extra: { durationSec: 120 } },
    { name: "وقت: ما كمّل → يثبت", loadType: "time", target: { kind: "time", seconds: 30 }, planned: 3, last: sets(null, [0, 0, 0], 2, { reps: null, durationSec: 25 }), action: "repeat", key: "progression.time_hold", extra: { durationSec: 30 } },
    // 40 × 1.1 = 44 → أقرب 5 م = 45
    { name: "مسافة قصيرة: +10% مقرّبة لـ 5 م", loadType: "distance", target: { kind: "distance", meters: 40 }, planned: 3, last: sets(kg(20), [0, 0, 0], 2, { reps: null, distanceM: 40 }), action: "increase_distance", weightG: kg(20), key: "progression.distance_increase", extra: { distanceM: 45 } },
    // 400 × 1.1 = 440 → أقرب 50 م = 450
    { name: "مسافة طويلة: +10% مقرّبة لـ 50 م", loadType: "distance", target: { kind: "distance", meters: 400 }, planned: 2, last: sets(null, [0, 0], 2, { reps: null, distanceM: 400 }), action: "increase_distance", key: "progression.distance_increase", extra: { distanceM: 450 } },
    { name: "مسافة: ما كمّل → يثبت", loadType: "distance", target: { kind: "distance", meters: 40 }, planned: 3, last: sets(null, [0, 0, 0], 2, { reps: null, distanceM: 30 }), action: "repeat", key: "progression.distance_hold", extra: { distanceM: 40 } },
    { name: "أقصى تكرارات: اكسر رقمك بواحد", loadType: "bodyweight", target: { kind: "amrap" }, planned: 2, last: sets(null, [14, 11]), action: "add_reps", aimReps: 15, key: "progression.amrap_beat" },
    { name: "الإحماء لا يُحسب", loadType: "barbell_total", target: R(8, 12), planned: 3, last: [...sets(kg(20), [10], 5, { kind: "warmup" }), ...sets(kg(60), [12, 12, 12])], action: "increase", weightG: kg(62.5), aimReps: 8, key: "progression.increase" },
    { name: "أوزان مختلطة: المرجع هو الأكثر تكرارًا، وناقص مجموعة → يكمّل", loadType: "barbell_total", target: R(8, 12), planned: 3, last: [...sets(kg(60), [12, 12]), ...sets(kg(55), [12])], action: "repeat", weightG: kg(60), key: "progression.finish_sets" },
  ];

  it.each(cases)("$name", (c) => {
    const s = suggestProgression({ loadType: c.loadType, target: c.target, plannedSets: c.planned, lastSets: c.last, targetRir: c.rir, settings: c.settings });
    expect(s.action).toBe(c.action);
    expect(s.reason.key).toBe(c.key);
    if (c.weightG !== undefined) expect(s.weightG).toBe(c.weightG);
    if (c.aimReps !== undefined) expect(s.aimReps).toBe(c.aimReps);
    if (c.extra?.durationSec !== undefined) expect(s.durationSec).toBe(c.extra.durationSec);
    if (c.extra?.distanceM !== undefined) expect(s.distanceM).toBe(c.extra.distanceM);
    if (c.extra?.bigJump !== undefined) expect(s.bigJump).toBe(c.extra.bigJump);
    for (const v of ["arM", "arF", "en"] as const) expect(formatReason(s.reason, v)).not.toMatch(/[{}]/);
  });

  it("نص السبب العربي كما طلبه المالك", () => {
    const s = suggestProgression({ loadType: "barbell_total", target: R(8, 12), plannedSets: 3, lastSets: sets(kg(60), [12, 12, 12]) });
    expect(formatReason(s.reason, "arM")).toBe("كمّلت الحد الأعلى في كل المجموعات، زد 2.5 كجم وارجع لبداية المدى (8 تكرارات).");
    expect(formatReason(s.reason, "arF")).toBe("كمّلتي الحد الأعلى في كل المجموعات، زيدي 2.5 كجم وارجعي لبداية المدى (8 تكرارات).");
    expect(formatReason(s.reason, "en", { formatWeight: (g) => `${(g / 453.59237).toFixed(1)} lb` })).toContain("Add 5.5 lb");
  });
});

describe("وزن البداية من جلسة التجربة", () => {
  it("60 كجم × 10 وباقي 2 لمدى 8–12", () => {
    // فعلي التجربة = 10 + 2 = 12 → 60 × (1 + 12/30) = 60 × 1.4 = 84
    // فعلي الهدف = 8 + 2 = 10 → 84 ÷ (1 + 10/30) = 84 ÷ 1.3333 = 63 → لأسفل على 2.5 = 62.5
    const r = startingWeightFromTrial({ loadType: "barbell_total", target: R(8, 12), trial: { weightG: kg(60), reps: 10, rir: 2 } });
    expect(r.weightG).toBe(kg(62.5));
    expect(r.reason.key).toBe("progression.start_from_trial");
  });
  it("دمبل 12 كجم × 8 وباقي 1 لمدى 10–15", () => {
    // 12 × (1 + 9/30) = 15.6 ؛ ÷ (1 + 12/30 = 1.4) = 11.14 → لأسفل على 2.5 = 10
    const r = startingWeightFromTrial({ loadType: "dumbbell_each", target: R(10, 15), trial: { weightG: kg(12), reps: 8, rir: 1 } });
    expect(r.weightG).toBe(kg(10));
  });
  it("تكرارات فعلية فوق 15 → نبقي وزن التجربة", () => {
    const r = startingWeightFromTrial({ loadType: "machine", target: R(8, 12), trial: { weightG: kg(40), reps: 15, rir: 3 } });
    expect(r.weightG).toBe(kg(40));
    expect(r.reason.key).toBe("progression.start_keep_trial");
  });
  it("لا يعتمد على الجنس: الدالة لا تأخذ الجنس أصلًا، وبدون تجربة لا وزن", () => {
    const r = startingWeightFromTrial({ loadType: "barbell_total", target: R(8, 12), trial: { weightG: null, reps: null, rir: null } });
    expect(r.weightG).toBeNull();
  });
});

describe("اقتراح المجموعة التالية", () => {
  const next = (loadType: LoadType, weightG: number | null, reps: number, rir: number | null, target = R(6, 10)) =>
    suggestNextSet({ loadType, target, prev: { weightG, reps, rir } });

  it.each([
    // ناقص تكرار واحد → −5%: 100 → 95
    { name: "تحت المدى بتكرار → −5%", s: next("barbell_total", kg(100), 5, 1), action: "reduce", w: kg(95), key: "nextset.below_min" },
    // ناقص 3 → −10%: 100 → 90
    { name: "تحت المدى بثلاثة → −10%", s: next("barbell_total", kg(100), 3, 0), action: "reduce", w: kg(90), key: "nextset.below_min" },
    { name: "سهلة جدًا (RIR 4 والهدف 2) عند الحد الأعلى → يرفع", s: next("barbell_total", kg(100), 10, 4), action: "increase", w: kg(102.5), key: "nextset.too_easy" },
    { name: "عند الفشل قرب الحد الأدنى → −5%", s: next("barbell_total", kg(100), 7, 0), action: "reduce", w: kg(95), key: "nextset.too_hard" },
    { name: "ضمن المدى والهدف → نفس الوزن", s: next("barbell_total", kg(100), 8, 2), action: "keep", w: kg(100), key: "nextset.keep" },
    { name: "RIR غير مسجل وضمن المدى → نفس الوزن", s: next("barbell_total", kg(100), 10, null), action: "keep", w: kg(100), key: "nextset.keep" },
    { name: "مساعد تحت المدى → مساعدة أكثر", s: next("assisted", kg(30), 4, 0), action: "reduce", w: kg(35), key: "nextset.assist_more" },
    { name: "مساعد سهل → مساعدة أقل", s: next("assisted", kg(30), 10, 4), action: "increase", w: kg(25), key: "nextset.assist_less" },
    { name: "وزن الجسم تحت المدى → راحة أطول", s: next("bodyweight", null, 3, 0), action: "keep", w: null, key: "nextset.below_min_no_load" },
    // 20 × 0.95 = 19 → لأسفل = 17.5
    { name: "دمبل: −5% أقل من قفزة → ينزل قفزة كاملة", s: next("dumbbell_each", kg(20), 5, 0), action: "reduce", w: kg(17.5), key: "nextset.below_min" },
  ])("$name", ({ s, action, w, key }) => {
    expect(s.action).toBe(action);
    expect(s.weightG).toBe(w);
    expect(s.reason.key).toBe(key);
  });
});

describe("خصائص عامة (property)", () => {
  // مولّد أرقام حتمي حتى يكون الاختبار قابلًا للإعادة.
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

  it("أي اقتراح وزن: غير سالب، وعلى قفزة ممكنة، والزيادة = قفزة واحدة بالضبط", () => {
    for (let i = 0; i < 2000; i++) {
      const loadType = WEIGHTED_LOAD_TYPES[int(0, WEIGHTED_LOAD_TYPES.length - 1)];
      const settings: LoadSettings = rnd() < 0.3 ? { microLoading: true } : {};
      const inc = resolveIncrementG(loadType, settings);
      const weightG = int(0, 80) * inc;
      const min = int(3, 10);
      const max = min + int(2, 5);
      const reps = [int(1, max + 2), int(1, max + 2), int(1, max + 2)];
      const rirs = [int(0, 4), int(0, 4), int(0, 4)];
      const last = reps.map((r, k) => ({ weightG, reps: r, rir: rirs[k] }));
      const s = suggestProgression({ loadType, target: R(min, max), plannedSets: 3, lastSets: last, settings });
      expect(s.weightG).not.toBeNull();
      const w = s.weightG as number;
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w % inc).toBe(0);
      if (s.action === "increase") {
        expect(Math.abs(w - weightG)).toBe(inc);
        expect(loadType === "assisted" ? w < weightG : w > weightG).toBe(true);
        expect(s.aimReps).toBe(min);
        expect(reps.every((r) => r >= max)).toBe(true);
        expect(rirs.every((r) => r >= 2)).toBe(true);
      }
      if (s.action === "reduce") expect(loadType === "assisted" ? w > weightG : w < weightG).toBe(true);
      if (s.action === "add_reps" || s.action === "repeat") expect(w).toBe(weightG);

      const n = suggestNextSet({ loadType, target: R(min, max), prev: last[0], settings });
      expect(n.weightG as number).toBeGreaterThanOrEqual(0);
      expect((n.weightG as number) % inc).toBe(0);
    }
  });

  it("التقريب دائمًا على الشبكة وغير سالب لكل أنواع الحمل", () => {
    for (let i = 0; i < 1000; i++) {
      const loadType = WEIGHTED_LOAD_TYPES[int(0, WEIGHTED_LOAD_TYPES.length - 1)];
      const raw = int(-5000, 200_000);
      for (const mode of ["nearest", "down", "up"] as const) {
        const w = roundToAchievable(raw, loadType, {}, mode);
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w % DEFAULT_STEP_G[loadType]).toBe(0);
      }
    }
  });
});
