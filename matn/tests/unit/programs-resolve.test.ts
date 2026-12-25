/**
 * وصفة الأسبوع لبرنامج المالك: الأرقام هنا مكتوبة يدويًا من نص المراحل
 * ومن التفسيرات الموثقة في docs/programs.md، لا من الكود.
 */
import { describe, expect, it } from "vitest";
import type { Program } from "@/lib/domain/types";
import {
  aerobicTarget,
  currentWeek,
  defaultOrder,
  getProgram,
  halfUp,
  OWNER_BLOCKS,
  OWNER_PHASE_SPECS,
  phaseForWeek,
  resolveDay,
  saturdayOrderToStart,
  weekdayOf,
  weekPlan,
  type ResolvedDay,
} from "@/lib/programs";
import raw from "@/data/programs/program.json";

const program = getProgram("owner-16w") as Program;
const day = (id: string, week: number): ResolvedDay => resolveDay(program, id, week) as ResolvedDay;
const block = (d: ResolvedDay, id: string) => d.blocks.find((b) => b.id === id)!;
const item = (d: ResolvedDay, id: string) => d.blocks.flatMap((b) => b.items).find((i) => i.id === id)!;

/** جولات (الدائرة، الحمل، التزلج، الدراجة، فترات التجديف) في أسبوع. */
function rounds(week: number): number[] {
  return [
    block(day("fn", week), OWNER_BLOCKS.circuit).rounds!,
    block(day("u1", week), OWNER_BLOCKS.carry).rounds!,
    block(day("l1", week), OWNER_BLOCKS.ski).rounds!,
    block(day("u2", week), OWNER_BLOCKS.bike).rounds!,
    block(day("u1", week), OWNER_BLOCKS.row).rounds!,
  ];
}

describe("جولات اللياقة لكل أسبوع", () => {
  it.each([
    [1, [3, 3, 4, 4, 4]],
    [2, [3, 3, 4, 4, 4]],
    [3, [3, 3, 4, 4, 4]],
    [5, [4, 4, 6, 5, 4]],
    [7, [4, 4, 6, 5, 4]],
    [8, [2, 2, 3, 3, 2]],
    [9, [5, 4, 8, 6, 4]],
    [12, [5, 4, 8, 6, 4]],
    [13, [5, 4, 8, 6, 4]],
    [15, [5, 4, 8, 6, 4]],
    [16, [2, 2, 4, 3, 2]],
  ])("الأسبوع %i", (week, expected) => {
    expect(rounds(week)).toEqual(expected);
  });

  it("محطات الدائرة كلها تأخذ عدد جولات الدائرة، والأصل (5) محفوظ", () => {
    const c = block(day("fn", 1), OWNER_BLOCKS.circuit);
    expect(c.items).toHaveLength(7);
    expect(c.items.map((i) => i.sets)).toEqual([3, 3, 3, 3, 3, 3, 3]);
    expect(c.items.map((i) => i.baseSets)).toEqual([5, 5, 5, 5, 5, 5, 5]);
    expect(c.baseRounds).toBe(5);
    expect(c.effort).toEqual({ rpe: 7 });
    expect(block(day("fn", 8), OWNER_BLOCKS.circuit).effort).toEqual({ light: true });
    expect(block(day("fn", 5), OWNER_BLOCKS.circuit).effort).toBeUndefined();
  });

  it("الأسابيع 9 إلى 12: بديل 4 جولات بوزن أثقل. الأسابيع 13 إلى 15: التركيز على الزمن", () => {
    expect(block(day("fn", 9), OWNER_BLOCKS.circuit).roundsAlternative).toBe(4);
    expect(block(day("fn", 9), OWNER_BLOCKS.circuit).focusTime).toBeUndefined();
    expect(block(day("fn", 13), OWNER_BLOCKS.circuit).roundsAlternative).toBeUndefined();
    expect(block(day("fn", 13), OWNER_BLOCKS.circuit).focusTime).toBe(true);
  });

  it("بلوك الفترات يحتفظ بالعمل والراحة، وبنده يأخذ عدد الجولات", () => {
    const ski = block(day("l1", 9), OWNER_BLOCKS.ski);
    expect([ski.rounds, ski.workSec, ski.restSec, ski.baseRounds]).toEqual([8, 40, 80, 6]);
    expect(ski.items[0].sets).toBe(8);
    expect(ski.items[0].target).toEqual({ kind: "time", seconds: 40 });
  });
});

describe("التكرارات الاحتياطية والمجموعات", () => {
  const press = "u1.chest-press-machine";
  const lateral = "u1.lateral-raise-machine";

  it.each([
    [1, 3, 3],
    [2, 3, 3],
    [3, 2, 2],
    [4, 2, 2],
    [5, 1, 2],
    [7, 1, 2],
    [9, 1, 2],
    [13, 1, 2],
    [15, 1, 2],
  ])("الأسبوع %i: RIR %i إلى %i", (week, min, max) => {
    const it1 = item(day("u1", week), press);
    expect(it1.rir).toBe(min);
    expect(it1.rirRange).toEqual({ min, max });
    expect(it1.noFailure).toBeUndefined();
    expect(it1.sets).toBe(4);
  });

  it("أسبوعا التخفيف 8 و16: نصف المجموعات، بدون فشل، بلا رقم RIR، والأوزان كما هي", () => {
    for (const week of [8, 16]) {
      const d = day("u1", week);
      expect(d.isDeload).toBe(true);
      expect(d.loadFactor).toBe(1);
      const p = item(d, press);
      expect([p.sets, p.baseSets]).toEqual([2, 4]);
      expect(p.rir).toBeUndefined();
      expect(p.rirRange).toBeUndefined();
      expect(p.noFailure).toBe(true);
      // 3 ← 2، والسوبر ست 3 ← 2
      expect(item(d, lateral).sets).toBe(2);
      const ss = block(d, "u1.ss.cable-triceps-pushdown-rope");
      expect(ss.rounds).toBe(2);
      expect(ss.items.map((i) => i.sets)).toEqual([2, 2]);
      // البطن يُعدّ بالمجموعات فيُنصَّف، وبلا RIR
      expect(item(d, "u1.cable-crunch").sets).toBe(2);
      expect(item(d, "u1.cable-crunch").noFailure).toBeUndefined();
      // 2 ← 1
      expect(item(day("l1", week), "l1.leg-extension").sets).toBe(1);
      expect(block(day("u2", week), "u2.ss.overhead-cable-extension").rounds).toBe(1);
      // المشي والإحماء (مرة واحدة) كما هي
      expect(item(day("l2", week), "l2.incline-treadmill-walk").sets).toBe(1);
      expect(item(day("fn", week), "fn.easy-row").sets).toBe(1);
    }
    expect(day("u1", 7).isDeload).toBe(false);
    expect(halfUp(5)).toBe(3);
    expect(halfUp(1)).toBe(1);
  });

  it("RIR على تمارين الأوزان فقط؛ البطن والثبات واللياقة بلا رقم", () => {
    const u1 = day("u1", 1);
    expect(item(u1, "u1.cable-crunch").rir).toBeUndefined();
    expect(item(u1, "u1.farmer-s-carry").rir).toBeUndefined();
    expect(item(day("l1", 1), "l1.side-plank").rir).toBeUndefined();
    expect(item(day("u2", 1), "u2.reverse-pec-deck").rir).toBe(3); // صحة الكتف
    expect(item(day("l2", 1), "l2.single-leg-leg-press").rir).toBe(3); // تكرارات لكل رجل
    const withRir = program.days.flatMap((d) => day(d.id, 1).blocks.flatMap((b) => b.items)).filter((i) => i.rir !== undefined);
    // علوي (أ) 8 + سفلي (أ) 6 + علوي (ب) 8 + سفلي (ب) 5
    expect(withRir).toHaveLength(27);
  });

  it("«آخر مجموعة عزل قريبة من الفشل» في الأسابيع 5 إلى 7 فقط وعلى العزل فقط", () => {
    expect(item(day("u1", 5), lateral).lastSetNearFailure).toBe(true);
    expect(item(day("u1", 5), press).lastSetNearFailure).toBeUndefined();
    expect(item(day("u1", 4), lateral).lastSetNearFailure).toBeUndefined();
    expect(item(day("u1", 9), lateral).lastSetNearFailure).toBeUndefined();
  });

  it("خيار البار: مخفي قبل الأسبوع 5، ومتاح بعده، ولا يُطبَّق تلقائيًا", () => {
    for (const week of [1, 4]) expect(item(day("u1", week), press).availableVariants).toEqual([]);
    for (const week of [5, 8, 16]) {
      const it1 = item(day("u1", week), press);
      expect(it1.availableVariants.map((v) => v.exerciseId)).toEqual(["barbell-bench-press-medium-grip"]);
      expect(it1.exerciseId).toBe("chest-press-machine");
    }
    expect(item(day("l1", 5), "l1.hack-squat-machine").availableVariants).toHaveLength(1);
    expect(item(day("l2", 5), "l2.smith-machine-romanian-deadlift").availableVariants).toHaveLength(1);
    expect(item(day("u1", 5), "u1.lat-pulldown").availableVariants).toEqual([]);
  });
});

describe("اليوم الهوائي حسب الأسبوع", () => {
  const run = "aero.run-walk-progression";

  it.each([1, 2, 3, 4])("الأسبوع %i: مشي بميلان 30 دقيقة، بلا انطلاقات", (week) => {
    const d = day("aero", week);
    expect(item(d, run).aerobic).toEqual({ mode: "incline_walk", minutes: { min: 30, max: 30 } });
    expect(item(d, run).target).toEqual({ kind: "time", seconds: 1800 });
    expect(d.blocks.flatMap((b) => b.items).map((i) => i.exerciseId)).toEqual(["brisk-walk", "run-walk-progression", "dead-bug", "reverse-crunch"]);
    expect(d.inactiveItems).toEqual([{ itemId: "aero.strides", exerciseId: "strides", fromWeek: 9 }]);
  });

  it.each([5, 6, 7, 8])("الأسبوع %i: جري دقيقتين ومشي دقيقة × 8 إلى 10 (24 إلى 30 دقيقة)", (week) => {
    const d = day("aero", week);
    expect(item(d, run).aerobic).toEqual({ mode: "run_walk", runSec: 120, walkSec: 60, repeats: { min: 8, max: 10 } });
    expect(item(d, run).target).toEqual({ kind: "time", seconds: 1440, maxSeconds: 1800 });
    expect(d.inactiveItems).toHaveLength(1);
    expect(d.sections?.map((s) => s.blockIds)).toEqual([["aero.g1"], ["aero.g2"], ["aero.g3"]]);
  });

  it.each([9, 10, 12])("الأسبوع %i: جري متواصل 20 إلى 25 دقيقة + انطلاقات", (week) => {
    const d = day("aero", week);
    expect(item(d, run).aerobic).toEqual({ mode: "continuous_run", minutes: { min: 20, max: 25 } });
    expect(item(d, run).target).toEqual({ kind: "time", seconds: 1200, maxSeconds: 1500 });
    expect(d.inactiveItems).toEqual([]);
    const s = block(d, OWNER_BLOCKS.strides);
    expect([s.rounds, s.workSec, s.restSec]).toEqual([6, 20, 60]);
    expect(d.sections?.[1].blockIds).toEqual(["aero.g2", "aero.iv.strides"]);
  });

  it.each([13, 15, 16])("الأسبوع %i: جري 30 دقيقة", (week) => {
    const d = day("aero", week);
    expect(item(d, run).aerobic).toEqual({ mode: "continuous_run", minutes: { min: 30, max: 30 } });
    expect(item(d, run).target).toEqual({ kind: "time", seconds: 1800 });
    expect(block(d, OWNER_BLOCKS.strides).rounds).toBe(week === 16 ? 3 : 6);
  });

  it("aerobicTarget: حساب يدوي", () => {
    expect(aerobicTarget({ mode: "run_walk", runSec: 120, walkSec: 60, repeats: { min: 8, max: 10 } })).toEqual({ kind: "time", seconds: 8 * 180, maxSeconds: 10 * 180 });
    expect(aerobicTarget({ mode: "continuous_run", minutes: { min: 30, max: 30 } })).toEqual({ kind: "time", seconds: 1800 });
  });

  it("النص الحرفي للبند لا يتغير مهما كان الأسبوع", () => {
    for (const week of [1, 6, 10, 16]) {
      const it1 = item(day("aero", week), run);
      expect(it1.source).toEqual({ target: "30", targetUnitAr: "دقيقة تقريبًا", restAr: null, setLabelAr: "مرة", typeAr: "لياقة" });
      expect(it1.cue?.ar).toBe(raw.days[2].groups[1].exercises[0].cueAr);
    }
  });
});

describe("الخطوات والاختبارات ونص المرحلة", () => {
  it("هدف الخطوات كما كُتب، وبلا هدف في الأسبوعين 8 و16", () => {
    const steps = (w: number) => day("u1", w).stepsPerDay;
    expect(steps(1)).toEqual({ min: 7000, max: 8000 });
    expect(steps(5)).toEqual({ min: 8000, max: 10000 });
    expect(steps(8)).toBeUndefined();
    expect(steps(9)).toEqual({ min: 10000, max: 10000 });
    expect(steps(13)).toEqual({ min: 10000, max: 12000 });
    expect(steps(16)).toBeUndefined();
  });

  it("اختبار اللياقة في الأسابيع 1 و8 و16، وجري 3 كم في الأسبوع 16", () => {
    const tests = (w: number) => weekPlan(program, w, "2027-01-02").tests;
    expect(tests(1)).toEqual([{ test: "fitness", week: 1, when: "any" }]);
    expect(tests(2)).toEqual([]);
    expect(tests(8)).toEqual([{ test: "fitness", week: 8, when: "end_of_week" }]);
    expect(tests(9)).toEqual([]);
    expect(tests(16)).toEqual([
      { test: "fitness", week: 16, when: "end_of_week" },
      { test: "run_3k", week: 16, when: "any" },
    ]);
    expect(day("u1", 16).tests).toHaveLength(2);
  });

  it("نص المرحلة الحرفي مرفق بكل يوم محلول", () => {
    const expected: [number, number][] = [
      [1, 0],
      [4, 0],
      [5, 1],
      [8, 2],
      [9, 3],
      [13, 4],
      [16, 5],
    ];
    for (const [week, pi] of expected) {
      const d = day("fn", week);
      expect(d.phase?.itemsText?.map((t) => t.ar)).toEqual(raw.phases[pi].itemsAr);
      expect(d.phase?.name.ar).toBe(raw.phases[pi].nameAr);
      expect(d.phaseId).toBe(`phase-${pi + 1}`);
      expect(phaseForWeek(program, week)?.id).toBe(d.phaseId);
    }
  });

  it("كل قاعدة مرحلة لها دليل موجود حرفيًا في الملف", () => {
    const read = (p: string): unknown =>
      p
        .split(/[.[\]]+/)
        .filter(Boolean)
        .reduce<unknown>((cur, k) => (cur as Record<string, unknown>)[k], raw);
    expect(OWNER_PHASE_SPECS).toHaveLength(6);
    for (const spec of OWNER_PHASE_SPECS) {
      expect(spec.evidence.length).toBeGreaterThan(0);
      for (const ev of spec.evidence) expect(String(read(ev.path)), ev.path).toContain(ev.includes);
    }
  });
});

describe("resolveDay: حدود", () => {
  it("يوم غير موجود ← null، والأسبوع يُحصر بين 1 و16", () => {
    expect(resolveDay(program, "nope", 1)).toBeNull();
    expect(day("u1", 0).week).toBe(1);
    expect(day("u1", -3).week).toBe(1);
    expect(day("u1", 99).week).toBe(16);
    expect(day("u1", 3.9).week).toBe(3);
    expect(day("u1", Number.NaN).week).toBe(1);
  });

  it("لا يعدّل البرنامج الأصلي، وكل بند يبقى موجودًا في كل أسبوع من 9", () => {
    const before = JSON.stringify(program);
    for (let w = 1; w <= 16; w++) {
      let count = 0;
      for (const d of program.days) {
        const r = day(d.id, w);
        count += r.blocks.reduce((n, b) => n + b.items.length, 0) + r.inactiveItems.length;
        expect(r.blocks.every((b) => b.items.length > 0)).toBe(true);
      }
      expect(count).toBe(55);
    }
    expect(JSON.stringify(program)).toBe(before);
    expect(Object.isFrozen(program)).toBe(true);
  });

  it("برنامج بلا قواعد مراحل (مبني بالمحرك) يُحَل بقواعد المحرك", () => {
    const p: Program = {
      id: "t",
      version: 1,
      title: { ar: "", en: "" },
      summary: { ar: "", en: "" },
      audience: "any",
      goal: "muscle",
      level: "intermediate",
      place: "gym",
      daysPerWeek: 1,
      defaultWeek: ["d1", null, null, null, null, null, null],
      source: "builtin",
      days: [
        {
          id: "d1",
          name: { ar: "يوم", en: "Day" },
          focus: ["chest"],
          estMinutes: 30,
          blocks: [{ id: "b1", type: "straight", items: [{ id: "i1", exerciseId: "x", sets: 4, target: { kind: "reps", min: 8, max: 10 }, restSec: 90, rir: 2, alternativeIds: [] }] }],
        },
      ],
      weeks: 8,
      phases: [
        { id: "a", name: { ar: "", en: "" }, weekFrom: 1, weekTo: 7, intent: { ar: "", en: "" } },
        { id: "b", name: { ar: "", en: "" }, weekFrom: 8, weekTo: 8, intent: { ar: "", en: "" }, deload: true },
      ],
    };
    const normal = resolveDay(p, "d1", 2)!;
    expect(normal.blocks[0].items[0].sets).toBe(4);
    expect(normal.blocks[0].items[0].baseSets).toBe(4);
    expect(normal.blocks[0].items[0].availableVariants).toEqual([]);
    expect(normal.loadFactor).toBe(1);
    const deload = resolveDay(p, "d1", 8)!;
    expect(deload.isDeload).toBe(true);
    expect(deload.blocks[0].items[0].sets).toBe(2);
    expect(deload.blocks[0].items[0].rir).toBe(4);
    expect(deload.loadFactor).toBe(0.9);
    expect(deload.tests).toEqual([]);
  });
});

describe("currentWeek", () => {
  it("حساب يدوي من تاريخ البداية", () => {
    const start = "2027-01-02"; // سبت
    expect(currentWeek(start, "2027-01-02")).toEqual({ status: "active", week: 1, dayIndex: 0, daysSinceStart: 0, totalWeeks: 16 });
    expect(currentWeek(start, "2027-01-08")).toMatchObject({ status: "active", week: 1, dayIndex: 6 });
    expect(currentWeek(start, "2027-01-09")).toMatchObject({ status: "active", week: 2, dayIndex: 0 });
    // 16 أسبوعًا = 112 يومًا: آخر يوم 2027-04-23 (اليوم 111)
    expect(currentWeek(start, "2027-04-23")).toMatchObject({ status: "active", week: 16, dayIndex: 6, daysSinceStart: 111 });
    expect(currentWeek(start, "2027-04-24")).toMatchObject({ status: "finished", week: 16, daysSinceStart: 112 });
    expect(currentWeek(start, "2028-01-01")).toMatchObject({ status: "finished", week: 16 });
    expect(currentWeek(start, "2027-01-01")).toMatchObject({ status: "not_started", week: 1, daysSinceStart: -1 });
    expect(currentWeek(start, "2027-01-30", 4)).toMatchObject({ status: "finished", week: 4, totalWeeks: 4 });
  });
});

describe("weekPlan", () => {
  it("الافتراضي: الأيام الستة بترتيب الملف من يوم البداية ثم راحة، أيًّا كان يوم البداية", () => {
    // 2027-01-04 يوم اثنين
    expect(weekdayOf("2027-01-04")).toBe(1);
    const plan = weekPlan(program, 1, "2027-01-04");
    expect(plan.days.map((d) => [d.date, d.weekday, d.dayId])).toEqual([
      ["2027-01-04", 1, "u1"],
      ["2027-01-05", 2, "l1"],
      ["2027-01-06", 3, "aero"],
      ["2027-01-07", 4, "fn"],
      ["2027-01-08", 5, "u2"],
      ["2027-01-09", 6, "l2"],
      ["2027-01-10", 0, null],
    ]);
    expect(plan.days[6].day).toBeNull();
    expect([plan.week, plan.finished, plan.startDate, plan.endDate, plan.isDeload]).toEqual([1, false, "2027-01-04", "2027-01-10", false]);
    expect(plan.stepsPerDay).toEqual({ min: 7000, max: 8000 });
    expect(plan.phase?.id).toBe("phase-1");
    expect(defaultOrder(program, "2027-01-04")).toEqual(["u1", "l1", "aero", "fn", "u2", "l2", null]);
  });

  it("الأسبوع 8 يبدأ بعد 49 يومًا ويحمل وصفة التخفيف", () => {
    const plan = weekPlan(program, 8, "2027-01-02");
    expect([plan.startDate, plan.endDate, plan.isDeload]).toEqual(["2027-02-20", "2027-02-26", true]);
    expect(plan.days[3].day?.blocks.find((b) => b.id === OWNER_BLOCKS.circuit)?.rounds).toBe(2);
    expect(plan.days[0].day?.week).toBe(8);
  });

  it("ترتيب مخصص يبدأ من يوم البداية؛ المعرّف المجهول والخانة الناقصة راحة", () => {
    const plan = weekPlan(program, 2, "2027-01-02", ["l2", null, "u1", "nope", "fn"]);
    expect(plan.order).toEqual(["l2", null, "u1", null, "fn", null, null]);
    expect(plan.days[0].day?.id).toBe("l2");
    expect(plan.days[0].date).toBe("2027-01-09");
    expect(weekPlan(program, 2, "2027-01-02", null).order).toEqual(["u1", "l1", "aero", "fn", "u2", "l2", null]);
  });

  it("بعد آخر أسبوع: finished ويعرض الأسبوع 16", () => {
    const plan = weekPlan(program, 17, "2027-01-02");
    expect([plan.week, plan.finished]).toEqual([16, true]);
    expect(weekPlan(program, 16, "2027-01-02").finished).toBe(false);
  });

  it("برنامج ترتيبه من السبت يُدار ليبدأ من يوم البداية", () => {
    const sat = ["a", "b", null, "c", "d", null, null]; // سبت، أحد، اثنين، ثلاثاء، أربعاء، خميس، جمعة
    expect(saturdayOrderToStart(sat, "2027-01-02")).toEqual(sat); // سبت
    expect(saturdayOrderToStart(sat, "2027-01-04")).toEqual([null, "c", "d", null, null, "a", "b"]); // اثنين
    expect(defaultOrder({ defaultWeek: sat }, "2027-01-04")).toEqual([null, "c", "d", null, null, "a", "b"]);
  });
});
