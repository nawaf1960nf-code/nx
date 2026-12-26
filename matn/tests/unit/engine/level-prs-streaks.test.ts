import { describe, expect, it } from "vitest";
import {
  ACHIEVEMENTS,
  REASONS,
  adherence,
  compareFitnessTest,
  compareWeeks,
  comparisonKey,
  computeLevels,
  conservativeStart,
  consistencyLevel,
  detectSetPRs,
  detectVolumePR,
  evaluateAchievements,
  fitnessLevel,
  lastComparableSets,
  levelFromTest,
  monthlySummary,
  nextTestDue,
  performanceLevel,
  requiredSessions,
  scoreHigher,
  scoreLower,
  sessionVolumeG,
  strengthLevel,
  summarizeWeeks,
  tierOf,
  weeklyExerciseIndices,
  weeklyReport,
  weeklyStreak,
  weeklyVolume,
  type PerformanceSet,
  type WeekSummary,
} from "@/lib/engine";
import { LIBRARY, mkSet, sets } from "./fixtures";

describe("المستوى: 4 مكونات منفصلة بتفصيل الحساب", () => {
  it("سلّم النقاط", () => {
    // الأعلى أفضل: نصف معيار المتوسط = 25 ؛ منتصف المتوسط والمتقدم = 75
    expect(scoreHigher(0.5, 1, 1.5)).toBe(25);
    expect(scoreHigher(1, 1, 1.5)).toBe(50);
    expect(scoreHigher(1.25, 1, 1.5)).toBe(75);
    expect(scoreHigher(2, 1, 1.5)).toBe(100);
    expect(scoreHigher(0, 1, 1.5)).toBe(0);
    // الأقل أفضل (جري 3 كم رجال: متوسط 990 ث، متقدم 780 ث، الصفر عند 990 + 210 = 1200)
    expect(scoreLower(1200, 990, 780)).toBe(0);
    expect(scoreLower(1095, 990, 780)).toBe(25); // (1200 − 1095) ÷ 210 × 50
    expect(scoreLower(990, 990, 780)).toBe(50);
    expect(scoreLower(885, 990, 780)).toBe(75);
    expect(scoreLower(700, 990, 780)).toBe(100);
    expect([49.9, 50, 84.9, 85].map(tierOf)).toEqual(["beginner", "intermediate", "intermediate", "advanced"]);
  });

  it("القوة: نسبة e1RM إلى وزن الجسم، والمعيار يختلف حسب الجنس", () => {
    // رجل 80 كجم: بنش 80 → نسبة 1.0 = معيار المتوسط → 50 ؛ سكوات 140 → 1.75 = معيار المتقدم → 100 ؛ المتوسط 75
    const m = strengthLevel({ sex: "male", bodyWeightG: 80_000, lifts: { bench: 80_000, squat: 140_000 } });
    expect(m.score).toBe(75);
    expect(m.tier).toBe("intermediate");
    expect(m.breakdown).toEqual([
      { labelKey: "level.item.squat", value: 1.75, unit: "ratio", points: 100, weight: 1, standards: { intermediate: 1.25, advanced: 1.75 } },
      { labelKey: "level.item.bench", value: 1, unit: "ratio", points: 50, weight: 1, standards: { intermediate: 1, advanced: 1.5 } },
    ]);
    // امرأة 60 كجم: بنش 36 → نسبة 0.6 = معيار المتوسط للنساء → 50
    expect(strengthLevel({ sex: "female", bodyWeightG: 60_000, lifts: { bench: 36_000 } }).score).toBe(50);
    // بدون بيانات → null مع سبب يقول ماذا ينقص
    expect(strengthLevel({ sex: "male", bodyWeightG: null, lifts: { bench: 80_000 } })).toMatchObject({ score: null, tier: null, reason: { key: "level.strength.no_data" } });
    expect(strengthLevel({ sex: "male", bodyWeightG: 80_000, lifts: {} }).score).toBeNull();
  });

  it("اللياقة من الاختبارات المتاحة", () => {
    // رجل: جري 885 ث → 75 ؛ مشي 6 دقائق 600 م → 50 ؛ المتوسط 62.5
    const f = fitnessLevel({ sex: "male", run3kmSec: 885, walk6minM: 600 });
    expect(f.score).toBe(62.5);
    expect(f.breakdown.map((b) => b.points)).toEqual([75, 50]);
    // تجديف نساء: متوسط 270 ث → 50
    expect(fitnessLevel({ sex: "female", row1000mSec: 270 }).score).toBe(50);
    expect(fitnessLevel({ sex: "female" }).score).toBeNull();
  });

  it("الالتزام = 70% حضور + 30% سلسلة", () => {
    // 90 × 0.7 + (6÷12×100 = 50) × 0.3 = 63 + 15 = 78
    const c = consistencyLevel({ adherence: 0.9, streakWeeks: 6, weeksTracked: 12 });
    expect(c.score).toBe(78);
    expect(c.tier).toBe("intermediate");
    // 100 × 0.7 + 100 × 0.3 = 100 (السلسلة بسقف 12)
    expect(consistencyLevel({ adherence: 1, streakWeeks: 30, weeksTracked: 30 }).score).toBe(100);
    expect(consistencyLevel({ adherence: 1, streakWeeks: 1, weeksTracked: 1 }).score).toBeNull();
  });

  it("الأداء = 50% داخل المدى + 50% RIR قريب من الهدف", () => {
    const mk = (reps: number, rir: number | null): PerformanceSet => ({ reps, rir, targetMin: 8, targetMax: 12, targetRir: 2 });
    // 20 مجموعة: 16 داخل المدى (80%) ؛ 10 منها مسجل فيها RIR، و5 ضمن ±1 (50%) → (80 + 50) ÷ 2 = 65
    const list = [
      ...Array.from({ length: 5 }, () => mk(10, 2)),
      ...Array.from({ length: 5 }, () => mk(10, 5)),
      ...Array.from({ length: 6 }, () => mk(13, null)),
      ...Array.from({ length: 4 }, () => mk(6, null)),
    ];
    const p = performanceLevel(list);
    expect(p.score).toBe(65);
    expect(p.breakdown.map((b) => [b.labelKey, b.value])).toEqual([["level.item.in_range", 80], ["level.item.rir_on_target", 50]]);
    // بدون RIR مسجل: بند المدى فقط
    expect(performanceLevel(Array.from({ length: 20 }, () => mk(10, null))).score).toBe(100);
    expect(performanceLevel(list.slice(0, 19)).score).toBeNull();
  });

  it("لا يوجد رقم واحد مجمّع، وكل مكوّن له مفتاح «كيف انحسب»", () => {
    const profile = computeLevels({
      strength: { sex: "male", bodyWeightG: 80_000, lifts: { bench: 80_000 } },
      fitness: { sex: "male" },
      consistency: { adherence: 0.9, streakWeeks: 6, weeksTracked: 12 },
      performance: [],
    });
    expect(Object.keys(profile).sort()).toEqual(["consistency", "fitness", "performance", "strength"]);
    for (const c of [profile.strength, profile.fitness, profile.consistency, profile.performance]) expect(REASONS[c.formulaKey].arM.length).toBeGreaterThan(0);
    expect(profile.fitness.score).toBeNull();
  });

  it("اختبار المستوى → نقطة البداية", () => {
    // رجل: ضغط 12 (1) + بلانك 95 (2) + سكوات 20 (1) + مشي 500 (1) = 5 من 8 → متوسط
    const r = levelFromTest({ sex: "male", pushups: 12, plankSec: 95, squats: 20, walk6minM: 500 });
    expect(r).toMatchObject({ startingLevel: "intermediate", totalPoints: 5, maxPoints: 8 });
    // نفس الأرقام لامرأة: ضغط 12 = 1 (حدّاها 5 و15) → نفس النتيجة ؛ ضغط 15 = 2
    expect(levelFromTest({ sex: "female", pushups: 15, plankSec: 95, squats: 20, walk6minM: 500 }).totalPoints).toBe(6);
    expect(levelFromTest({ sex: "male", pushups: 3, plankSec: 20, squats: 10, walk6minM: 400 }).startingLevel).toBe("beginner");
    expect(levelFromTest({ sex: "male", pushups: 30, plankSec: 120, squats: 45, walk6minM: 650 }).startingLevel).toBe("advanced");
    // ثلاثة اختبارات تكفي (3 نقاط ÷ 3 = 1 → متوسط) ؛ اثنان لا
    expect(levelFromTest({ sex: "male", pushups: 12, plankSec: 40, squats: 20 }).startingLevel).toBe("intermediate");
    expect(levelFromTest({ sex: "male", pushups: 12, plankSec: 40 })).toMatchObject({ startingLevel: null, reason: { key: "leveltest.incomplete" } });
    expect(conservativeStart("advanced", "beginner")).toBe("beginner");
    expect(conservativeStart("beginner", "advanced")).toBe("beginner");
    expect(conservativeStart("intermediate", null)).toBe("intermediate");
  });
});

describe("الأرقام القياسية وسياق المقارنة", () => {
  const prev = sets(100_000, [5, 5, 5], 2, { sessionId: "old", performedAt: "2026-01-01T10:00:00.000Z" });
  const now = (o: Parameters<typeof mkSet>[0]) => mkSet({ sessionId: "new", performedAt: "2026-01-05T10:00:00.000Z", ...o });

  it("رقم وزن + e1RM", () => {
    // السابق: 100×5 → 116.667 ؛ الجديد 102.5×5 → 102.5 × 1.16667 = 119.583
    const prs = detectSetPRs(now({ weightG: 102_500, reps: 5 }), prev);
    expect(prs.map((p) => p.kind)).toEqual(["weight", "e1rm"]);
    expect(prs[1]).toMatchObject({ value: 119_583, previous: 116_667, estimated: true });
    expect(prs[0].estimated).toBe(false);
  });

  it("رقم تكرارات على نفس الوزن", () => {
    // 100×6 → 100 × 1.2 = 120 > 116.667
    const prs = detectSetPRs(now({ weightG: 100_000, reps: 6 }), prev);
    expect(prs.map((p) => p.kind)).toEqual(["reps_at_weight", "e1rm"]);
    expect(prs[0]).toMatchObject({ value: 6, previous: 5 });
  });

  it("تعادل ليس رقمًا، وأول مجموعة خط أساس، والإحماء لا يُحسب", () => {
    expect(detectSetPRs(now({ weightG: 100_000, reps: 5 }), prev)).toEqual([]);
    expect(detectSetPRs(now({ weightG: 100_000, reps: 5 }), [])).toEqual([]);
    expect(detectSetPRs(now({ weightG: 150_000, reps: 5, kind: "warmup" }), prev)).toEqual([]);
    // مجموعة قديمة محذوفة أو إحماء لا تدخل في المقارنة
    const withNoise = [...prev, mkSet({ weightG: 200_000, reps: 5, kind: "warmup", sessionId: "old", performedAt: "2026-01-01T09:00:00.000Z" }), mkSet({ weightG: 200_000, reps: 5, deletedAt: "2026-01-02T00:00:00.000Z", sessionId: "old", performedAt: "2026-01-01T09:00:00.000Z" })];
    expect(detectSetPRs(now({ weightG: 102_500, reps: 5 }), withNoise).map((p) => p.kind)).toEqual(["weight", "e1rm"]);
  });

  it("e1RM لا يُحسب من أكثر من 10 تكرارات", () => {
    // 80×12 بدون سابقة على 80: لا رقم وزن ولا تكرارات ولا e1RM
    expect(detectSetPRs(now({ weightG: 80_000, reps: 12 }), prev)).toEqual([]);
    // 105×11: رقم وزن فقط
    expect(detectSetPRs(now({ weightG: 105_000, reps: 11 }), prev).map((p) => p.kind)).toEqual(["weight"]);
  });

  it("أجهزة: لا مقارنة بين ناديين ولا بين جهازين ولا بين مستخدمين", () => {
    const m = { exerciseId: "leg_press", loadType: "machine" as const };
    const gymA = sets(80_000, [10, 10], 2, { ...m, gymId: "gym-a", machineLabel: "Hammer", sessionId: "a1", performedAt: "2026-01-01T10:00:00.000Z" });
    // أول مرة في نادي ب بوزن أعلى: خط أساس لا رقم قياسي
    const firstB = now({ ...m, gymId: "gym-b", machineLabel: "Hammer", weightG: 120_000, reps: 10 });
    expect(detectSetPRs(firstB, gymA)).toEqual([]);
    // ثاني مرة في نادي ب: يُقارن مع نادي ب فقط (65 > 60 رغم أن نادي أ فيه 80)
    const bHistory = [...gymA, mkSet({ ...m, gymId: "gym-b", machineLabel: "Hammer", weightG: 60_000, reps: 10, sessionId: "b1", performedAt: "2026-01-03T10:00:00.000Z" })];
    expect(detectSetPRs(now({ ...m, gymId: "gym-b", machineLabel: "Hammer", weightG: 65_000, reps: 10 }), bHistory).map((p) => p.kind)).toEqual(["weight", "e1rm"]);
    // نفس النادي وجهاز آخر
    expect(detectSetPRs(now({ ...m, gymId: "gym-a", machineLabel: "Technogym", weightG: 120_000, reps: 10 }), gymA)).toEqual([]);
    // اسم الجهاز لا يتأثر بالمسافات وحالة الأحرف
    expect(detectSetPRs(now({ ...m, gymId: "gym-a", machineLabel: " hammer ", weightG: 85_000, reps: 10 }), gymA).map((p) => p.kind)).toContain("weight");
    // مستخدم آخر
    expect(detectSetPRs(now({ ...m, userId: "u2", gymId: "gym-a", machineLabel: "Hammer", weightG: 120_000, reps: 10 }), gymA)).toEqual([]);
    // البار الحر يُقارن بين النوادي
    expect(comparisonKey(mkSet({ gymId: "gym-a" }))).toBe(comparisonKey(mkSet({ gymId: "gym-b" })));
    expect(comparisonKey(gymA[0])).not.toBe(comparisonKey(firstB));
    expect(lastComparableSets(bHistory, firstB)?.map((s) => s.weightG)).toEqual([60_000]);
    expect(lastComparableSets(gymA, firstB)).toBeNull();
  });

  it("مساعد: مساعدة أقل = رقم ؛ e1RM فقط إذا عُرف وزن الجسم", () => {
    const a = { exerciseId: "assisted_pullup", loadType: "assisted" as const, gymId: "g", machineLabel: "m" };
    const hist = sets(30_000, [8, 8], 2, { ...a, sessionId: "old", performedAt: "2026-01-01T10:00:00.000Z" });
    expect(detectSetPRs(now({ ...a, weightG: 25_000, reps: 8 }), hist).map((p) => p.kind)).toEqual(["weight"]);
    // وزن الجسم 80: (80−25)×(1+8/30) = 69.667 > (80−30)×(1+8/30) = 63.333
    expect(detectSetPRs(now({ ...a, weightG: 25_000, reps: 8 }), hist, { bodyWeightG: 80_000 }).map((p) => p.kind)).toEqual(["weight", "e1rm"]);
    expect(detectSetPRs(now({ ...a, weightG: 35_000, reps: 8 }), hist)).toEqual([]);
  });

  it("وزن الجسم والوقت والمسافة", () => {
    const bw = { exerciseId: "pushup", loadType: "bodyweight" as const, weightG: null };
    expect(detectSetPRs(now({ ...bw, reps: 12 }), sets(null, [10, 9], 2, { ...bw, sessionId: "old", performedAt: "2026-01-01T10:00:00.000Z" })).map((p) => p.kind)).toEqual(["reps"]);
    const tm = { exerciseId: "plank", loadType: "time" as const, weightG: null, reps: null };
    const old = [mkSet({ ...tm, durationSec: 60, sessionId: "old", performedAt: "2026-01-01T10:00:00.000Z" })];
    expect(detectSetPRs(now({ ...tm, durationSec: 75 }), old).map((p) => p.kind)).toEqual(["duration"]);
    expect(detectSetPRs(now({ ...tm, durationSec: 60 }), old)).toEqual([]);
  });

  it("رقم الحجم للجلسة", () => {
    // السابق 3 × (100 × 5) = 1500 كجم ؛ الجديد 100×5 + 100×5 + 100×6 = 1600 كجم
    const current = sets(100_000, [5, 5, 6], 2, { sessionId: "new", performedAt: "2026-01-05T10:00:00.000Z" });
    expect(sessionVolumeG(current)).toBe(1_600_000);
    expect(detectVolumePR(current, prev)).toMatchObject({ kind: "volume", value: 1_600_000, previous: 1_500_000 });
    expect(detectVolumePR(sets(100_000, [5, 5, 5], 2, { sessionId: "new" }), prev)).toBeNull();
    expect(detectVolumePR(current, [])).toBeNull();
  });
});

describe("الالتزام والسلسلة والإنجازات", () => {
  it("المطلوب للأسبوع = ⌈80% من المخطط⌉", () => {
    // 2→2 (1.6)، 3→3 (2.4)، 4→4 (3.2)، 5→4 (4.0)، 6→5 (4.8)
    expect([2, 3, 4, 5, 6].map(requiredSessions)).toEqual([2, 3, 4, 4, 5]);
  });

  const W = (weekStart: string, done: number, extra: Partial<WeekSummary> = {}): WeekSummary => ({ weekStart, planned: 5, done, ...extra });

  it("أيام الراحة لا تكسر السلسلة: العدّ بالأسابيع", () => {
    const weeks = [W("2026-01-03", 5), W("2026-01-10", 4), W("2026-01-17", 2), W("2026-01-24", 4), W("2026-01-31", 5), W("2026-02-07", 1)];
    // الأسبوع الجاري (7 فبراير) لم ينتهِ فلا يكسر
    expect(weeklyStreak(weeks, "2026-02-07")).toEqual({ current: 2, best: 2 });
    // لو كان أسبوعًا منتهيًا لكسرها
    expect(weeklyStreak(weeks, "2026-02-14")).toEqual({ current: 0, best: 2 });
  });

  it("الأسبوع المعذور لا يكسر ولا يُعدّ", () => {
    const weeks = [W("2026-01-03", 5), W("2026-01-10", 0, { excused: true }), W("2026-01-17", 4)];
    expect(weeklyStreak(weeks, "2026-01-24")).toEqual({ current: 2, best: 2 });
  });

  it("نسبة الالتزام بسقف المخطط", () => {
    // مخطط 4 × 3 = 12 ؛ منجز 4 + 2 + min(5,4) = 10 → 0.8333
    const weeks = [4, 2, 5].map((done, i) => ({ weekStart: `2026-01-0${i + 1}`, planned: 4, done }));
    expect(adherence(weeks)).toBeCloseTo(10 / 12, 10);
    expect(adherence([])).toBeNull();
    expect(adherence([{ weekStart: "2026-01-03", planned: 4, done: 0, excused: true }])).toBeNull();
  });

  it("ملخص الأسابيع من تواريخ الجلسات", () => {
    const weeks = summarizeWeeks({
      // السبت 3 والاثنين 5 (مرتين في نفس اليوم = جلسة) ثم الأحد 11
      sessionDates: ["2026-01-03", "2026-01-05", "2026-01-05", "2026-01-11"],
      plannedPerWeek: 3,
      from: "2026-01-04",
      to: "2026-01-12",
      excusedWeekStarts: ["2026-01-10"],
    });
    expect(weeks).toEqual([
      { weekStart: "2026-01-03", planned: 3, done: 2 },
      { weekStart: "2026-01-10", planned: 3, done: 1, excused: true },
    ]);
  });

  it("الإنجازات على أشياء حقيقية ولا تُسحب", () => {
    const zero = { completedSessions: 0, prCount: 0, currentStreakWeeks: 0, bestStreakWeeks: 0, fitnessTestsDone: 0, fitnessTestsImproved: 0 };
    expect(evaluateAchievements(zero)).toEqual({ earned: [], newly: [] });
    const a = evaluateAchievements({ ...zero, completedSessions: 12, prCount: 1, currentStreakWeeks: 12, bestStreakWeeks: 12 });
    expect(a.earned).toEqual(["first_workout", "workouts_10", "first_pr", "streak_4_weeks", "streak_12_weeks"]);
    // السلسلة انكسرت لاحقًا: الإنجاز يبقى، والجديد فقط ما لم يُكتسب قبل
    const b = evaluateAchievements({ ...zero, completedSessions: 50, prCount: 1, currentStreakWeeks: 0, bestStreakWeeks: 0 }, a.earned);
    expect(b.earned).toContain("streak_12_weeks");
    expect(b.newly).toEqual(["workouts_50"]);
    for (const def of ACHIEVEMENTS) expect(REASONS[def.titleKey as keyof typeof REASONS]).toBeDefined();
  });
});

describe("التقارير واختبارات اللياقة", () => {
  it("مؤشرات الأسبوع والمقارنة", () => {
    const wk = (w: number, reps: number, session: string) => sets(w, [reps, reps], 2, { sessionId: session });
    const prevWeek = [...wk(100_000, 5, "p1"), ...sets(60_000, [10], 2, { exerciseId: "squat", sessionId: "p1" }), ...sets(40_000, [10], 2, { exerciseId: "ohp", sessionId: "p1" })];
    const thisWeek = [...wk(100_000, 6, "c1"), ...wk(90_000, 5, "c2"), ...sets(60_000, [10], 2, { exerciseId: "squat", sessionId: "c1" }), ...sets(37_500, [10], 2, { exerciseId: "ohp", sessionId: "c1" })];
    const changes = compareWeeks(weeklyExerciseIndices(thisWeek), weeklyExerciseIndices(prevWeek));
    const of = (id: string) => changes.find((c) => c.exerciseId === id);
    // بنش: أفضل جلسة 100×6 = 120 مقابل 100×5 = 116.667 → +2.86%
    expect(of("bb_bench")?.status).toBe("improved");
    expect(of("bb_bench")?.change).toBeCloseTo(120 / 116.6667 - 1, 4);
    expect(of("squat")?.status).toBe("stalled");
    // ضغط كتف: 37.5 مقابل 40 → −6.25%
    expect(of("ohp")?.status).toBe("declined");
  });

  const okVolume = weeklyVolume([], LIBRARY, "intermediate").map((v) => ({ ...v, status: "ok" as const }));
  const change = (id: string, c: number, status: "improved" | "stalled" | "declined") => ({ exerciseId: id, contextKey: id, change: c, status });

  it("أهم شي واحد بالأولوية", () => {
    const base = { planned: 4, done: 4, changes: [], volume: okVolume, prCount: 0 };
    expect(weeklyReport(base).focus.kind).toBe("keep_going");
    // 2 من 4 = 50% < 75%
    expect(weeklyReport({ ...base, done: 2, changes: [change("a", -0.1, "declined"), change("b", -0.1, "declined")] }).focus.kind).toBe("attendance");
    expect(weeklyReport({ ...base, changes: [change("a", -0.1, "declined"), change("b", -0.05, "declined")] }).focus.kind).toBe("recovery");
    expect(weeklyReport({ ...base, changes: [change("a", -0.1, "declined")], avgReadiness: 5 }).focus.kind).toBe("recovery");
    const lowVolume = okVolume.map((v) => (v.muscle === "quads" ? { ...v, sets: 4, status: "low" as const } : v.muscle === "chest" ? { ...v, sets: 8, status: "low" as const } : v));
    const low = weeklyReport({ ...base, volume: lowVolume, plateauExerciseIds: ["bb_bench"] });
    // الأبعد عن الحد الأدنى أولًا: الفخذ (4) قبل الصدر (8)
    expect(low.focus).toEqual({ kind: "volume_low", reason: { key: "report.focus.volume_low", vars: { muscle: "quads", sets: 4, min: 10 } } });
    expect(low.lowVolume).toEqual(["quads", "chest"]);
    expect(weeklyReport({ ...base, plateauExerciseIds: ["bb_bench"] }).focus.kind).toBe("plateau");
    const highVolume = okVolume.map((v) => (v.muscle === "chest" ? { ...v, sets: 24, status: "high" as const } : v));
    expect(weeklyReport({ ...base, volume: highVolume }).focus.kind).toBe("volume_high");
  });

  it("التقرير يفرز ما تحسّن وما ثبت وما تراجع", () => {
    const r = weeklyReport({
      planned: 4,
      done: 5,
      changes: [change("a", 0.02, "improved"), change("b", 0.05, "improved"), change("c", 0, "stalled"), change("d", -0.04, "declined")],
      volume: okVolume,
      prCount: 3,
    });
    expect(r.improved.map((c) => c.exerciseId)).toEqual(["b", "a"]);
    expect(r.stalled.map((c) => c.exerciseId)).toEqual(["c"]);
    expect(r.declined.map((c) => c.exerciseId)).toEqual(["d"]);
    expect(r.adherence).toBe(1);
    expect(r.prCount).toBe(3);
  });

  it("الملخص الشهري", () => {
    const m = monthlySummary({
      weeks: [
        { planned: 4, done: 4, prCount: 2, workSets: 60 },
        { planned: 4, done: 3, prCount: 0, workSets: 45 },
        { planned: 4, done: 0, prCount: 0, workSets: 0, excused: true },
        { planned: 4, done: 5, prCount: 1, workSets: 70 },
      ],
      exercises: [
        { exerciseId: "bb_bench", firstIndex: 100, lastIndex: 104 },
        { exerciseId: "squat", firstIndex: 100, lastIndex: 108 },
        { exerciseId: "ohp", firstIndex: 100, lastIndex: 99 },
      ],
      weightAvgStartG: 80_000,
      weightAvgEndG: 79_200,
    });
    // المخطط بدون الأسبوع المعذور = 12 ؛ المنجز بالسقف 4 + 3 + 4 = 11 → 0.9167
    expect(m).toMatchObject({ sessionsDone: 12, sessionsPlanned: 12, totalWorkSets: 175, prCount: 3, weightChangeG: -800 });
    expect(m.adherence).toBeCloseTo(11 / 12, 10);
    expect(m.bestImprovement?.exerciseId).toBe("squat");
    expect(m.bestImprovement?.change).toBeCloseTo(0.08, 10);
    expect(m.highlight).toEqual({ key: "report.month.best_improvement", vars: { exerciseId: "squat", pct: 8 } });
    expect(monthlySummary({ weeks: [], exercises: [] }).highlight.key).toBe("report.month.empty");
  });

  it("مقارنة اختبارات اللياقة حسب اتجاه كل اختبار", () => {
    // تجديف: 240 → 228 ث = أسرع 5%
    const row = compareFitnessTest({ kind: "row_1000m", date: "2026-01-01", value: 240 }, { kind: "row_1000m", date: "2026-01-29", value: 228 });
    expect(row).toMatchObject({ outcome: "improved", delta: -12 });
    expect(row.improvementRatio).toBeCloseTo(0.05, 10);
    // جري: 900 → 945 ث = أبطأ 5%
    expect(compareFitnessTest({ kind: "run_3km", date: "2026-01-01", value: 900 }, { kind: "run_3km", date: "2026-01-29", value: 945 }).outcome).toBe("worse");
    // ضغط: 20 → 24 = +20%
    const push = compareFitnessTest({ kind: "pushups", date: "2026-01-01", value: 20 }, { kind: "pushups", date: "2026-02-26", value: 24 });
    expect(push.outcome).toBe("improved");
    expect(push.reason.vars).toMatchObject({ pct: 20 });
    expect(compareFitnessTest({ kind: "plank", date: "2026-01-01", value: 60 }, { kind: "plank", date: "2026-02-26", value: 60 }).outcome).toBe("same");
    expect(compareFitnessTest(null, { kind: "plank", date: "2026-01-01", value: 60 }).outcome).toBe("first");
    // مشي المزارع بوزن مختلف لا يُقارن
    expect(compareFitnessTest({ kind: "farmer_carry", date: "2026-01-01", value: 40, weightG: 20_000 }, { kind: "farmer_carry", date: "2026-01-29", value: 30, weightG: 30_000 }).outcome).toBe("not_comparable");
    expect(compareFitnessTest({ kind: "farmer_carry", date: "2026-01-01", value: 40, weightG: 20_000 }, { kind: "farmer_carry", date: "2026-01-29", value: 50, weightG: 20_000 }).outcome).toBe("improved");
  });

  it("موعد الاختبار القادم: 4 أسابيع للياقة و8 للمستوى", () => {
    expect(nextTestDue("row_1000m", "2026-01-01", "2026-01-20")).toEqual({ due: false, dueDate: "2026-01-29", daysLeft: 9 });
    expect(nextTestDue("row_1000m", "2026-01-01", "2026-01-29")).toMatchObject({ due: true, daysLeft: 0 });
    expect(nextTestDue("pushups", "2026-01-01", "2026-01-29")).toEqual({ due: false, dueDate: "2026-02-26", daysLeft: 28 });
    expect(nextTestDue("run_3km", null, "2026-01-29")).toMatchObject({ due: true });
  });
});
