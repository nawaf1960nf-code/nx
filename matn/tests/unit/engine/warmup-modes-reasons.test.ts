import { describe, expect, it } from "vitest";
import type { ProgramDay } from "@/lib/domain/types";
import {
  REASONS,
  REASON_KEYS,
  WEIGHTED_LOAD_TYPES,
  buildTravelSession,
  firstHeavyItemId,
  formatReason,
  generalWarmup,
  ramadanAdjustment,
  warmupSets,
} from "@/lib/engine";
import * as engine from "@/lib/engine";
import { LIBRARY, byId } from "./fixtures";

describe("الإحماء العام", () => {
  it("يوم صدر وكتف: نبض ثم حركة كتف وكوع ثم تفعيل دفع", () => {
    const w = generalWarmup({ focus: ["chest", "front_delts", "triceps"], place: "gym" });
    expect(w.steps[0]).toEqual({ kind: "pulse", textKey: "warmup.pulse.gym", seconds: 180 });
    expect(w.steps.filter((s) => s.kind === "mobility").map((s) => s.joint)).toEqual(["shoulder", "elbow"]);
    expect(w.steps.filter((s) => s.kind === "activation").map((s) => s.textKey)).toEqual(["warmup.activation.push"]);
    // 180 + 2×40 + 40 = 300 ث
    expect(w.totalSec).toBe(300);
  });

  it("يوم أرجل: ورك وركبة، وحتى 3 مفاصل فقط", () => {
    const w = generalWarmup({ focus: ["quads", "hamstrings", "glutes", "calves", "abs"], place: "home", minutes: 8 });
    expect(w.steps[0]).toEqual({ kind: "pulse", textKey: "warmup.pulse.no_equipment", seconds: 300 });
    const joints = w.steps.filter((s) => s.kind === "mobility").map((s) => s.joint);
    expect(joints).toHaveLength(3);
    expect(joints.slice(0, 2).sort()).toEqual(["hip", "knee"]);
    expect(w.steps.filter((s) => s.kind === "activation").map((s) => s.textKey)).toEqual(["warmup.activation.legs", "warmup.activation.core"]);
  });

  it("المفصل المصاب يأخذ نسخة بدون ألم، وكل النصوص موجودة", () => {
    const w = generalWarmup({ focus: ["chest"], injuredJoints: ["shoulder"], joints: ["wrist"] });
    expect(w.steps.find((s) => s.joint === "shoulder")?.textKey).toBe("warmup.mobility.pain_free");
    expect(w.steps.some((s) => s.joint === "wrist")).toBe(true);
    for (const s of w.steps) expect(REASONS[s.textKey as keyof typeof REASONS], s.textKey).toBeDefined();
  });
});

describe("مجموعات الإحماء لأول تمرين ثقيل", () => {
  it("بنش 100 كجم × 8: 40%×8، 60%×5، 80%×3", () => {
    // 40 ، 60 ، 80 كلها على شبكة 2.5
    expect(warmupSets({ workWeightG: 100_000, targetReps: 8, loadType: "barbell_total" })).toEqual([
      { weightG: 40_000, reps: 8, percent: 0.4 },
      { weightG: 60_000, reps: 5, percent: 0.6 },
      { weightG: 80_000, reps: 3, percent: 0.8 },
    ]);
  });

  it("مجموعة ثقيلة (≤ 5 تكرارات) تضيف 90%×1", () => {
    // 142.5: 57 → 55 ؛ 85.5 → 85 ؛ 114 → 112.5 ؛ 128.25 → 127.5
    expect(warmupSets({ workWeightG: 142_500, targetReps: 3, loadType: "barbell_total" }).map((s) => [s.weightG, s.reps])).toEqual([
      [55_000, 8],
      [85_000, 5],
      [112_500, 3],
      [127_500, 1],
    ]);
  });

  it("البار: لا ننزل تحت وزن البار، والمكرر يُحذف", () => {
    // 40 كجم: 16 → البار 20 ؛ 24 → 22.5 ؛ 32 → 30
    expect(warmupSets({ workWeightG: 40_000, targetReps: 10, loadType: "barbell_total" }).map((s) => s.weightG)).toEqual([20_000, 22_500, 30_000]);
    // 25 كجم: 10 → 20 ؛ 15 → 20 (مكرر) ؛ 20 → 20 (مكرر)
    expect(warmupSets({ workWeightG: 25_000, targetReps: 10, loadType: "barbell_total" }).map((s) => s.weightG)).toEqual([20_000]);
    // وزن العمل = البار → لا إحماء بوزن
    expect(warmupSets({ workWeightG: 20_000, targetReps: 10, loadType: "barbell_total" })).toEqual([]);
    // بار نسائي 15
    expect(warmupSets({ workWeightG: 30_000, targetReps: 10, loadType: "barbell_total", barWeightG: 15_000 }).map((s) => s.weightG)).toEqual([15_000, 17_500, 22_500]);
  });

  it("دمبل وجهاز بعمود، ولا إحماء لوزن الجسم والمساعد", () => {
    // دمبل 20 لكل يد: 8 → 7.5 ؛ 12 → 10 ؛ 16 → 15
    expect(warmupSets({ workWeightG: 20_000, targetReps: 8, loadType: "dumbbell_each" }).map((s) => s.weightG)).toEqual([7500, 10_000, 15_000]);
    // عمود 10/20/30/40/50 ووزن العمل 50: 20 ؛ 30 ؛ 40
    expect(warmupSets({ workWeightG: 50_000, targetReps: 8, loadType: "machine", settings: { availableG: [10_000, 20_000, 30_000, 40_000, 50_000] } }).map((s) => s.weightG)).toEqual([20_000, 30_000, 40_000]);
    expect(warmupSets({ workWeightG: 30_000, targetReps: 8, loadType: "assisted" })).toEqual([]);
    expect(warmupSets({ workWeightG: 10_000, targetReps: 8, loadType: "bodyweight_plus" })).toEqual([]);
    expect(warmupSets({ workWeightG: 0, targetReps: 8, loadType: "barbell_total" })).toEqual([]);
  });

  it("خاصية: الإحماء دائمًا أخف من وزن العمل وتصاعدي وبلا تكرار", () => {
    for (const loadType of WEIGHTED_LOAD_TYPES) {
      for (let w = 0; w <= 250_000; w += 2500) {
        for (const reps of [3, 8]) {
          const out = warmupSets({ workWeightG: w, targetReps: reps, loadType });
          let prev = 0;
          for (const s of out) {
            expect(s.weightG).toBeGreaterThan(prev);
            expect(s.weightG).toBeLessThan(w);
            prev = s.weightG;
          }
        }
      }
    }
  });

  it("أول بند ثقيل في اليوم", () => {
    const day: ProgramDay = {
      id: "d",
      name: { ar: "", en: "" },
      focus: ["chest"],
      estMinutes: 30,
      blocks: [
        {
          id: "b",
          type: "straight",
          items: [
            { id: "i1", exerciseId: "plank", sets: 2, target: { kind: "time", seconds: 30 }, restSec: 30, alternativeIds: [] },
            { id: "i2", exerciseId: "cable_fly", sets: 3, target: { kind: "reps", min: 10, max: 15 }, restSec: 60, alternativeIds: [] },
            { id: "i3", exerciseId: "bb_bench", sets: 3, target: { kind: "reps", min: 6, max: 10 }, restSec: 150, alternativeIds: [] },
          ],
        },
      ],
    };
    expect(firstHeavyItemId(day, LIBRARY)).toBe("i3");
    expect(firstHeavyItemId({ ...day, blocks: [{ ...day.blocks[0], items: day.blocks[0].items.slice(0, 2) }] }, LIBRARY)).toBeNull();
  });
});

describe("وضع رمضان", () => {
  it("قبل الإفطار: أخف وأقصر وينتهي قرب الأذان", () => {
    // الإفطار 18:15 = 1095 دقيقة → البداية قبله بساعة = 1035 (17:15)
    const r = ramadanAdjustment({ timing: "before_iftar", iftarMin: 1095 });
    expect(r).toMatchObject({ loadFactor: 0.9, setsDelta: -1, rirDelta: 1, maxMinutes: 45, skipHighIntensityConditioning: true, suggestedStartMin: 1035 });
    expect(r.reason).toEqual({ key: "ramadan.before_iftar", vars: { minutes: 45, pct: 10 } });
  });

  it("بعد الإفطار: عادي بعد ساعتين", () => {
    // 1095 + 120 = 1215 (20:15)
    expect(ramadanAdjustment({ timing: "after_iftar", iftarMin: 1095 })).toMatchObject({ loadFactor: 1, setsDelta: 0, rirDelta: 0, maxMinutes: 75, skipHighIntensityConditioning: false, suggestedStartMin: 1215 });
  });

  it("قبل السحور: يحسب من الفجر ويلف على منتصف الليل", () => {
    // الفجر 04:30 = 270 → قبله بساعتين ونصف = 120 (02:00)
    expect(ramadanAdjustment({ timing: "before_suhoor", fajrMin: 270 }).suggestedStartMin).toBe(120);
    // الفجر 02:00 = 120 → 120 − 150 = −30 → 23:30 = 1410
    expect(ramadanAdjustment({ timing: "before_suhoor", fajrMin: 120 }).suggestedStartMin).toBe(1410);
    expect(ramadanAdjustment({ timing: "before_suhoor" }).suggestedStartMin).toBeNull();
  });
});

describe("وضع السفر", () => {
  it("20 دقيقة: 5 إحماء + 3 جولات × 5 تمارين بوزن الجسم", () => {
    const t = buildTravelSession({ minutes: 20, exercises: LIBRARY, level: "intermediate" })!;
    const block = t.day.blocks[0];
    // 5 تمارين × (40 + 20) ث = 5 دقائق للجولة ؛ ⌊(20 − 5) ÷ 5⌋ = 3
    expect(t.rounds).toBe(3);
    expect(block).toMatchObject({ type: "circuit", rounds: 3, workSec: 40, restSec: 20 });
    expect(block.items).toHaveLength(5);
    for (const it of block.items) {
      const ex = byId(it.exerciseId);
      expect(ex.equipment).toEqual(["bodyweight"]);
      expect(["bodyweight", "time"]).toContain(ex.loadType);
    }
    expect(new Set(block.items.map((i) => i.exerciseId)).size).toBe(5);
    expect(t.day.estMinutes).toBe(20);
    expect(t.reason).toEqual({ key: "travel.session", vars: { minutes: 20, rounds: 3, count: 5 } });
  });

  it("30 دقيقة: 5 جولات", () => {
    // ⌊(30 − 5) ÷ 5⌋ = 5
    expect(buildTravelSession({ minutes: 30, exercises: LIBRARY, level: "intermediate" })!.rounds).toBe(5);
  });

  it("يحترم الإصابة، ويرجع null إذا لا تمارين بوزن الجسم", () => {
    const t = buildTravelSession({ minutes: 20, exercises: LIBRARY, level: "beginner", injuries: ["knee"], dislikedExerciseIds: ["crunch"] })!;
    for (const it of t.day.blocks[0].items) {
      expect(byId(it.exerciseId).stressedJoints).not.toContain("knee");
      expect(it.exerciseId).not.toBe("crunch");
    }
    expect(buildTravelSession({ minutes: 20, exercises: LIBRARY.filter((e) => !e.equipment.includes("bodyweight")), level: "beginner" })).toBeNull();
  });
});

describe("قائمة الأسباب", () => {
  it("كل مفتاح له عربي مذكر وعربي مؤنث وإنجليزي، ونفس المتغيرات في الثلاثة", () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    for (const key of REASON_KEYS) {
      const t = REASONS[key];
      expect(t.arM.length, key).toBeGreaterThan(0);
      expect(t.arF.length, key).toBeGreaterThan(0);
      expect(t.en.length, key).toBeGreaterThan(0);
      expect(vars(t.arF), key).toBe(vars(t.arM));
      expect(vars(t.en), key).toBe(vars(t.arM));
      // العربي عربي والإنجليزي بلا حروف عربية
      expect(t.arM, key).toMatch(/[\u0600-\u06FF]/);
      expect(t.en, key).not.toMatch(/[\u0600-\u06FF]/);
    }
  });

  it("التنسيق: الوزن بوحدة المستخدم، والمعرّفات تتحول لأسماء، والناقص يبقى ظاهرًا", () => {
    const reason = { key: "injury.swapped" as const, vars: { exerciseId: "squat", alternativeId: "glute_bridge" } };
    const names: Record<string, string> = { squat: "السكوات", glute_bridge: "جسر المؤخرة" };
    expect(formatReason(reason, "arM", { resolveVar: (_n, v) => names[String(v)] })).toBe("بدّلنا السكوات بـ جسر المؤخرة لأنه يحمّل المفصل المتأثر.");
    expect(formatReason({ key: "pr.weight", vars: { weightW: 102_500, reps: 5 } }, "en")).toBe("New weight record: 102.5 kg × 5.");
    expect(formatReason({ key: "pr.weight", vars: { reps: 5 } }, "en")).toContain("{weightW}");
  });

  it("لا تعارض أسماء في واجهة المحرك (export * لا يخفي شيئًا)", () => {
    // لو تكرر اسم في ملفين لاختفى من index بصمت؛ نتأكد من وجود دوال كل ملف.
    const expected = [
      "suggestProgression", "suggestNextSet", "startingWeightFromTrial", "estimate1RM", "weeklyVolume", "buildWeekMap", "assessReadiness",
      "decideDeload", "detectPlateau", "detectPerformanceDrop", "scheduleWarnings", "rescheduleAfterMissed", "planForInjury", "screenSymptoms",
      "programClearance", "calorieTarget", "bodyFatNavy", "weightMovingAverage", "computeLevels", "levelFromTest", "detectSetPRs", "detectVolumePR",
      "weeklyStreak", "evaluateAchievements", "weeklyReport", "monthlySummary", "compareFitnessTest", "resolveDay", "buildProgram",
      "buildWorkoutFromMuscles", "validateProgram", "generalWarmup", "warmupSets", "ramadanAdjustment", "buildTravelSession", "formatReason",
    ];
    for (const name of expected) expect(typeof (engine as Record<string, unknown>)[name], name).toBe("function");
  });
});
