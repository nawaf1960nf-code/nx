import { describe, expect, it } from "vitest";
import type { Program } from "@/lib/domain/types";
import { getBuiltinPrograms } from "@/lib/programs";
import { adherence, applyProposal, diffOutline, parseAdjustments, proposalProgramId, readOutline, trainerSchemas } from "@/lib/trainer";

const id = "00000000-0000-4000-8000-000000000001";

function tiny(): Program {
  return {
    id: "base", version: 3, title: { ar: "أساس", en: "Base" }, summary: { ar: "", en: "" }, audience: "any", goal: "muscle", level: "beginner", place: "gym",
    weeks: 8, daysPerWeek: 3, phases: [], defaultWeek: ["a", null, "b", null, null, null, null], source: "builtin",
    days: [
      { id: "a", name: { ar: "أ", en: "A" }, focus: [], estMinutes: 50, blocks: [{ id: "b1", type: "straight", items: [
        { id: "bench", exerciseId: "barbell-bench-press", sets: 3, target: { kind: "reps", min: 8, max: 10 }, restSec: 120, alternativeIds: [] },
        { id: "plank", exerciseId: "plank", sets: 2, target: { kind: "time", seconds: 45 }, restSec: 60, alternativeIds: [] },
      ] }] },
      { id: "b", name: { ar: "ب", en: "B" }, focus: [], estMinutes: 50, blocks: [{ id: "b2", type: "straight", items: [
        { id: "squat", exerciseId: "barbell-squat", sets: 4, target: { kind: "reps", min: 5, max: 5, perSide: "leg" }, restSec: 180, alternativeIds: [] },
      ] }] },
    ],
  } as Program;
}

describe("program proposal", () => {
  it("builds a NEW program (new id, source coach) and leaves the base untouched", () => {
    const base = tiny();
    const frozen = JSON.stringify(base);
    const out = applyProposal(base, [{ dayId: "a", itemId: "bench", sets: 4, repsMin: 6, repsMax: 8 }, { dayId: "b", itemId: "squat", sets: 5 }], { proposalId: id, title: "أسبوع أثقل" });
    expect(JSON.stringify(base)).toBe(frozen);
    expect(out.applied).toBe(2);
    expect(out.skipped).toEqual([]);
    expect(out.program.id).toBe(proposalProgramId(id));
    expect(out.program.id).not.toBe(base.id);
    expect(out.program.source).toBe("coach");
    expect(out.program.title).toEqual({ ar: "أسبوع أثقل", en: "أسبوع أثقل" });
    const bench = out.program.days[0].blocks[0].items[0];
    expect([bench.sets, bench.target]).toEqual([4, { kind: "reps", min: 6, max: 8 }]);
    const squat = out.program.days[1].blocks[0].items[0];
    expect([squat.sets, squat.target]).toEqual([5, { kind: "reps", min: 5, max: 5, perSide: "leg" }]); // المدى لم يُرسل: يبقى
    expect(out.program.days[0].blocks[0].items[1].sets).toBe(2); // ما لم يُعدَّل يبقى
  });

  it("adjustments that do not match the base are skipped and reported, never guessed", () => {
    const out = applyProposal(tiny(), [
      { dayId: "a", itemId: "nope", sets: 9 },
      { dayId: "zzz", itemId: "bench", sets: 9 },
      { dayId: "a", itemId: "plank", sets: 3, repsMin: 5, repsMax: 6 }, // مدى تكرارات لتمرين بالوقت
      { dayId: "a", itemId: "plank", sets: 3 },
    ], { proposalId: id, title: "t" });
    expect(out.applied).toBe(1);
    expect(out.skipped.map((s) => s.itemId)).toEqual(["nope", "bench", "plank"]);
    expect(out.program.days[0].blocks[0].items[0].sets).toBe(3);
    expect(out.program.days[0].blocks[0].items[1]).toMatchObject({ sets: 3, target: { kind: "time", seconds: 45 } });
  });

  it("outline + diff: only what changed is sent", () => {
    const base = readOutline(tiny());
    expect(base?.days.map((d) => d.items.map((i) => [i.id, i.sets, i.reps]))).toEqual([[["bench", 3, { min: 8, max: 10 }], ["plank", 2, null]], [["squat", 4, { min: 5, max: 5 }]]]);
    const edited = structuredClone(base!);
    edited.days[0].items[0].sets = 4;
    edited.days[1].items[0].reps = { min: 3, max: 5 };
    edited.days[0].items[1].sets = 2;
    expect(diffOutline(base!, edited)).toEqual([{ dayId: "a", itemId: "bench", sets: 4 }, { dayId: "b", itemId: "squat", sets: 4, repsMin: 3, repsMax: 5 }]);
    expect(diffOutline(base!, structuredClone(base!))).toEqual([]);
  });

  it("an untrusted program from another device is read defensively", () => {
    expect(readOutline(null)).toBeNull();
    expect(readOutline({ id: "x" })).toBeNull();
    expect(readOutline({ id: "x", title: { ar: "a", en: "b" }, days: "no" })).toBeNull();
    expect(readOutline({ id: "x", title: { ar: "a", en: "b" }, days: [{ id: "d", name: { ar: "a", en: "b" }, blocks: [{ items: [{ id: "i", exerciseId: "e", sets: "3", target: { kind: "reps", min: 1, max: 2 } }] }] }] })).toBeNull();
    // كل البرامج المضمّنة تُقرأ.
    for (const p of getBuiltinPrograms()) expect(readOutline(p)?.days.length, p.id).toBe(p.days.length);
  });

  it("adjustments from the server are re-validated on the client", () => {
    expect(parseAdjustments([{ dayId: "a", itemId: "bench", sets: 4, repsMin: 6, repsMax: 8 }])).toHaveLength(1);
    for (const bad of [null, {}, [{ dayId: "a", itemId: "b", sets: 0 }], [{ dayId: "a", itemId: "b", sets: 21 }], [{ dayId: "a", itemId: "b", sets: 3, repsMin: 9, repsMax: 8 }], [{ dayId: "a", itemId: "b", sets: 3, repsMin: 5 }], [{ dayId: "a", itemId: "b", sets: 2.5 }]]) {
      expect(parseAdjustments(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("trainer request schemas", () => {
  it("accept requires literal consent", () => {
    const code = "ABCD2345WXYZ";
    expect(trainerSchemas.accept.safeParse({ code, consent: true, shareBodyWeight: false }).success).toBe(true);
    expect(trainerSchemas.accept.safeParse({ code, consent: false, shareBodyWeight: false }).success).toBe(false);
    expect(trainerSchemas.accept.safeParse({ code, shareBodyWeight: false }).success).toBe(false);
    // لا يمكن طلب مشاركة غير وزن الجسم (لا دورة ولا صور).
    expect(trainerSchemas.accept.safeParse({ code, consent: true, shareBodyWeight: true, shareCycle: true }).success).toBe(false);
    expect(trainerSchemas.consent.safeParse({ linkId: id, shareBodyWeight: true, sharePhotos: true }).success).toBe(false);
  });

  it("comments and names are trimmed, bounded, and control characters are removed", () => {
    expect(trainerSchemas.comment.parse({ linkId: id, sessionId: id, body: "  ممتاز\u0000\u0007  " }).body).toBe("ممتاز");
    expect(trainerSchemas.comment.safeParse({ linkId: id, sessionId: id, body: "   " }).success).toBe(false);
    expect(trainerSchemas.comment.safeParse({ linkId: id, sessionId: id, body: "x".repeat(1001) }).success).toBe(false);
    expect(trainerSchemas.enable.safeParse({ name: "x" }).success).toBe(false);
    expect(trainerSchemas.enable.parse({ name: " الكابتن " }).name).toBe("الكابتن");
  });

  it("a proposal cannot carry a program body, only bounded adjustments", () => {
    const ok = { linkId: id, base: "builtin:ppl-6", title: "t", note: "", adjustments: [{ dayId: "a", itemId: "b", sets: 3 }] };
    expect(trainerSchemas.propose.parse(ok).note).toBeNull();
    expect(trainerSchemas.propose.safeParse({ ...ok, program: {} }).success).toBe(false);
    expect(trainerSchemas.propose.safeParse({ ...ok, base: "builtin:../x" }).success).toBe(false);
    expect(trainerSchemas.propose.safeParse({ ...ok, base: "other" }).success).toBe(false);
    expect(trainerSchemas.propose.safeParse({ ...ok, adjustments: [{ dayId: "a", itemId: "b", sets: 3, weightG: 100000 }] }).success).toBe(false);
    expect(trainerSchemas.propose.safeParse({ ...ok, adjustments: Array.from({ length: 301 }, () => ({ dayId: "a", itemId: "b", sets: 3 })) }).success).toBe(false);
    expect(trainerSchemas.weights.safeParse({ linkId: id, rows: [{ date: "2026-12-01", weightG: 70000, bodyFat: 20 }] }).success).toBe(false);
    expect(trainerSchemas.weights.safeParse({ linkId: id, rows: [{ date: "2026-12-01", weightG: 70000 }] }).success).toBe(true);
  });
});

describe("adherence", () => {
  it("done ÷ planned, clamped; null when no plan is known", () => {
    expect(adherence(6, 4, 2)).toBe(0.75); // 6 ÷ (4 × 2)
    expect(adherence(10, 4, 2)).toBe(1);
    expect(adherence(0, 4, 4)).toBe(0);
    expect(adherence(3, null, 4)).toBeNull();
    expect(adherence(3, 0, 4)).toBeNull();
  });
});
