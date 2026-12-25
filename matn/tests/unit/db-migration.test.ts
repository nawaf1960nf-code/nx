import { describe, expect, it } from "vitest";
import Dexie from "dexie";
import { MIGRATIONS, SCHEMA_VERSION, type Migration } from "@/lib/db/schema";
import { GUEST_USER_ID } from "@/lib/db/schema";
import { SYNC_TABLES } from "@/lib/domain/types";
import { fakeClock, mulberry32, openDevice, seededUuid, uniqueDbName, USER_A } from "./sync-helpers";

const ALL_TABLES = [...SYNC_TABLES, "outbox", "conflicts", "meta", "backups"] as const;

/** لقطة كاملة لكل جدول: العدد وكل القيم. */
async function snapshot(db: Dexie): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const name of ALL_TABLES) {
    const rows = await db.table(name).toArray();
    out[name] = rows.sort((a, b) => JSON.stringify(a.id ?? a.key).localeCompare(JSON.stringify(b.id ?? b.key)));
  }
  return out;
}

/** يملأ قاعدة بالمخطط الحالي ببيانات واقعية (حسابان، محذوفات، تعديلات، قياسات). */
async function populate(name: string) {
  const rand = mulberry32(7);
  const clock = fakeClock();
  const dev = openDevice(name, { now: clock.now, uuid: seededUuid(rand) });
  for (const userId of [USER_A, GUEST_USER_ID]) {
    for (let d = 0; d < 6; d++) {
      const { session } = await dev.repo.startSession({ userId, title: `جلسة ${d}`, dayId: `day-${d % 3}` }, { onExisting: "abandon" });
      for (let i = 0; i < 25; i++) {
        const set = await dev.repo.logSet({
          sessionId: session.id,
          exerciseId: ["bench-press", "squat", "row", "leg-press"][i % 4],
          loadType: i % 4 === 3 ? "machine" : "barbell_total",
          weightG: 20000 + Math.floor(rand() * 400) * 250,
          enteredValue: 80,
          enteredUnit: i % 2 ? "kg" : "lb",
          reps: 1 + Math.floor(rand() * 15),
          rir: i % 3,
          machineLabel: i % 4 === 3 ? "Hammer" : null,
        });
        if (i % 7 === 0) await dev.repo.updateSet(set.id, { reps: 20 });
        if (i % 11 === 0) await dev.repo.softDelete("sets", set.id);
      }
      await dev.repo.finishSession(session.id);
    }
    await dev.repo.createRecord("bodyMetrics", userId, { date: "2026-01-01", measuredAt: "2026-01-01T05:00:00.000Z", weightG: 78500, measurementsMm: { waist: 840, chest: 1020 }, bodyFatPermille: 182 });
    await dev.repo.createRecord("gyms", userId, { name: "نادي الحي", unit: "kg", barWeightsG: [20000], platesG: [25000, 20000] });
    await dev.repo.saveSettings(userId, { unit: "lb", extra: { theme: "dark" } });
    await dev.repo.createBackup(userId, "manual");
  }
  await dev.repo.saveDraft(USER_A, { sessionId: "s", exerciseId: "row", itemId: null, setIndex: 1, weightText: "٧٠", repsText: "٨" });
  const snap = await snapshot(dev.db);
  dev.db.close();
  return snap;
}

describe("schema upgrades never lose or change records", () => {
  it("migration list is numbered 1..n with no gaps", () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1));
    expect(SCHEMA_VERSION).toBe(MIGRATIONS.length);
  });

  it("a v2 upgrade over a populated v1 copy keeps counts and values identical", async () => {
    const name = uniqueDbName("migrate");
    const before = await populate(name);
    expect(before.sets).toHaveLength(300);
    expect(before.sessions).toHaveLength(12);
    expect(before.setRevisions.length).toBeGreaterThan(40);
    expect(before.outbox.length).toBeGreaterThan(300);

    // ترحيل تجريبي: فهرس جديد، جدول جديد، وحقل جديد على كل مجموعة.
    const v2: Migration = {
      version: SCHEMA_VERSION + 1,
      note: "اختبار: إضافة حقل وفهرس وجدول",
      stores: {
        sets: "id, userId, [userId+sync], deletedAt, sessionId, [userId+exerciseId+performedAt], [userId+kind]",
        dummyNotes: "id, userId",
      },
      upgrade: (tx) =>
        tx
          .table("sets")
          .toCollection()
          .modify((s: Record<string, unknown>) => {
            s.tags = [];
          }),
    };
    const upgraded = openDevice(name, { migrations: [...MIGRATIONS, v2] });
    await upgraded.db.open();
    expect(upgraded.db.verno).toBe(SCHEMA_VERSION + 1);
    const after = await snapshot(upgraded.db);

    for (const table of ALL_TABLES) {
      expect(after[table].length, `count of ${table}`).toBe(before[table].length);
    }
    const withoutTags = after.sets.map((s) => {
      const { tags, ...rest } = s as Record<string, unknown>;
      expect(tags).toEqual([]);
      return rest;
    });
    expect(withoutTags).toEqual(before.sets);
    for (const table of ALL_TABLES) {
      if (table !== "sets") expect(after[table], `values of ${table}`).toEqual(before[table]);
    }

    // القاعدة بعد الترقية تعمل: القراءة بالفهرس الجديد والكتابة عبر المستودع.
    expect(await upgraded.db.table("sets").where("[userId+kind]").equals([USER_A, "work"]).count()).toBe(150);
    const last = await upgraded.repo.getLastPerformances(USER_A, "bench-press");
    expect(last).toHaveLength(5);
    const { session } = await upgraded.repo.startSession({ userId: USER_A, title: "بعد الترقية" });
    await upgraded.repo.logSet({ sessionId: session.id, exerciseId: "squat", loadType: "barbell_total", weightG: 100000, reps: 5 });
    expect(await upgraded.db.sets.count()).toBe(301);
    upgraded.db.close();
    await upgraded.db.delete();
  });

  it("a failing upgrade rolls back completely: the old data is still there untouched", async () => {
    const name = uniqueDbName("migrate-fail");
    const before = await populate(name);
    const bad: Migration = {
      version: SCHEMA_VERSION + 1,
      note: "اختبار: ترحيل ينكسر في النص",
      stores: { sets: "id, userId, [userId+sync], deletedAt, sessionId, [userId+exerciseId+performedAt]" },
      upgrade: async (tx) => {
        let n = 0;
        await tx
          .table("sets")
          .toCollection()
          .modify((s: Record<string, unknown>) => {
            s.weightG = 0; // إفساد متعمد
            if (++n === 150) throw new Error("boom");
          });
      },
    };
    const broken = openDevice(name, { migrations: [...MIGRATIONS, bad] });
    await expect(broken.db.open()).rejects.toThrow();
    broken.db.close();

    const reopened = openDevice(name);
    await reopened.db.open();
    expect(reopened.db.verno).toBe(SCHEMA_VERSION);
    expect(await snapshot(reopened.db)).toEqual(before);
    reopened.db.close();
    await reopened.db.delete();
  });
});
