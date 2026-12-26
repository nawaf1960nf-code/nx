import { describe, expect, it } from "vitest";
import { programFromDay } from "@/components/body-screens/day-utils";
import { TABLE_SCHEMAS } from "@/lib/data-io/schemas";
import type { Program, ProgramDay } from "@/lib/domain/types";
import { getBuiltinPrograms } from "@/lib/programs";
import { isUsableProgram, storedProgramStrictSchema } from "@/lib/programs/stored-schema";
import { applyProposal } from "@/lib/trainer/proposal";

/** D-01: شكل البرنامج المخزَّن يُفحص كاملًا عند الاستيراد، والقراءة تتجاهل غير الصالح بدل أن ترمي. */

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const builtin = () => clone(getBuiltinPrograms()[1] ?? getBuiltinPrograms()[0]) as Program;
const issues = (v: unknown) => {
  const r = storedProgramStrictSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};

describe("stored program schema", () => {
  it("accepts every program the app itself produces (built-in, owner, one-day saved workout, trainer proposal)", () => {
    const all = getBuiltinPrograms();
    expect(all.length).toBeGreaterThan(3);
    for (const p of all) {
      expect(issues(clone(p)), p.id).toEqual([]);
      expect(isUsableProgram(clone(p)), p.id).toBe(true);
    }
    const day = clone(all[1].days[0]) as ProgramDay;
    expect(issues(programFromDay(day, "beginner"))).toEqual([]);
    const item = all[1].days[0].blocks[0].items[0];
    const proposal = applyProposal(all[1], [{ dayId: all[1].days[0].id, itemId: item.id, sets: 5 }], { proposalId: "00000000-0000-4000-8000-000000000001", title: "خطة" });
    expect(issues(proposal.program)).toEqual([]);
  });

  it("refuses the malformed shapes that used to crash the screens", () => {
    const cases: [string, (p: Record<string, unknown>) => void][] = [
      ["blocks is a string", (p) => ((p.days as Record<string, unknown>[])[0].blocks = "not-an-array")],
      ["days is an object", (p) => (p.days = { length: 1 })],
      ["days is empty", (p) => (p.days = [])],
      ["items missing", (p) => delete ((p.days as { blocks: Record<string, unknown>[] }[])[0].blocks[0] as Record<string, unknown>).items],
      ["target missing", (p) => delete ((p.days as { blocks: { items: Record<string, unknown>[] }[] }[])[0].blocks[0].items[0] as Record<string, unknown>).target],
      ["sets is text", (p) => ((p.days as { blocks: { items: Record<string, unknown>[] }[] }[])[0].blocks[0].items[0].sets = "3")],
      ["phases is null", (p) => (p.phases = null)],
      ["defaultWeek missing", (p) => delete p.defaultWeek],
      ["defaultWeek points at an unknown day", (p) => (p.defaultWeek = ["nope", null, null, null, null, null, null])],
      ["weeks is zero", (p) => (p.weeks = 0)],
      ["title is a string", (p) => (p.title = "x")],
      ["name has no en", (p) => ((p.days as Record<string, unknown>[])[0].name = { ar: "x" })],
      ["unknown top-level key", (p) => (p.anythingElse = { injuries: "x" })],
      ["unknown item key", (p) => ((p.days as { blocks: { items: Record<string, unknown>[] }[] }[])[0].blocks[0].items[0].extra = 1)],
      ["duplicate day id", (p) => (p.days as unknown[]).push(clone((p.days as unknown[])[0]))],
    ];
    for (const [label, mutate] of cases) {
      const p = builtin() as unknown as Record<string, unknown>;
      mutate(p);
      expect(issues(p).length, label).toBeGreaterThan(0);
    }
    for (const v of [null, undefined, "x", 5, [], {}]) expect(isUsableProgram(v)).toBe(false);
  });

  it("the reader check tolerates unknown keys (a newer app version) but not a broken structure, and never throws", () => {
    const p = builtin() as unknown as Record<string, unknown>;
    p.futureField = { a: 1 };
    expect(isUsableProgram(p)).toBe(true);
    const broken = builtin() as unknown as Record<string, unknown>;
    (broken.days as Record<string, unknown>[])[0].blocks = "not-an-array";
    expect(isUsableProgram(broken)).toBe(false);
    const hostile = new Proxy({}, { get: () => { throw new Error("boom"); }, ownKeys: () => { throw new Error("boom"); } });
    expect(isUsableProgram(hostile)).toBe(false);
  });

  it("the import schema uses the strict program shape (the auditor's D-01 file is refused)", () => {
    const meta = { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", userId: "guest", createdAt: "2026-12-20T17:00:00.000Z", updatedAt: "2026-12-20T17:00:00.000Z", deviceId: "d", rev: 1, baseServerRev: null, deletedAt: null, sync: "local" };
    const bad = { id: "p", title: { ar: "برنامج", en: "Program" }, weeks: 4, phases: [], days: [{ id: "d1", name: { ar: "x", en: "x" }, blocks: "not-an-array" }], defaultWeek: ["d1", null, null, null, null, null, null], daysPerWeek: 1 };
    expect(TABLE_SCHEMAS.userPrograms.safeParse({ ...meta, active: true, startedOn: "2026-12-01", weekOrder: null, program: bad }).success).toBe(false);
    expect(TABLE_SCHEMAS.userPrograms.safeParse({ ...meta, active: true, startedOn: "2026-12-01", weekOrder: null, program: builtin() }).success).toBe(true);
  });
});
