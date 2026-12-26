import { describe, expect, it } from "vitest";
import type { ProgramDay } from "@/lib/domain/types";
import {
  adjustedSets,
  applyReadinessToDay,
  assessReadiness,
  buildWeekMap,
  classifyVolume,
  countSetsPerMuscle,
  formatReason,
  volumeFlags,
  weeklyVolume,
  weekdayFromSaturday,
  weekStart,
} from "@/lib/engine";
import { LIBRARY, mkSet, sets } from "./fixtures";

describe("الحجم الأسبوعي لكل عضلة", () => {
  it("أساسي = 1 وثانوي = 0.5، والإحماء والمحذوف لا يُحسب", () => {
    const log = [
      ...sets(60_000, [10, 10, 10, 10], 2, { exerciseId: "bb_bench" }), // صدر 4، كتف أمامي 2، ترايسبس 2
      ...sets(20_000, [12, 12, 12], 2, { exerciseId: "triceps_pushdown", loadType: "cable" }), // ترايسبس 3
      ...sets(20_000, [10], 5, { exerciseId: "bb_bench", kind: "warmup" }),
      ...sets(60_000, [10], 2, { exerciseId: "bb_bench", deletedAt: "2026-01-04T00:00:00.000Z" }),
      ...sets(60_000, [10], 2, { exerciseId: "unknown_exercise" }),
      mkSet({ exerciseId: "plank", loadType: "time", weightG: null, reps: null, durationSec: 40 }), // بطن 1، جانبية 0.5
      mkSet({ exerciseId: "bb_bench", reps: 0 }), // مجموعة فاضية لا تُحسب
    ];
    const c = countSetsPerMuscle(log, LIBRARY);
    expect(c.chest).toBe(4);
    expect(c.front_delts).toBe(2);
    expect(c.triceps).toBe(5); // 4 × 0.5 + 3 × 1
    expect(c.abs).toBe(1);
    expect(c.obliques).toBe(0.5);
    expect(c.quads).toBe(0);
  });

  it("التصنيف: 10–20 عام، المبتدئ 10–14، والعضلات الصغيرة بلا تنبيه «قليل»", () => {
    expect(classifyVolume("chest", 9.5, "intermediate")).toBe("low");
    expect(classifyVolume("chest", 10, "intermediate")).toBe("ok");
    expect(classifyVolume("chest", 20, "intermediate")).toBe("ok");
    expect(classifyVolume("chest", 20.5, "intermediate")).toBe("high");
    expect(classifyVolume("chest", 14, "beginner")).toBe("ok");
    expect(classifyVolume("chest", 15, "beginner")).toBe("high");
    expect(classifyVolume("forearms", 0, "intermediate")).toBe("untracked");
    expect(classifyVolume("forearms", 25, "intermediate")).toBe("high");
  });

  it("التنبيهات لها سبب قابل للعرض", () => {
    const log = sets(60_000, Array.from({ length: 22 }, () => 10), 2, { exerciseId: "bb_bench" });
    const flags = volumeFlags(weeklyVolume(log, LIBRARY, "intermediate"));
    const chest = flags.find((f) => f.muscle === "chest");
    expect(chest?.status).toBe("high");
    expect(flags.find((f) => f.muscle === "quads")?.status).toBe("low");
    expect(flags.some((f) => f.muscle === "forearms")).toBe(false);
    expect(formatReason(chest!.reason, "arM", { resolveVar: (n, v) => (n === "muscle" ? "الصدر" : String(v)) })).toContain("الصدر: 22 مجموعة");
  });
});

describe("خريطة الأسبوع", () => {
  it("الأسبوع يبدأ السبت", () => {
    // 2026-01-01 خميس → 2026-01-03 سبت
    expect(weekdayFromSaturday("2026-01-03")).toBe(0);
    expect(weekdayFromSaturday("2026-01-09")).toBe(6);
    expect(weekStart("2026-01-08")).toBe("2026-01-03");
    expect(weekStart("2026-01-10")).toBe("2026-01-10");
  });

  it("توزيع المجموعات على الأيام بالتوقيت المحلي", () => {
    const log = [
      ...sets(60_000, [10, 10, 10], 2, { exerciseId: "bb_bench", performedAt: "2026-01-03T15:00:00.000Z" }),
      // 21:30 UTC السبت = 00:30 الأحد بتوقيت الرياض (+180)
      ...sets(100_000, [5, 5], 2, { exerciseId: "squat", performedAt: "2026-01-03T21:30:00.000Z" }),
      ...sets(100_000, [5], 2, { exerciseId: "squat", performedAt: "2026-01-12T10:00:00.000Z" }), // خارج الأسبوع
    ];
    const map = buildWeekMap({ sets: log, exercises: LIBRARY, weekStart: "2026-01-03", level: "intermediate", tzOffsetMin: 180 });
    expect(map.days).toHaveLength(7);
    expect(map.days[0]).toMatchObject({ date: "2026-01-03", totalSets: 3, muscles: { chest: 3, front_delts: 1.5, triceps: 1.5 } });
    expect(map.days[1]).toMatchObject({ date: "2026-01-04", totalSets: 2, muscles: { quads: 2, glutes: 1, hamstrings: 1, lower_back: 1 } });
    expect(map.days[2].totalSets).toBe(0);
    expect(map.totals.find((t) => t.muscle === "quads")).toMatchObject({ sets: 2, status: "low" });
    // بدون فرق التوقيت تبقى مجموعات السكوات في السبت
    const utc = buildWeekMap({ sets: log, exercises: LIBRARY, weekStart: "2026-01-03", level: "intermediate" });
    expect(utc.days[0].totalSets).toBe(5);
  });
});

describe("الجاهزية", () => {
  it.each([
    { r: { sleep: 3, fatigue: 3, soreness: 3 }, score: 9, level: "good", load: 1, sets: 0, rir: 0, rest: false, key: "readiness.good" },
    { r: { sleep: 2, fatigue: 3, soreness: 3 }, score: 8, level: "good", load: 1, sets: 0, rir: 0, rest: false, key: "readiness.good" },
    { r: { sleep: 2, fatigue: 2, soreness: 3 }, score: 7, level: "moderate", load: 1, sets: -1, rir: 1, rest: false, key: "readiness.moderate" },
    { r: { sleep: 3, fatigue: 3, soreness: 1 }, score: 7, level: "moderate", load: 1, sets: -1, rir: 1, rest: false, key: "readiness.moderate_sore" },
    { r: { sleep: 2, fatigue: 2, soreness: 2 }, score: 6, level: "moderate", load: 1, sets: -1, rir: 1, rest: false, key: "readiness.moderate" },
    { r: { sleep: 2, fatigue: 2, soreness: 1 }, score: 5, level: "low", load: 0.9, sets: -1, rir: 1, rest: false, key: "readiness.low" },
    { r: { sleep: 1, fatigue: 1, soreness: 2 }, score: 4, level: "low", load: 0.9, sets: -1, rir: 1, rest: false, key: "readiness.low" },
    { r: { sleep: 1, fatigue: 1, soreness: 1 }, score: 3, level: "rest", load: 0.9, sets: -1, rir: 1, rest: true, key: "readiness.rest" },
  ] as const)("المجموع $score → $level", ({ r, score, level, load, sets: setsDelta, rir, rest, key }) => {
    const a = assessReadiness(r);
    expect(a).toMatchObject({ score, level, loadFactor: load, setsDelta, rirDelta: rir, suggestRest: rest });
    expect(a.reason.key).toBe(key);
    expect(a.sorenessFlag).toBe(r.soreness === 1);
  });

  it("خاصية: الجاهزية لا تزيد الحمل ولا المجموعات في أي إجابة", () => {
    for (const sleep of [1, 2, 3] as const)
      for (const fatigue of [1, 2, 3] as const)
        for (const soreness of [1, 2, 3] as const) {
          const a = assessReadiness({ sleep, fatigue, soreness });
          expect(a.loadFactor).toBeLessThanOrEqual(1);
          expect(a.setsDelta).toBeLessThanOrEqual(0);
          expect(a.rirDelta).toBeGreaterThanOrEqual(0);
          for (let s = 1; s <= 6; s++) expect(adjustedSets(s, a)).toBeLessThanOrEqual(s);
        }
  });

  it("تطبيق التعديل على يوم البرنامج: حد أدنى مجموعتان", () => {
    const day: ProgramDay = {
      id: "d1",
      name: { ar: "يوم", en: "Day" },
      focus: ["chest"],
      estMinutes: 40,
      blocks: [
        {
          id: "b1",
          type: "straight",
          items: [
            { id: "i1", exerciseId: "bb_bench", sets: 4, target: { kind: "reps", min: 6, max: 10 }, restSec: 120, rir: 2, alternativeIds: [] },
            { id: "i2", exerciseId: "cable_fly", sets: 2, target: { kind: "reps", min: 10, max: 15 }, restSec: 60, alternativeIds: [] },
            { id: "i3", exerciseId: "plank", sets: 1, target: { kind: "time", seconds: 30 }, restSec: 30, alternativeIds: [] },
          ],
        },
      ],
    };
    const low = applyReadinessToDay(day, assessReadiness({ sleep: 1, fatigue: 2, soreness: 2 }));
    expect(low.blocks[0].items.map((i) => i.sets)).toEqual([3, 2, 1]);
    expect(low.blocks[0].items[0].rir).toBe(3);
    expect(low.blocks[0].items[1].rir).toBeUndefined();
    expect(day.blocks[0].items[0].sets).toBe(4); // الأصل لا يتغير
    expect(applyReadinessToDay(day, assessReadiness({ sleep: 3, fatigue: 3, soreness: 3 }))).toBe(day);
  });
});
