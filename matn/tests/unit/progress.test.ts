import { describe, expect, it } from "vitest";
import type { BodyMetric, FitnessTest, LoadType, ReadinessLog, SetLog, SyncMeta, WorkoutSession } from "@/lib/domain/types";
import {
  averageAt,
  bodyTrend,
  buildDeload,
  buildExerciseProgress,
  buildOverview,
  buildWeeklyReport,
  clockToSeconds,
  collectPRs,
  frameFor,
  fromMm,
  inferPrescription,
  isSaneBodyWeight,
  listExerciseContexts,
  measurementTrends,
  plateauFor,
  readinessAverage,
  reportRange,
  scheduledKinds,
  testCards,
  testHistory,
  toMm,
  weekIndexOf,
  type MuscleSource,
  type WeekFrame,
} from "@/lib/progress";

/* كل الأرقام المتوقعة هنا محسوبة باليد من المعادلات في docs/engine.md. */

const toLocalDate = (at: string) => at.slice(0, 10);
let seq = 0;
function meta(id?: string): SyncMeta {
  seq++;
  return { id: id ?? `r${seq}`, userId: "u", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", deviceId: "d", rev: 1, baseServerRev: null, deletedAt: null, sync: "local" };
}
function session(date: string, extra: Partial<WorkoutSession> = {}): WorkoutSession {
  return { ...meta(`s-${date}`), programId: null, dayId: null, weekIndex: null, title: `يوم ${date}`, startedAt: `${date}T10:00:00.000Z`, endedAt: `${date}T11:00:00.000Z`, status: "done", gymId: null, readiness: null, ...extra };
}
function set(date: string, exerciseId: string, kg: number, reps: number, extra: Partial<SetLog> = {}): SetLog {
  const loadType: LoadType = exerciseId === "lat_pulldown" ? "cable" : exerciseId === "leg_press" ? "machine" : "barbell_total";
  return {
    ...meta(),
    sessionId: `s-${date}`,
    exerciseId,
    itemId: null,
    blockId: null,
    setIndex: seq,
    kind: "work",
    loadType,
    weightG: kg * 1000,
    enteredValue: kg,
    enteredUnit: "kg",
    reps,
    rir: 2,
    durationSec: null,
    distanceM: null,
    machineLabel: null,
    gymId: null,
    performedAt: `${date}T10:${String(10 + (seq % 40)).padStart(2, "0")}:00.000Z`,
    ...extra,
  };
}
function metric(date: string, weightG: number | null, mm: BodyMetric["measurementsMm"] = {}): BodyMetric {
  return { ...meta(), date, measuredAt: `${date}T07:00:00.000Z`, weightG, measurementsMm: mm, bodyFatPermille: null };
}
function readiness(date: string, sleep: 1 | 2 | 3, fatigue: 1 | 2 | 3, soreness: 1 | 2 | 3): ReadinessLog {
  return { ...meta(), date, readiness: { sleep, fatigue, soreness }, sessionId: null };
}
function fitness(date: string, testId: string, value: number, weightG?: number): FitnessTest {
  return { ...meta(), testId, performedAt: `${date}T09:00:00.000Z`, value, unit: "sec", ...(weightG ? { details: { weightG } } : {}) };
}

const EXERCISES: MuscleSource[] = [
  { id: "bb_bench", primary: ["chest"], secondary: ["front_delts", "triceps"] },
  { id: "lat_pulldown", primary: ["lats"], secondary: ["biceps", "upper_back"] },
  { id: "leg_press", primary: ["quads"], secondary: ["glutes"] },
];

/** برنامج يبدأ الجمعة 2026-03-06 بستة أيام في الأسبوع. */
const FRAME: WeekFrame = { anchor: "2026-03-06", plannedPerWeek: 6 };
const TODAY = "2026-03-28"; // الأسبوع الرابع (رقم 3): 03-27 .. 04-02

const SESSIONS = [
  ...["2026-03-06", "2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10"].map((d) => session(d)), // الأسبوع 0: خمسة أيام
  ...["2026-03-13", "2026-03-14"].map((d) => session(d)), // الأسبوع 1: يومان
  ...["2026-03-20", "2026-03-21", "2026-03-22", "2026-03-23", "2026-03-24"].map((d) => session(d)), // الأسبوع 2: خمسة
  session("2026-03-27"), // الأسبوع 3 (الجاري): يوم
];

const SETS = [
  set("2026-03-06", "bb_bench", 60, 8),
  set("2026-03-06", "bb_bench", 60, 8),
  set("2026-03-13", "bb_bench", 62.5, 8),
  set("2026-03-20", "bb_bench", 62.5, 9),
  set("2026-03-27", "bb_bench", 62.5, 9),
  set("2026-03-27", "bb_bench", 62.5, 8),
  set("2026-03-27", "lat_pulldown", 40, 10),
  set("2026-03-27", "lat_pulldown", 40, 10),
  set("2026-03-27", "lat_pulldown", 40, 10),
];

describe("إطار الأسابيع", () => {
  it("مع برنامج: الأسبوع يبدأ يوم بداية البرنامج", () => {
    expect(weekIndexOf(FRAME, "2026-03-06")).toBe(0);
    expect(weekIndexOf(FRAME, "2026-03-12")).toBe(0);
    expect(weekIndexOf(FRAME, "2026-03-13")).toBe(1);
    expect(weekIndexOf(FRAME, TODAY)).toBe(3);
    expect(weekIndexOf(FRAME, "2026-03-05")).toBe(-1);
  });

  it("بدون برنامج: أسبوع يبدأ السبت وبلا خطة", () => {
    expect(frameFor(null, "2026-03-27")).toEqual({ anchor: "2026-03-21", plannedPerWeek: 0 });
    expect(frameFor(null, "2026-03-28")).toEqual({ anchor: "2026-03-28", plannedPerWeek: 0 });
    expect(frameFor({ startedOn: "2026-03-06", plannedPerWeek: 6 }, TODAY)).toEqual(FRAME);
  });
});

describe("النظرة العامة", () => {
  const overview = buildOverview({ today: TODAY, frame: FRAME, sessions: SESSIONS, sets: SETS, exercises: EXERCISES, level: "intermediate", toLocalDate });

  it("هذا الأسبوع مقابل الخطة", () => {
    expect(overview.week).toEqual({ index: 3, start: "2026-03-27", end: "2026-04-02", planned: 6, done: 1, remaining: 5 });
    expect(overview.totalSessions).toBe(13);
  });

  it("السلسلة: 5 من 6 يحقق الأسبوع (⌈4.8⌉ = 5)، ويومان لا، والأسبوع الجاري لا يكسر", () => {
    // الأسابيع: محقق، غير محقق، محقق، جارٍ غير محقق ← السلسلة الحالية 1 والأفضل 1.
    expect(overview.streak).toEqual({ current: 1, best: 1 });
  });

  it("الالتزام على الأسابيع المكتملة فقط: (5 + 2 + 5) ÷ 18", () => {
    expect(overview.completedWeeks).toBe(3);
    expect(overview.adherence).toBeCloseTo(12 / 18, 10);
  });

  it("حجم العضلات لهذا الأسبوع: 1 للأساسية و0.5 للمساعدة", () => {
    // بنش مجموعتان + سحب 3 مجموعات.
    expect(overview.volume.totalSets).toBe(5);
    expect(overview.volume.rows.map((r) => [r.muscle, r.sets])).toEqual([
      ["lats", 3],
      ["chest", 2],
      ["biceps", 1.5],
      ["upper_back", 1.5],
      ["front_delts", 1],
      ["triceps", 1],
    ]);
    expect(overview.volume.range).toEqual({ min: 10, max: 20 });
    expect(overview.volume.flags.map((f) => f.status)).toEqual(Array(6).fill("low"));
    expect(overview.volume.flags[0].reason).toEqual({ key: "volume.low", vars: { muscle: "lats", sets: 3, min: 10 } });
  });

  it("الأرقام القياسية: أول مرة خط أساس، ثم وزن أعلى، ثم تكرارات أكثر على نفس الوزن", () => {
    expect(overview.prTotal).toBe(2);
    expect(overview.prs.map((p) => [p.date, p.pr.kind, p.pr.value, p.pr.previous])).toEqual([
      ["2026-03-20", "reps_at_weight", 9, 8],
      ["2026-03-13", "weight", 62500, 60000],
    ]);
  });

  it("بدون خطة: لا سلسلة ولا التزام، والعدّ يبقى", () => {
    const free = buildOverview({ today: TODAY, frame: frameFor(null, TODAY), sessions: SESSIONS, sets: SETS, exercises: EXERCISES, level: "intermediate", toLocalDate });
    expect(free.streak).toBeNull();
    expect(free.adherence).toBeNull();
    expect(free.week.planned).toBe(0);
    expect(free.week.done).toBe(0); // السبت 03-28 أول يوم في أسبوعه
  });

  it("مستخدم جديد: كل شي فاضي بلا أرقام وهمية", () => {
    const empty = buildOverview({ today: TODAY, frame: FRAME, sessions: [], sets: [], exercises: EXERCISES, level: "intermediate", toLocalDate });
    expect(empty.hasData).toBe(false);
    expect(empty.volume.rows).toEqual([]);
    expect(empty.prs).toEqual([]);
    expect(empty.streak).toEqual({ current: 0, best: 0 });
  });

  it("المحذوف والإحماء والجلسة غير المنتهية لا تُحسب", () => {
    const sessions = [session("2026-03-27"), session("2026-03-28", { status: "active", endedAt: null }), session("2026-03-29", { deletedAt: "2026-03-29T12:00:00.000Z" })];
    const sets = [set("2026-03-27", "bb_bench", 60, 8), set("2026-03-27", "bb_bench", 20, 10, { kind: "warmup" }), set("2026-03-27", "bb_bench", 60, 8, { deletedAt: "2026-03-27T12:00:00.000Z" }), set("2026-03-27", "block:c1", 0, 0, { durationSec: 300 })];
    const o = buildOverview({ today: "2026-03-29", frame: FRAME, sessions, sets, exercises: EXERCISES, level: "intermediate", toLocalDate });
    expect(o.week.done).toBe(1);
    expect(o.volume.totalSets).toBe(1);
    expect(o.volume.rows.find((r) => r.muscle === "chest")?.sets).toBe(1);
  });
});

describe("تطور التمرين", () => {
  const contexts = listExerciseContexts(SETS);
  const bench = contexts.find((c) => c.exerciseId === "bb_bench")!;
  const progress = buildExerciseProgress(SETS, bench, toLocalDate);

  it("قائمة التمارين التي لها سجل، الأحدث أولًا", () => {
    expect(contexts.map((c) => [c.exerciseId, c.sessions])).toEqual([
      ["lat_pulldown", 1],
      ["bb_bench", 4],
    ]);
  });

  it("الحد الأقصى التقديري لكل جلسة (Epley: الوزن × (1 + التكرارات ÷ 30))", () => {
    // 60×8 = 76,000 جم · 62.5×8 = 79,166.67 ← 79,167 · 62.5×9 = 81,250.
    expect(progress.metric).toBe("e1rm");
    expect(progress.points.map((p) => [p.date, p.value])).toEqual([
      ["2026-03-06", 76000],
      ["2026-03-13", 79167],
      ["2026-03-20", 81250],
      ["2026-03-27", 81250],
    ]);
    expect(progress.change?.ratio).toBeCloseTo(81250 / 76000 - 1, 10); // +6.9%
    expect(progress.recent.map((p) => p.date)).toEqual(["2026-03-27", "2026-03-20", "2026-03-13", "2026-03-06"]);
  });

  it("أفضل المجموعات", () => {
    expect([progress.best.heaviest?.set.weightG, progress.best.heaviest?.set.reps, progress.best.heaviest?.date]).toEqual([62500, 9, "2026-03-20"]);
    expect([progress.best.e1rm?.e1rmG, progress.best.e1rm?.date]).toEqual([81250, "2026-03-20"]);
    expect(progress.best.mostReps?.set.reps).toBe(9);
  });

  it("أفضل مؤشر لكل أسبوع (يبدأ السبت) ولا ثبات مع تحسّن", () => {
    expect(progress.weeklyBest.map((w) => w.weekStart)).toEqual(["2026-02-28", "2026-03-07", "2026-03-14", "2026-03-21"]);
    expect(progress.weeklyBest.map((w) => Math.round(w.index))).toEqual([76000, 79167, 81250, 81250]);
    // آخر 3: 79,167 ثم 81,250 و81,250؛ 81,250 > 79,167 × 1.01 فليس ثباتًا.
    const result = plateauFor(progress, { prescription: { target: { kind: "reps", min: 6, max: 8 }, sets: 4, source: "program" } });
    expect(result).toEqual({ plateau: false, change: null, reason: null });
  });

  it("ثبات 3 أسابيع: تغيير واحد فقط وبسببه", () => {
    const flat = [set("2026-03-06", "bb_bench", 100, 5), set("2026-03-13", "bb_bench", 100, 5), set("2026-03-20", "bb_bench", 100, 5)];
    const p = buildExerciseProgress(flat, listExerciseContexts(flat)[0], toLocalDate);
    const prescription = { target: { kind: "reps" as const, min: 5, max: 8 }, sets: 3, source: "program" as const };
    // بار: أصغر قفزة 0.5 كجم أصغر من العادية 2.5 ← قفزات صغيرة أولًا.
    expect(plateauFor(p, { prescription })).toEqual({ plateau: true, change: { kind: "micro_load", incrementG: 500 }, reason: { key: "plateau.micro_load", vars: { weeks: 3, deltaW: 500 } } });
    // القفزات الصغيرة مفعّلة أصلًا ← إضافة مجموعة (3 ← 4).
    expect(plateauFor(p, { prescription, settings: { microLoading: true } }).change).toEqual({ kind: "add_set", sets: 4 });
    // حجم العضلة مرتفع ← تغيير المدى: 5–8 يصير 8–12.
    expect(plateauFor(p, { prescription, settings: { microLoading: true }, muscleVolumeHigh: true }).change).toEqual({ kind: "change_rep_range", target: { kind: "reps", min: 8, max: 12 } });
    // أسبوعان فقط: لا حكم.
    const two = buildExerciseProgress(flat.slice(0, 2), listExerciseContexts(flat.slice(0, 2))[0], toLocalDate);
    expect(plateauFor(two, { prescription }).plateau).toBe(false);
  });

  it("الأجهزة تُفصل حسب الجهاز والنادي، والبار لا", () => {
    const sets = [
      set("2026-03-06", "leg_press", 100, 10, { gymId: "g1", machineLabel: "A" }),
      set("2026-03-13", "leg_press", 140, 10, { gymId: "g2", machineLabel: "A" }),
      set("2026-03-20", "leg_press", 105, 10, { gymId: "g1", machineLabel: " a " }),
      set("2026-03-06", "bb_bench", 60, 8, { gymId: "g1" }),
      set("2026-03-13", "bb_bench", 62.5, 8, { gymId: "g2" }),
    ];
    const ctx = listExerciseContexts(sets);
    expect(ctx.filter((c) => c.exerciseId === "leg_press").map((c) => [c.gymId, c.sessions])).toEqual([
      ["g1", 2],
      ["g2", 1],
    ]);
    expect(ctx.filter((c) => c.exerciseId === "bb_bench")).toHaveLength(1);
    expect(ctx.find((c) => c.exerciseId === "bb_bench")?.gymId).toBeNull();
    // 140 في نادٍ آخر ليس رقمًا قياسيًا على 100؛ و105 على نفس الجهاز رقم قياسي.
    expect(collectPRs(sets, toLocalDate).map((p) => [p.exerciseId, p.date, p.pr.kind])).toEqual([
      ["bb_bench", "2026-03-13", "weight"],
      ["leg_press", "2026-03-20", "weight"],
    ]);
  });

  it("فوق 10 تكرارات لا حد أقصى تقديري: المقياس يصير أعلى وزن", () => {
    const sets = [set("2026-03-06", "bb_bench", 40, 15), set("2026-03-13", "bb_bench", 42.5, 12)];
    const p = buildExerciseProgress(sets, listExerciseContexts(sets)[0], toLocalDate);
    expect(p.metric).toBe("weight");
    expect(p.points.map((x) => x.value)).toEqual([40000, 42500]);
    expect(p.best.e1rm).toBeNull();
  });

  it("وصفة تقريبية من آخر جلسة", () => {
    expect(inferPrescription(SETS.slice(4, 6))).toEqual({ target: { kind: "reps", min: 8, max: 9 }, sets: 2, source: "inferred" });
  });
});

describe("قياسات الجسم", () => {
  it("متوسط 7 أيام وسرعة التغير: نزول 1.5% في الأسبوع أسرع من الحد", () => {
    const t = bodyTrend([metric("2026-03-15", 77600), metric("2026-03-01", 80000), metric("2026-03-08", 78800)]);
    expect(t.points.map((p) => p.date)).toEqual(["2026-03-01", "2026-03-08", "2026-03-15"]);
    expect(t.averages.map((a) => a.avgG)).toEqual([80000, 78800, 77600]);
    expect(t.latest?.weightG).toBe(77600);
    expect(t.totalChangeG).toBe(-2400);
    // (77,600 − 80,000) ÷ 14 يوم × 7 = −1,200 جم/أسبوع = −1.5% من 80,000.
    expect(t.rate?.weeklyChangeG).toBe(-1200);
    expect(t.rate?.weeklyRatio).toBeCloseTo(-0.015, 10);
    expect(t.rate?.tooFast).toBe(true);
    expect(t.rate?.reason).toEqual({ key: "nutrition.losing_too_fast", vars: { pct: 1.5 } });
  });

  it("نزول 0.5% في الأسبوع ضمن الحد الآمن", () => {
    const t = bodyTrend([metric("2026-03-01", 80000), metric("2026-03-15", 79200)]);
    expect(t.rate?.weeklyChangeG).toBe(-400);
    expect(t.rate?.tooFast).toBe(false);
    expect(t.rate?.reason).toEqual({ key: "nutrition.rate_ok", vars: { pct: 0.5 } });
  });

  it("أقل من 7 أيام بين القياسين: لا سرعة تغير", () => {
    expect(bodyTrend([metric("2026-03-01", 80000), metric("2026-03-05", 79000)]).rate).toBeNull();
    expect(bodyTrend([metric("2026-03-01", 80000)]).rate).toBeNull();
    expect(bodyTrend([]).latest).toBeNull();
  });

  it("قياسان في نفس اليوم يؤخذ متوسطهما، والمحذوف يُتجاهل", () => {
    const deleted = { ...metric("2026-03-01", 99000), deletedAt: "2026-03-02T00:00:00.000Z" };
    const t = bodyTrend([metric("2026-03-01", 80000), metric("2026-03-01", 80400), deleted]);
    expect(t.averages).toEqual([{ date: "2026-03-01", avgG: 80200, n: 1 }]);
    expect(t.points).toHaveLength(2);
  });

  it("المحيطات: آخر قياس والفرق عن السابق", () => {
    const rows = [metric("2026-03-01", 80000, { waist: 850 }), metric("2026-03-08", 79000), metric("2026-03-15", 78000, { waist: 840, chest: 1000 })];
    expect(measurementTrends(rows)).toEqual([
      { site: "waist", latestMm: 840, date: "2026-03-15", changeMm: -10 },
      { site: "chest", latestMm: 1000, date: "2026-03-15", changeMm: null },
    ]);
  });

  it("تحويل الطول والحدود المعقولة للوزن", () => {
    expect(toMm(85, "cm")).toBe(850);
    expect(toMm(33.5, "in")).toBe(851); // 33.5 × 25.4 = 850.9
    expect(fromMm(851, "in")).toBe(33.5);
    expect(fromMm(845, "cm")).toBe(84.5);
    expect(isSaneBodyWeight(19_999)).toBe(false);
    expect(isSaneBodyWeight(20_000)).toBe(true);
    expect(isSaneBodyWeight(400_001)).toBe(false);
  });

  it("averageAt: آخر متوسط حتى تاريخ معيّن", () => {
    const { averages } = bodyTrend([metric("2026-03-08", 80000), metric("2026-03-15", 79000)]);
    expect(averageAt(averages, "2026-03-12")?.avgG).toBe(80000);
    expect(averageAt(averages, "2026-03-19", "2026-03-13")?.avgG).toBe(79000);
    expect(averageAt(averages, "2026-03-12", "2026-03-09")).toBeNull();
  });
});

describe("اختبارات اللياقة", () => {
  const tests = [fitness("2026-03-06", "row_1000m", 240), fitness("2026-04-03", "row_1000m", 230), fitness("2026-03-06", "farmer_carry", 60, 24000), fitness("2026-04-03", "farmer_carry", 70, 28000), fitness("2026-03-06", "unknown_test", 5)];

  it("التجديف: الوقت الأقل أفضل، والتحسن 10 ÷ 240 = 4.2%", () => {
    const h = testHistory(tests, "row_1000m", toLocalDate);
    expect(h.map((e) => e.comparison.outcome)).toEqual(["first", "improved"]);
    expect(h[1].comparison.delta).toBe(-10);
    expect(h[1].comparison.improvementRatio).toBeCloseTo(10 / 240, 10);
    expect(h[1].comparison.reason).toEqual({ key: "test.improved", vars: { kind: "row_1000m", pct: 4.2, delta: 10 } });
  });

  it("مشي المزارع بوزن مختلف لا يُقارن", () => {
    const h = testHistory(tests, "farmer_carry", toLocalDate);
    expect(h[1].result.weightG).toBe(28000);
    expect(h[1].comparison.outcome).toBe("not_comparable");
  });

  it("البطاقات: الموعد القادم بعد 4 أسابيع، والمجدول من البرنامج", () => {
    const cards = testCards(tests, "2026-04-10", toLocalDate, scheduledKinds([{ test: "fitness", week: 1, when: "any" }]));
    expect(cards.map((c) => c.kind)).toEqual(["row_1000m", "farmer_carry", "run_3km", "pushups", "plank", "bw_squat", "walk_6min"]);
    const row = cards[0];
    expect(row.due).toEqual({ due: false, dueDate: "2026-05-01", daysLeft: 21 });
    expect(row.scheduled).toBe(true);
    expect(cards[2].scheduled).toBe(false);
    expect(cards[2].latest).toBeNull();
    expect(cards[2].due).toBeNull();
    expect(scheduledKinds([{ test: "run_3k", week: 16, when: "any" }, { test: "fitness", week: 16, when: "end_of_week" }])).toEqual(["run_3km", "row_1000m", "farmer_carry"]);
  });

  it("إدخال الوقت", () => {
    expect(clockToSeconds(3, 59)).toBe(239);
    expect(clockToSeconds(0, 45)).toBe(45);
    expect(clockToSeconds(0, 0)).toBeNull();
    expect(clockToSeconds(1, 60)).toBeNull();
    expect(clockToSeconds(1.5, 0)).toBeNull();
  });
});

describe("التقرير الأسبوعي", () => {
  const input = {
    today: TODAY,
    frame: FRAME,
    sessions: SESSIONS,
    sets: SETS,
    exercises: EXERCISES,
    level: "intermediate" as const,
    readinessLogs: [readiness("2026-03-13", 3, 2, 2), readiness("2026-03-14", 2, 2, 1), readiness("2026-03-20", 3, 3, 3)],
    bodyMetrics: [metric("2026-03-08", 80000), metric("2026-03-15", 79000)],
    toLocalDate,
  };

  it("مدى الأسابيع المتاحة", () => {
    expect(reportRange(input)).toEqual({ min: 0, max: 3 });
    expect(reportRange({ ...input, sessions: [], sets: [] })).toEqual({ min: 3, max: 3 });
  });

  it("الأسبوع الثاني (03-13 .. 03-19): حضور، حجم، رقم قياسي، جاهزية، وزن", () => {
    const r = buildWeeklyReport(input, 1);
    expect([r.start, r.end, r.isCurrent]).toEqual(["2026-03-13", "2026-03-19", false]);
    expect([r.planned, r.done, r.missed]).toEqual([6, 2, 4]);
    expect(r.sessions.map((s) => s.date)).toEqual(["2026-03-13", "2026-03-14"]);
    // مجموعة بنش واحدة: صدر 1، كتف أمامي 0.5، ترايسبس 0.5.
    expect(r.volume.rows.map((v) => [v.muscle, v.sets])).toEqual([
      ["chest", 1],
      ["front_delts", 0.5],
      ["triceps", 0.5],
    ]);
    expect(r.prs.map((p) => p.pr.kind)).toEqual(["weight"]);
    // الجاهزية: (3+2+2) = 7 و(2+2+1) = 5 ← المتوسط 6.
    expect(r.readiness).toEqual({ days: 2, score: 6, sleep: 2.5, fatigue: 2, soreness: 1.5 });
    // الوزن: متوسط 03-15 (79,000) − آخر متوسط قبل الأسبوع (80,000).
    expect(r.bodyWeight).toEqual({ startG: 80000, endG: 79000, changeG: -1000 });
    // البنش: 79,166.67 ÷ 76,000 − 1 = +4.17% ← تحسّن.
    expect(r.engine.improved).toHaveLength(1);
    expect(r.engine.improved[0].exerciseId).toBe("bb_bench");
    expect(r.engine.improved[0].change).toBeCloseTo(62500 / 60000 - 1, 10);
    // الحضور 2 من 6 = 33% أقل من 75% ← أهم شي الحضور.
    expect(r.engine.adherence).toBeCloseTo(1 / 3, 10);
    expect(r.engine.focus).toEqual({ kind: "attendance", reason: { key: "report.focus.attendance", vars: { done: 2, planned: 6 } } });
    expect(r.engine.prCount).toBe(1);
  });

  it("الأسبوع الثالث: حضور كافٍ ← التنبيه على أقل عضلة حجمًا", () => {
    const r = buildWeeklyReport(input, 2);
    expect([r.done, r.missed]).toEqual([5, 1]);
    // 81,250 ÷ 79,166.67 − 1 = +2.63%.
    expect(r.engine.improved[0].change).toBeCloseTo(81250 / (62500 * (1 + 8 / 30)) - 1, 10);
    // الأبعد عن الحد الأدنى (10): كتف أمامي 0.5 (يسبق الترايسبس بترتيب العضلات).
    expect(r.engine.focus).toEqual({ kind: "volume_low", reason: { key: "report.focus.volume_low", vars: { muscle: "front_delts", sets: 0.5, min: 10 } } });
    expect(r.readiness?.score).toBe(9);
    expect(r.bodyWeight).toBeNull(); // لا قياس داخل الأسبوع
  });

  it("الأسبوع الجاري وأسبوع قبل البرنامج", () => {
    const now = buildWeeklyReport(input, 3);
    expect(now.isCurrent).toBe(true);
    expect([now.done, now.missed, now.volume.totalSets]).toEqual([1, 5, 5]);
    expect(now.engine.stalled.map((c) => c.exerciseId)).toEqual(["bb_bench"]); // 81,250 مرتين
    const before = buildWeeklyReport(input, -1);
    expect([before.planned, before.done, before.hasData]).toEqual([0, 0, false]);
    expect(before.engine.adherence).toBeNull();
  });

  it("تمرين ثابت 3 أسابيع يدخل في التقرير", () => {
    const sessions = ["2026-03-06", "2026-03-13", "2026-03-20"].map((d) => session(d));
    const sets = sessions.map((s) => set(s.startedAt.slice(0, 10), "bb_bench", 100, 5));
    const r = buildWeeklyReport({ ...input, sessions, sets, frame: { anchor: "2026-03-06", plannedPerWeek: 1 }, readinessLogs: [], bodyMetrics: [] }, 2);
    expect(r.plateauExerciseIds).toEqual(["bb_bench"]);
    expect(r.engine.stalled).toHaveLength(1);
    // الحضور 1/1، لا تراجع، الصدر 1 < 10 ← الحجم القليل يسبق الثبات في أولوية المحرك.
    expect(r.engine.focus.kind).toBe("volume_low");
  });

  it("متوسط الجاهزية: آخر تعديل لليوم، والمحذوف خارج", () => {
    const a = { ...readiness("2026-03-13", 1, 1, 1), updatedAt: "2026-03-13T08:00:00.000Z" };
    const b = { ...readiness("2026-03-13", 3, 3, 3), updatedAt: "2026-03-13T09:00:00.000Z" };
    const c = { ...readiness("2026-03-14", 1, 1, 1), deletedAt: "2026-03-14T09:00:00.000Z" };
    expect(readinessAverage([a, b, c], "2026-03-13", "2026-03-19")).toEqual({ days: 1, score: 9, sleep: 3, fatigue: 3, soreness: 3 });
    expect(readinessAverage([a], "2026-03-14", "2026-03-19")).toBeNull();
  });
});

describe("توصية التخفيف", () => {
  const base = { today: TODAY, frame: FRAME, sessions: SESSIONS, sets: SETS, readinessLogs: [readiness("2026-03-13", 3, 2, 2), readiness("2026-03-14", 2, 2, 1)], toLocalDate };

  it("3 أسابيع تدريب متتالية: ليس وقته، وباقي 3", () => {
    const d = buildDeload({ ...base, deloadWeekIndexes: [] });
    expect(d.blockWeeks).toEqual([0, 1, 2]);
    expect(d.weeksSinceDeload).toBe(3);
    // مؤشر الأداء النسبي: 100 ← ×(1 + 4.17%) = 104.17 ← ×(1 + 2.63%) = 106.91.
    expect(d.weeklyPerformance[0]).toBe(100);
    expect(d.weeklyPerformance[1]).toBeCloseTo(100 * (62500 / 60000), 8);
    expect(d.weeklyPerformance[2]).toBeCloseTo(100 * (62500 / 60000) * (81250 / (62500 * (1 + 8 / 30))), 8);
    expect(d.weeklyReadiness).toEqual([6]);
    expect(d.decision.due).toBe(false);
    expect(d.decision.reason).toEqual({ key: "deload.not_due", vars: { weeks: 3, left: 3 } });
  });

  it("أسبوع تخفيف في البرنامج أو أسبوع بلا تمرين يقطع العدّ", () => {
    expect(buildDeload({ ...base, deloadWeekIndexes: [1] }).blockWeeks).toEqual([2]);
    const gap = SESSIONS.filter((s) => !["2026-03-13", "2026-03-14"].includes(s.startedAt.slice(0, 10)));
    expect(buildDeload({ ...base, sessions: gap, deloadWeekIndexes: [] }).blockWeeks).toEqual([2]);
  });

  it("6 أسابيع متتالية: مقترح؛ 8: إلزامي", () => {
    const weekly = (n: number) => Array.from({ length: n }, (_, i) => session(new Date(Date.UTC(2026, 2, 6 + i * 7)).toISOString().slice(0, 10)));
    const six = buildDeload({ today: "2026-04-17", frame: FRAME, sessions: weekly(6), sets: [], readinessLogs: [], toLocalDate, deloadWeekIndexes: [] });
    expect(six.weeksSinceDeload).toBe(6);
    expect([six.decision.due, six.decision.urgency, six.decision.trigger]).toEqual([true, "suggested", "scheduled"]);
    expect(six.decision.reason).toEqual({ key: "deload.scheduled", vars: { weeks: 6 } });
    const eight = buildDeload({ today: "2026-05-01", frame: FRAME, sessions: weekly(8), sets: [], readinessLogs: [], toLocalDate, deloadWeekIndexes: [] });
    expect([eight.weeksSinceDeload, eight.decision.urgency, eight.decision.trigger]).toEqual([8, "required", "max_weeks"]);
  });

  it("بلا جلسات: صفر أسابيع ولا توصية", () => {
    const d = buildDeload({ today: TODAY, frame: FRAME, sessions: [], sets: [], readinessLogs: [], toLocalDate, deloadWeekIndexes: [] });
    expect(d.weeksSinceDeload).toBe(0);
    expect(d.decision.due).toBe(false);
  });
});
