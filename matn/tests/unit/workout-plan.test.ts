import { describe, expect, it } from "vitest";
import { OWNER_PROGRAM_ID, getProgram, resolveDay } from "@/lib/programs";
import { entryFields, gramsToField, stepFor } from "@/lib/workout/entry";
import { buildSteps, circuitExerciseId, doneCount, firstIncompleteStep, isStepComplete, stepDone, supersetPairComplete, supersetTurn, type ExerciseFacts, type MinimalSet, type PlanStep } from "@/lib/workout/plan";

const program = getProgram(OWNER_PROGRAM_ID)!;
const dayId = (index: number) => program.days[index].id;
const none = () => undefined;
function day(index: number, week: number) {
  const resolved = resolveDay(program, dayId(index), week);
  if (!resolved) throw new Error(`no day ${index} in week ${week}`);
  return resolved;
}

function work(itemId: string, exerciseId = "x"): MinimalSet {
  return { itemId, blockId: null, exerciseId, kind: "work", deletedAt: null };
}

describe("خطوات اليوم من برنامج المالك", () => {
  const upperA = buildSteps(day(0, 1), { lookup: none });

  it("علوي (أ): 11 خطوة، والسوبر ست خطوة واحدة ببندين", () => {
    expect(upperA).toHaveLength(11);
    expect(upperA.map((s) => s.kind)).toEqual(["straight", "straight", "straight", "straight", "straight", "superset", "straight", "straight", "straight", "straight", "straight"]);
    expect(upperA[0].items[0]).toMatchObject({ exerciseId: "chest-press-machine", sets: 4, warmupSets: true });
    expect(upperA[5].items.map((i) => i.exerciseId)).toEqual(["cable-triceps-pushdown-rope", "cable-curl"]);
  });

  it("تعديل الجاهزية ينقص مجموعة من تمارين القوة ولا ينزل تحت واحدة", () => {
    const eased = buildSteps(day(0, 1), { lookup: none, adjust: { setsDelta: -1, rirDelta: 1, loadFactor: 0.9 } });
    expect(eased[0].items[0].sets).toBe(3);
    expect(eased[0].items[0].plannedSets).toBe(4);
    const tiny = buildSteps(day(0, 1), { lookup: none, adjust: { setsDelta: -9, rirDelta: 0, loadFactor: 1 } });
    expect(tiny.every((s) => s.items.every((i) => i.sets >= 1))).toBe(true);
  });

  it("التبديل يغيّر التمرين لهذا اليوم ويحفظ الأصلي", () => {
    const first = upperA[0].items[0];
    const swapped = buildSteps(day(0, 1), { lookup: none, swaps: { [first.id]: { exerciseId: "smith-bench", name: { ar: "بنش برس بالسميث", en: "Smith Bench" }, via: "alternative" } } });
    expect(swapped[0].items[0]).toMatchObject({ exerciseId: "smith-bench", originalExerciseId: "chest-press-machine", swapped: true, sets: 4 });
    expect(swapped[1].items[0].swapped).toBe(false);
  });

  it("يوم اللياقة الوظيفية: دائرة بسبع محطات وعدد جولات حسب الأسبوع", () => {
    const week1 = buildSteps(day(3, 1), { lookup: none }).find((s) => s.kind === "circuit")!;
    const week10 = buildSteps(day(3, 10), { lookup: none }).find((s) => s.kind === "circuit")!;
    expect(week1.items).toHaveLength(7);
    expect(week1.recordTotalTime).toBe(true);
    expect(week1.rounds).toBeGreaterThanOrEqual(2);
    expect(week10.rounds).toBe(5);
    expect(week10.rounds).toBeGreaterThan(week1.rounds);
  });

  it("فترات التزلج 40/80 والدراجة 20/100", () => {
    const ski = buildSteps(day(1, 1), { lookup: none }).find((s) => s.kind === "interval")!;
    const bike = buildSteps(day(4, 1), { lookup: none }).find((s) => s.kind === "interval")!;
    expect([ski.workSec, ski.restSec]).toEqual([40, 80]);
    expect([bike.workSec, bike.restSec]).toEqual([20, 100]);
  });

  describe("التقدم يُشتق من المجموعات المحفوظة", () => {
    const superset = upperA[5] as PlanStep;
    const [a, b] = superset.items;

    it("السوبر ست: الأول ثم الثاني ثم راحة", () => {
      expect(supersetTurn(superset, [])).toBe(0);
      expect(supersetPairComplete(superset, [work(a.id)])).toBe(false);
      expect(supersetTurn(superset, [work(a.id)])).toBe(1);
      expect(supersetPairComplete(superset, [work(a.id), work(b.id)])).toBe(true);
      expect(supersetTurn(superset, [work(a.id), work(b.id)])).toBe(0);
    });

    it("المجموعات المحذوفة والإحماء لا تُحسب", () => {
      const first = upperA[0].items[0];
      const sets: MinimalSet[] = [work(first.id), { ...work(first.id), deletedAt: "2026-01-01T00:00:00Z" }, { ...work(first.id), kind: "warmup" }];
      expect(doneCount(sets, first.id)).toBe(1);
      expect(isStepComplete(upperA[0], sets)).toBe(false);
      expect(isStepComplete(upperA[0], [work(first.id), work(first.id), work(first.id), work(first.id)])).toBe(true);
    });

    it("الرجوع لأول خطوة ناقصة", () => {
      const first = upperA[0].items[0];
      const done = Array.from({ length: 4 }, () => work(first.id));
      expect(firstIncompleteStep(upperA, [])).toBe(0);
      expect(firstIncompleteStep(upperA, done)).toBe(1);
    });

    it("جولات الدائرة تُعد من سجلات زمن الدائرة", () => {
      const circuit = buildSteps(day(3, 1), { lookup: none }).find((s) => s.kind === "circuit")!;
      const id = circuitExerciseId(circuit.blockId);
      expect(id).toBe(`block:${circuit.blockId}`);
      expect(stepDone(circuit, [work("round", id), work("round", id)])).toBe(2);
    });
  });
});

describe("خانات الإدخال حسب نوع الحمل", () => {
  const reps = { kind: "reps", min: 8, max: 10 } as const;
  const facts = (loadType: ExerciseFacts["loadType"], equipment: ExerciseFacts["equipment"] = []) => ({ loadType, equipment });

  it("العنوان يوضح معنى الرقم دائمًا", () => {
    expect(entryFields(reps, facts("dumbbell_each", ["dumbbell"]), true).loadLabel).toBe("workout.load.dumbbell_each");
    expect(entryFields(reps, facts("barbell_total", ["barbell"]), true)).toMatchObject({ loadLabel: "workout.load.barbell_total", usesBar: true });
    expect(entryFields(reps, facts("barbell_total", ["smith"]), true).loadLabel).toBe("workout.load.smith_total");
    expect(entryFields(reps, facts("assisted", ["machine"]), true).loadLabel).toBe("workout.load.assisted");
    expect(entryFields(reps, facts("bodyweight_plus"), true).loadLabel).toBe("workout.load.bodyweight_plus");
    expect(entryFields(reps, facts("machine"), true)).toMatchObject({ weight: true, reps: true, rir: true, duration: false, distance: false });
  });

  it("الوقت والمسافة بدون وزن، والحمل بوزن ومسافة", () => {
    expect(entryFields({ kind: "time", seconds: 30 }, facts("time"), false)).toMatchObject({ weight: false, reps: false, duration: true });
    expect(entryFields({ kind: "distance", meters: 250 }, facts("distance", ["rower"] as never), false)).toMatchObject({ weight: false, distance: true });
    expect(entryFields({ kind: "distance", meters: 40 }, facts("distance", ["dumbbell"]), false)).toMatchObject({ weight: true, distance: true, loadLabel: "workout.load.carry" });
  });

  it("قفزة العدّاد: الجهاز 5 كجم والباقي 2.5، وبالرطل 5، والمخصصة تغلب", () => {
    expect(stepFor("machine", "kg")).toBe(5);
    expect(stepFor("barbell_total", "kg")).toBe(2.5);
    expect(stepFor("dumbbell_each", "lb")).toBe(5);
    expect(stepFor("machine", "kg", 1250)).toBe(1.25);
  });

  it("تحويل الجرام لخانة العرض", () => {
    expect(gramsToField(82500, "kg")).toBe(82.5);
    expect(gramsToField(null, "kg")).toBe(0);
    expect(gramsToField(45359, "lb")).toBe(100);
  });
});
