import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DataError } from "@/lib/db/errors";
import { GUEST_USER_ID } from "@/lib/db/schema";
import type { SetLog } from "@/lib/domain/types";
import { SYNC_TABLES } from "@/lib/domain/types";
import { fakeClock, omit, openDevice, SYNC_META_KEYS, uniqueDbName, USER_A, type Device } from "./sync-helpers";

let dev: Device;
let clock: ReturnType<typeof fakeClock>;

beforeEach(() => {
  clock = fakeClock();
  dev = openDevice(uniqueDbName(), { now: clock.now });
});
afterEach(async () => {
  dev.db.close();
  await dev.db.delete();
});

async function session(userId = USER_A, title = "صدر") {
  const { session: s } = await dev.repo.startSession({ userId, title }, { onExisting: "abandon" });
  return s;
}

const bench = { exerciseId: "bench-press", loadType: "barbell_total" as const };

describe("logSet", () => {
  it("writes the set and its outbox entry together, instantly, with no network", async () => {
    const s = await session();
    const set = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000, enteredValue: 80, enteredUnit: "kg", reps: 8 });
    expect(set.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(set).toMatchObject({ userId: USER_A, weightG: 80000, reps: 8, setIndex: 0, kind: "work", rev: 1, sync: "local", baseServerRev: null, deletedAt: null });
    expect(await dev.db.sets.get(set.id)).toEqual(set);
    const entry = await dev.db.outbox.get(`sets:${set.id}`);
    expect(entry).toMatchObject({ table: "sets", recordId: set.id, userId: USER_A, attempts: 0 });
    const second = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000, reps: 7 });
    expect(second.setIndex).toBe(1);
    expect(second.performedAt > set.performedAt).toBe(true);
  });

  it("does not duplicate when the same client id is saved twice (double tap)", async () => {
    const s = await session();
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const first = await dev.repo.logSet({ id, sessionId: s.id, ...bench, weightG: 60000, reps: 10 });
    const again = await dev.repo.logSet({ id, sessionId: s.id, ...bench, weightG: 99000, reps: 1 });
    expect(again).toEqual(first);
    expect(await dev.db.sets.count()).toBe(1);
    expect(await dev.db.outbox.where("table").anyOf("sets").count().catch(() => dev.db.outbox.filter((e) => e.table === "sets").count())).toBe(1);
  });

  it("rejects fractional grams, negative weights and unknown sessions", async () => {
    const s = await session();
    await expect(dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000.5 })).rejects.toMatchObject({ code: "invalid_weight" });
    await expect(dev.repo.logSet({ sessionId: s.id, ...bench, weightG: -1 })).rejects.toBeInstanceOf(DataError);
    await expect(dev.repo.logSet({ sessionId: s.id, ...bench, reps: 2.5 })).rejects.toMatchObject({ code: "invalid_reps" });
    await expect(dev.repo.logSet({ sessionId: "nope", ...bench })).rejects.toMatchObject({ code: "not_found" });
    expect(await dev.db.sets.count()).toBe(0);
    expect(await dev.db.outbox.filter((e) => e.table === "sets").count()).toBe(0);
  });

  it("inherits the gym from the session", async () => {
    const gym = "99999999-9999-4999-8999-999999999999";
    const { session: s } = await dev.repo.startSession({ userId: USER_A, title: "x", gymId: gym });
    const set = await dev.repo.logSet({ sessionId: s.id, exerciseId: "leg-press", loadType: "machine", weightG: 120000, reps: 10 });
    expect(set.gymId).toBe(gym);
  });
});

describe("updateSet keeps an edit history", () => {
  it("writes a SetRevision with before/after and bumps rev", async () => {
    const s = await session();
    const set = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000, reps: 8 });
    const edited = await dev.repo.updateSet(set.id, { weightG: 82500, reps: 8 });
    expect(edited).toMatchObject({ weightG: 82500, reps: 8, rev: 2, sync: "local" });
    const again = await dev.repo.updateSet(set.id, { reps: 6, rir: 1 });
    expect(again.rev).toBe(3);

    const history = await dev.repo.getSetHistory(set.id);
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ setId: set.id, userId: USER_A, before: { weightG: 80000 }, after: { weightG: 82500 } });
    expect(history[0].before).not.toHaveProperty("reps"); // لم يتغير
    expect(history[1]).toMatchObject({ before: { reps: 8, rir: null }, after: { reps: 6, rir: 1 } });
    for (const h of history) expect(await dev.db.outbox.get(`setRevisions:${h.id}`)).toBeTruthy();
  });

  it("a no-op edit writes nothing", async () => {
    const s = await session();
    const set = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000, reps: 8 });
    const same = await dev.repo.updateSet(set.id, { weightG: 80000, reps: 8 });
    expect(same.rev).toBe(1);
    expect(await dev.repo.getSetHistory(set.id)).toHaveLength(0);
  });
});

describe("last performances", () => {
  async function workout(day: number, sets: [number, number][], extra: Partial<Parameters<Device["repo"]["logSet"]>[0]> = {}) {
    const { session: s } = await dev.repo.startSession(
      { userId: USER_A, title: `يوم ${day}`, startedAt: `2026-02-${String(day).padStart(2, "0")}T17:00:00.000Z` },
      { onExisting: "abandon" },
    );
    const logged: SetLog[] = [];
    let minute = 0;
    for (const [kg, reps] of sets) {
      logged.push(
        await dev.repo.logSet({
          sessionId: s.id,
          ...bench,
          weightG: kg * 1000,
          reps,
          performedAt: `2026-02-${String(day).padStart(2, "0")}T17:${String(minute++).padStart(2, "0")}:00.000Z`,
          ...extra,
        }),
      );
    }
    await dev.repo.finishSession(s.id);
    return { session: s, sets: logged };
  }

  it("returns the last 5 sessions newest first with their sets and top set", async () => {
    for (let day = 1; day <= 7; day++) await workout(day, [[60 + day, 10], [70 + day, 8], [70 + day, 6]]);
    const last = await dev.repo.getLastPerformances(USER_A, "bench-press");
    expect(last).toHaveLength(5);
    expect(last.map((p) => p.performedAt.slice(0, 10))).toEqual(["2026-02-07", "2026-02-06", "2026-02-05", "2026-02-04", "2026-02-03"]);
    expect(last[0].sets.map((s) => [s.weightG, s.reps])).toEqual([[67000, 10], [77000, 8], [77000, 6]]);
    expect(last[0].top).toMatchObject({ weightG: 77000, reps: 8 }); // أثقل وزن، وعند التعادل الأكثر تكرارًا
    expect((await dev.repo.getLastPerformances(USER_A, "bench-press", 2)).length).toBe(2);
    expect(await dev.repo.getLastPerformances(USER_A, "squat")).toEqual([]);
    expect(await dev.repo.getLastPerformances("someone-else", "bench-press")).toEqual([]);
  });

  it("excludes the current session, deleted sets, deleted sessions and warm-ups", async () => {
    const a = await workout(1, [[60, 10]]);
    const b = await workout(2, [[65, 10], [70, 5]]);
    const c = await workout(3, [[75, 3]]);
    await dev.repo.logSet({ sessionId: c.session.id, ...bench, kind: "warmup", weightG: 20000, reps: 10, performedAt: "2026-02-03T16:50:00.000Z" });

    let last = await dev.repo.getLastPerformances(USER_A, "bench-press", 5, { excludeSessionId: c.session.id });
    expect(last.map((p) => p.sessionId)).toEqual([b.session.id, a.session.id]);

    last = await dev.repo.getLastPerformances(USER_A, "bench-press");
    expect(last[0].sets.map((s) => s.weightG)).toEqual([75000]);
    last = await dev.repo.getLastPerformances(USER_A, "bench-press", 5, { includeWarmups: true });
    expect(last[0].sets.map((s) => s.weightG).sort()).toEqual([20000, 75000]);
    expect(last[0].top?.weightG).toBe(75000);

    await dev.repo.softDelete("sets", b.sets[1].id);
    last = await dev.repo.getLastPerformances(USER_A, "bench-press");
    expect(last[1].sets.map((s) => s.weightG)).toEqual([65000]);

    await dev.repo.softDelete("sessions", c.session.id);
    last = await dev.repo.getLastPerformances(USER_A, "bench-press");
    expect(last.map((p) => p.sessionId)).toEqual([b.session.id, a.session.id]);
  });

  it("is gym and machine aware", async () => {
    const gymA = "aaaaaaaa-0000-4000-8000-000000000001";
    const gymB = "bbbbbbbb-0000-4000-8000-000000000002";
    const press = { exerciseId: "leg-press", loadType: "machine" as const };
    await workout(1, [[100, 10]], { ...press, gymId: gymA, machineLabel: "Hammer" });
    await workout(2, [[60, 10]], { ...press, gymId: gymB, machineLabel: "Technogym" });
    await workout(3, [[110, 10]], { ...press, gymId: gymA, machineLabel: " hammer " });
    await workout(4, [[90, 10]], { ...press, gymId: gymA, machineLabel: "Matrix" });
    await workout(5, [[50, 10]], { ...press, gymId: null });

    const all = await dev.repo.getLastPerformances(USER_A, "leg-press");
    expect(all.map((p) => p.top?.weightG)).toEqual([50000, 90000, 110000, 60000, 100000]);
    const inA = await dev.repo.getLastPerformances(USER_A, "leg-press", 5, { gymId: gymA });
    expect(inA.map((p) => p.top?.weightG)).toEqual([90000, 110000, 100000]);
    const hammer = await dev.repo.getLastPerformances(USER_A, "leg-press", 5, { gymId: gymA, machineLabel: "Hammer" });
    expect(hammer.map((p) => p.top?.weightG)).toEqual([110000, 100000]);
    const noGym = await dev.repo.getLastPerformances(USER_A, "leg-press", 5, { gymId: null });
    expect(noGym.map((p) => p.top?.weightG)).toEqual([50000]);
  });
});

describe("soft delete, undo and purge", () => {
  it("delete hides, undo restores, and both are queued for sync", async () => {
    const s = await session();
    const set = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000, reps: 8 });
    const deleted = await dev.repo.softDelete("sets", set.id);
    expect(deleted.deletedAt).not.toBeNull();
    expect(await dev.repo.getSessionSets(s.id)).toEqual([]);
    expect(await dev.db.sets.get(set.id)).toBeTruthy(); // ما زال موجودًا
    expect((await dev.repo.listDeleted("sets", USER_A)).map((x) => x.id)).toEqual([set.id]);

    const restored = await dev.repo.undoDelete("sets", set.id);
    expect(restored).toMatchObject({ deletedAt: null, weightG: 80000, reps: 8, rev: 3 });
    expect((await dev.repo.getSessionSets(s.id)).map((x) => x.id)).toEqual([set.id]);
  });

  it("deleting a session takes its sets with it, and undo brings back exactly those", async () => {
    const s = await session();
    const keep = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000, reps: 8 });
    const gone = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000, reps: 7 });
    await dev.repo.softDelete("sets", gone.id); // حُذفت لوحدها قبل الجلسة
    await dev.repo.softDelete("sessions", s.id);
    expect((await dev.db.sets.get(keep.id))?.deletedAt).not.toBeNull();
    await dev.repo.undoDelete("sessions", s.id);
    expect((await dev.db.sessions.get(s.id))?.deletedAt).toBeNull();
    expect((await dev.db.sets.get(keep.id))?.deletedAt).toBeNull();
    expect((await dev.db.sets.get(gone.id))?.deletedAt).not.toBeNull(); // تبقى محذوفة
  });

  it("purges only records deleted more than 30 days ago AND confirmed by the server", async () => {
    const s = await session();
    const mk = (reps: number) => dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 50000, reps });
    const oldSynced = await mk(1);
    const oldUnsynced = await mk(2);
    const recentSynced = await mk(3);
    const alive = await mk(4);
    const oldSyncedButQueued = await mk(5);
    for (const x of [oldSynced, oldUnsynced, oldSyncedButQueued]) await dev.repo.softDelete("sets", x.id);
    clock.advance(31 * 86_400_000);
    await dev.repo.softDelete("sets", recentSynced.id);

    // نحاكي تأكيد السيرفر لبعضها.
    for (const x of [oldSynced, recentSynced, alive, oldSyncedButQueued]) {
      await dev.db.sets.update(x.id, { sync: "synced", baseServerRev: 5 });
      if (x !== oldSyncedButQueued) await dev.db.outbox.delete(`sets:${x.id}`);
    }
    const purged = await dev.repo.purgeDeleted();
    expect(purged).toBe(1);
    expect(await dev.db.sets.get(oldSynced.id)).toBeUndefined();
    expect(await dev.db.sets.get(oldUnsynced.id)).toBeTruthy(); // لم يؤكده السيرفر → يبقى
    expect(await dev.db.sets.get(oldSyncedButQueued.id)).toBeTruthy(); // له بند صادر → يبقى
    expect(await dev.db.sets.get(recentSynced.id)).toBeTruthy(); // أقل من 30 يوم
    expect(await dev.db.sets.get(alive.id)).toBeTruthy();
    await expect(dev.repo.undoDelete("sets", oldSynced.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("never purges guest data (nothing confirmed it)", async () => {
    const s = await session(GUEST_USER_ID);
    const set = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 50000, reps: 5 });
    await dev.repo.softDelete("sets", set.id);
    await dev.db.sets.update(set.id, { sync: "synced" });
    await dev.db.outbox.clear();
    clock.advance(90 * 86_400_000);
    expect(await dev.repo.purgeDeleted()).toBe(0);
    expect(await dev.db.sets.get(set.id)).toBeTruthy();
  });
});

describe("crash recovery", () => {
  it("after a sudden close the same session, sets and half-typed input come back", async () => {
    const name = dev.name;
    const { session: s } = await dev.repo.startSession({ userId: USER_A, title: "ظهر", dayId: "pull-a", programId: "p1", weekIndex: 3 });
    const s1 = await dev.repo.logSet({ sessionId: s.id, exerciseId: "row", loadType: "barbell_total", weightG: 70000, reps: 10 });
    const s2 = await dev.repo.logSet({ sessionId: s.id, exerciseId: "row", loadType: "barbell_total", weightG: 70000, reps: 9 });
    await dev.repo.saveDraft(USER_A, { sessionId: s.id, exerciseId: "row", itemId: "i1", setIndex: 2, weightText: "٧٢٫٥", repsText: "", ui: { scrollY: 420 } });

    // إغلاق مفاجئ: لا finish ولا أي تنظيف.
    dev.db.close();
    dev = openDevice(name, { now: clock.now });

    const back = await dev.repo.recoverActiveSession(USER_A);
    expect(back?.session).toMatchObject({ id: s.id, status: "active", dayId: "pull-a", weekIndex: 3 });
    expect(back?.sets.map((x) => x.id)).toEqual([s1.id, s2.id]);
    expect(back?.draft).toMatchObject({ exerciseId: "row", setIndex: 2, weightText: "٧٢٫٥", ui: { scrollY: 420 } });
    expect(await dev.db.outbox.count()).toBe(3); // الجلسة + مجموعتان ما زالت تنتظر الرفع

    // startSession لا ينشئ جلسة ثانية.
    const again = await dev.repo.startSession({ userId: USER_A, title: "غير" });
    expect(again).toMatchObject({ resumed: true, session: { id: s.id } });

    await dev.repo.finishSession(s.id);
    expect(await dev.repo.recoverActiveSession(USER_A)).toBeNull();
    expect(await dev.repo.getDraft(USER_A)).toBeNull();
    expect((await dev.db.sessions.get(s.id))?.status).toBe("done");
  });

  it("abandoning keeps the old session's sets", async () => {
    const { session: old } = await dev.repo.startSession({ userId: USER_A, title: "قديم" });
    const set = await dev.repo.logSet({ sessionId: old.id, ...bench, weightG: 50000, reps: 5 });
    const { session: fresh, resumed } = await dev.repo.startSession({ userId: USER_A, title: "جديد" }, { onExisting: "abandon" });
    expect(resumed).toBe(false);
    expect(fresh.id).not.toBe(old.id);
    expect((await dev.db.sessions.get(old.id))?.status).toBe("abandoned");
    expect(await dev.db.sets.get(set.id)).toMatchObject({ weightG: 50000, deletedAt: null });
  });
});

describe("guest → account", () => {
  it("re-owns every guest record and queues it for upload without changing ids or values", async () => {
    const s = await session(GUEST_USER_ID);
    const set1 = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000, reps: 8 });
    const set2 = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 82500, reps: 6 });
    await dev.repo.updateSet(set2.id, { reps: 7 });
    await dev.repo.createRecord("bodyMetrics", GUEST_USER_ID, { date: "2026-01-01", measuredAt: "2026-01-01T05:00:00.000Z", weightG: 78500, measurementsMm: { waist: 840 }, bodyFatPermille: null });
    await dev.repo.saveSettings(GUEST_USER_ID, { unit: "lb" });
    await dev.repo.saveDraft(GUEST_USER_ID, { sessionId: s.id, exerciseId: "bench-press", itemId: null, setIndex: 2, weightText: "85", repsText: "" });
    // بيانات حساب آخر على نفس الجهاز لا تُمس.
    const other = await dev.repo.createRecord("gyms", "other-user", { name: "x", unit: null, barWeightsG: [], platesG: [] });

    const moved = await dev.repo.reownGuestData(USER_A);
    expect(moved).toBe(6); // جلسة + مجموعتان + سجل تعديل + قياس + إعدادات

    for (const name of SYNC_TABLES) {
      expect(await dev.db.table(name).where("userId").equals(GUEST_USER_ID).count(), name).toBe(0);
    }
    expect(await dev.db.sets.get(set1.id)).toMatchObject({ userId: USER_A, weightG: 80000, reps: 8, sync: "local", baseServerRev: null });
    expect(await dev.db.sets.get(set2.id)).toMatchObject({ userId: USER_A, weightG: 82500, reps: 7 });
    expect((await dev.db.sessions.get(s.id))?.userId).toBe(USER_A);
    expect(await dev.db.settings.get(USER_A)).toMatchObject({ id: USER_A, userId: USER_A, unit: "lb" });
    expect(await dev.db.settings.get(GUEST_USER_ID)).toBeUndefined();
    expect((await dev.repo.getSetHistory(set2.id))[0].userId).toBe(USER_A);
    expect((await dev.repo.getDraft(USER_A))?.weightText).toBe("85");

    const outbox = await dev.db.outbox.toArray();
    expect(outbox.filter((e) => e.userId === USER_A)).toHaveLength(6);
    expect(outbox.filter((e) => e.userId === GUEST_USER_ID)).toHaveLength(0);
    expect(await dev.db.gyms.get(other.id)).toMatchObject({ userId: "other-user" });
    expect((await dev.repo.getActiveSession(USER_A))?.id).toBe(s.id);
    await expect(dev.repo.reownGuestData(GUEST_USER_ID)).rejects.toMatchObject({ code: "guest_target" });
  });
});

describe("backup and restore", () => {
  async function seed() {
    const s = await session();
    const sets: SetLog[] = [];
    for (let i = 0; i < 20; i++) sets.push(await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 60000 + i * 2500, reps: 10 - (i % 5) }));
    await dev.repo.updateSet(sets[0].id, { reps: 12 });
    await dev.repo.createRecord("bodyMetrics", USER_A, { date: "2026-01-01", measuredAt: "2026-01-01T05:00:00.000Z", weightG: 78500, measurementsMm: { waist: 840 }, bodyFatPermille: 182 });
    await dev.repo.finishSession(s.id);
    return { s, sets };
  }

  const values = async () => {
    const out: Record<string, unknown[]> = {};
    for (const name of SYNC_TABLES) {
      const rows = (await dev.db.table(name).toArray()) as Record<string, unknown>[];
      out[name] = rows
        .map((row) => omit(row, SYNC_META_KEYS))
        .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    }
    return out;
  };

  it("export → wipe → import restores every record and value (round trip)", async () => {
    await seed();
    const before = await values();
    const json = JSON.stringify(await dev.repo.exportData(USER_A));

    // أسوأ حالة: القاعدة انمسحت بالكامل (سفاري مسح بيانات الموقع).
    await dev.db.delete();
    dev = openDevice(uniqueDbName(), { now: clock.now });
    expect(await dev.db.sets.count()).toBe(0);

    const result = await dev.repo.importData(json, { userId: USER_A });
    expect(result).toEqual({ added: 23, updated: 0, unchanged: 0 }); // جلسة + 20 مجموعة + تعديل + قياس
    expect(await values()).toEqual(before);
    // كل ما استُعيد ينتظر الرفع للحساب.
    expect(await dev.db.outbox.count()).toBe(23);
    // الاستيراد مرة ثانية لا يكرر شيئًا.
    expect(await dev.repo.importData(json, { userId: USER_A })).toEqual({ added: 0, updated: 0, unchanged: 23 });
    expect(await dev.db.sets.count()).toBe(20);
  });

  it("restoring a backup reverts bad edits and deletions, keeps newer records, and is itself undoable", async () => {
    const { s, sets } = await seed();
    const backup = await dev.repo.createBackup(USER_A, "manual");
    expect(backup.recordCount).toBe(23);
    const before = await values();

    await dev.repo.updateSet(sets[3].id, { weightG: 1000, reps: 99 }); // تعديل خاطئ
    await dev.repo.softDelete("sets", sets[4].id); // حذف بالغلط
    await dev.db.sets.delete(sets[5].id); // فقد سجل (خلل)
    const newer = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 100000, reps: 1 }); // بعد النسخة

    const result = await dev.repo.restoreBackup(backup.id);
    expect(result).toMatchObject({ added: 1, updated: 2 });
    const after = await values();
    const withoutNewer = { ...after, sets: after.sets.filter((x) => (x as { id: string }).id !== newer.id) };
    // سجلات التعديل زادت (الاستعادة نفسها تُسجَّل كتعديل)، والباقي مطابق تمامًا.
    expect({ ...withoutNewer, setRevisions: [] }).toEqual({ ...before, setRevisions: [] });
    expect(await dev.db.sets.get(newer.id)).toMatchObject({ weightG: 100000 }); // لم يُمسح
    expect(await dev.db.sets.get(sets[3].id)).toMatchObject({ weightG: 67500, reps: 7, sync: "local" });
    expect((await dev.db.sets.get(sets[3].id))?.rev).toBeGreaterThan(2);
    const hist = await dev.repo.getSetHistory(sets[3].id);
    expect(hist[hist.length - 1]).toMatchObject({ before: { weightG: 1000, reps: 99 }, after: { weightG: 67500, reps: 7 } });

    const list = await dev.repo.listBackups(USER_A);
    expect(list.map((b) => b.reason).sort()).toEqual(["manual", "pre-restore"]);
    expect(list[0]).not.toHaveProperty("bundle");
  });

  it("takes an automatic backup once a day and keeps the last three", async () => {
    await seed();
    expect(await dev.repo.runDailyBackup(USER_A)).not.toBeNull();
    expect(await dev.repo.runDailyBackup(USER_A)).toBeNull(); // نفس اليوم
    for (let day = 0; day < 5; day++) {
      clock.advance(24 * 3_600_000);
      expect(await dev.repo.runDailyBackup(USER_A)).not.toBeNull();
    }
    const list = await dev.repo.listBackups(USER_A);
    expect(list).toHaveLength(3);
    expect(list.every((b) => b.reason === "daily" && b.recordCount === 23)).toBe(true);
    expect(await dev.repo.runDailyBackup("user-with-no-data")).toBeNull();
  });

  it("refuses corrupt files without touching the database", async () => {
    await seed();
    const count = await dev.db.sets.count();
    await expect(dev.repo.importData("{not json", { userId: USER_A })).rejects.toMatchObject({ code: "invalid_backup" });
    await expect(dev.repo.importData({ format: "other" }, { userId: USER_A })).rejects.toMatchObject({ code: "invalid_backup" });
    const bundle = await dev.repo.exportData(USER_A);
    await expect(dev.repo.importData({ ...bundle, schemaVersion: 999 }, { userId: USER_A })).rejects.toMatchObject({ code: "invalid_backup" });
    const broken = JSON.parse(JSON.stringify(bundle));
    delete broken.tables.sets[0].id;
    await expect(dev.repo.importData(broken, { userId: USER_A })).rejects.toMatchObject({ code: "invalid_backup" });
    expect(await dev.db.sets.count()).toBe(count);
  });

  it("imports a guest export into an account", async () => {
    const s = await session(GUEST_USER_ID);
    await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 80000, reps: 8 });
    const bundle = await dev.repo.exportData(GUEST_USER_ID);
    await dev.db.delete();
    dev = openDevice(uniqueDbName(), { now: clock.now });
    await dev.repo.importData(bundle, { userId: USER_A });
    expect((await dev.db.sets.toArray())[0]).toMatchObject({ userId: USER_A, weightG: 80000 });
  });
});

describe("sync status indicator", () => {
  it("guest = on device; account with pending = on device; nothing pending = in account", async () => {
    const g = await session(GUEST_USER_ID);
    await dev.repo.logSet({ sessionId: g.id, ...bench, weightG: 1000, reps: 1 });
    expect(await dev.repo.getSyncStatus(GUEST_USER_ID)).toMatchObject({ level: "device", isGuest: true, pending: 2, problem: null });

    const s = await session(USER_A);
    const set = await dev.repo.logSet({ sessionId: s.id, ...bench, weightG: 1000, reps: 1 });
    let st = await dev.repo.getSyncStatus(USER_A);
    expect(st).toMatchObject({ level: "device", isGuest: false, pending: 2, conflicts: 0, errors: 0 });
    expect(st.oldestPendingAt).toBe((await dev.db.outbox.get(`sessions:${s.id}`))?.enqueuedAt);

    await dev.db.outbox.where("userId").equals(USER_A).delete();
    expect((await dev.repo.getSyncStatus(USER_A)).level).toBe("account");

    await dev.db.sets.update(set.id, { sync: "error" });
    st = await dev.repo.getSyncStatus(USER_A);
    expect(st).toMatchObject({ level: "problem", problem: "rejected", errors: 1 });
  });
});
