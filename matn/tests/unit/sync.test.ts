import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GUEST_USER_ID } from "@/lib/db/schema";
import { SyncEngine } from "@/lib/sync/engine";
import { MemoryServer, MemoryServerTransport, type Fault } from "@/lib/sync/memory-transport";
import { SyncAuthError, type PushItem, type PushResult, type SyncTransport } from "@/lib/sync/types";
import { fakeClock, openDevice, uniqueDbName, USER_A, USER_B, type Device } from "./sync-helpers";

interface Rig extends Device {
  transport: MemoryServerTransport;
  engine: SyncEngine;
  faults: Fault[];
}

let server: MemoryServer;
let clock: ReturnType<typeof fakeClock>;
let rigs: Rig[];

function rig(label: string, userId = USER_A, opts: { pullLimit?: number; batchSize?: number } = {}): Rig {
  const dev = openDevice(uniqueDbName(label), { now: clock.now });
  const faults: Fault[] = [];
  const transport = new MemoryServerTransport(server, userId, { nextFault: () => faults.shift() ?? "none" });
  // الساعة الوهمية تتقدم ثانية مع كل قراءة، فنستخدم مهلة طويلة حتى لا تنتهي «بالصدفة» داخل الدورة.
  const engine = new SyncEngine({ db: dev.db, transport, userId, now: clock.now, random: () => 0.5, backoff: { baseMs: 3_600_000, maxMs: 86_400_000 }, ...opts });
  const r = { ...dev, transport, engine, faults };
  rigs.push(r);
  return r;
}

beforeEach(() => {
  server = new MemoryServer();
  clock = fakeClock();
  rigs = [];
});
afterEach(async () => {
  for (const r of rigs) {
    r.engine.dispose();
    r.db.close();
    await r.db.delete();
  }
});

const bench = { exerciseId: "bench-press", loadType: "barbell_total" as const };

async function logOne(r: Rig, weightG = 80000, reps = 8, userId = USER_A) {
  const { session } = await r.repo.startSession({ userId, title: "t" });
  const set = await r.repo.logSet({ sessionId: session.id, ...bench, weightG, reps });
  return { session, set };
}

describe("push", () => {
  it("uploads, marks records as saved in the account and empties the outbox", async () => {
    const a = rig("a");
    const { set, session } = await logOne(a);
    expect((await a.repo.getSyncStatus(USER_A)).level).toBe("device");
    const report = await a.engine.syncNow();
    expect(report).toMatchObject({ pushed: 2, error: null, remaining: 0, conflicts: 0 });
    expect(await a.db.sets.get(set.id)).toMatchObject({ sync: "synced", weightG: 80000, reps: 8 });
    expect((await a.db.sets.get(set.id))?.baseServerRev).toBeGreaterThan(0);
    expect((await a.db.sessions.get(session.id))?.sync).toBe("synced");
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 80000, reps: 8, userId: USER_A });
    const st = await a.repo.getSyncStatus(USER_A);
    expect(st).toMatchObject({ level: "account", pending: 0, problem: null });
    expect(st.lastSyncedAt).not.toBeNull();
  });

  it("offline: nothing is lost, the outbox keeps every entry, and a later sync uploads", async () => {
    const a = rig("a");
    a.transport.online = false;
    const { set } = await logOne(a);
    const report = await a.engine.syncNow();
    expect(report).toMatchObject({ error: "network", remaining: 2, pushed: 0 });
    expect(await a.db.sets.get(set.id)).toMatchObject({ sync: "local", weightG: 80000 });
    expect((await a.db.outbox.get(`sets:${set.id}`))?.attempts).toBeGreaterThanOrEqual(0);
    expect(server.size).toBe(0);
    expect(await a.repo.getSyncStatus(USER_A)).toMatchObject({ level: "device", pending: 2 });

    a.transport.online = true;
    expect(await a.engine.syncNow({ force: true })).toMatchObject({ error: null, remaining: 0 });
    expect(server.list("sets")).toHaveLength(1);
  });

  it("backs off after a failure and retries when the delay passes", async () => {
    const a = rig("a");
    await logOne(a);
    a.faults.push("drop_before");
    expect((await a.engine.syncNow()).error).toBe("network");
    const entry = (await a.db.outbox.toArray())[0];
    expect(entry.attempts).toBe(1);
    expect(entry.nextAttemptAt).toBeGreaterThan(clock.peek().getTime());
    expect(entry.lastError).toContain("SyncNetworkError");
    // قبل انتهاء المهلة: لا محاولة.
    expect(await a.engine.syncNow()).toMatchObject({ pushed: 0, remaining: 2 });
    clock.advance(2 * 3_600_000);
    expect(await a.engine.syncNow()).toMatchObject({ pushed: 2, remaining: 0 });
  });

  it("server applied the write but the ack was lost: the retry does not duplicate", async () => {
    const a = rig("a");
    const { set } = await logOne(a);
    a.faults.push("drop_after");
    expect((await a.engine.syncNow()).error).toBe("network");
    expect(server.list("sets")).toHaveLength(1); // السيرفر استلم
    expect((await a.db.sets.get(set.id))?.sync).toBe("local"); // والجهاز لا يعرف
    expect(await a.db.outbox.count()).toBe(2); // فلم يحذف شيئًا

    expect(await a.engine.syncNow({ force: true })).toMatchObject({ error: null, remaining: 0, conflicts: 0 });
    expect(server.list("sets")).toHaveLength(1);
    expect([...server.applyCount.values()].every((n) => n === 1)).toBe(true);
    expect((await a.db.sets.get(set.id))?.sync).toBe("synced");
  });

  it("lost ack, then the user edits before the retry: no false conflict, the edit wins", async () => {
    const a = rig("a");
    const { set } = await logOne(a);
    a.faults.push("drop_after");
    await a.engine.syncNow();
    await a.repo.updateSet(set.id, { reps: 9 });
    expect(await a.engine.syncNow({ force: true })).toMatchObject({ conflicts: 0, remaining: 0 });
    expect(server.get("sets", set.id)).toMatchObject({ reps: 9, rev: 2 });
    expect(await a.db.sets.get(set.id)).toMatchObject({ reps: 9, sync: "synced" });
    expect(await a.db.conflicts.count()).toBe(0);
  });

  it("lost ack recovered by a pull alone (the pull acts as the ack)", async () => {
    const a = rig("a");
    const { set } = await logOne(a);
    a.faults.push("drop_after");
    await a.engine.syncNow();
    // المهلة لم تنتهِ → لا رفع، لكن السحب يرى نسختنا على السيرفر.
    expect(await a.engine.syncNow()).toMatchObject({ pushed: 0, remaining: 0 });
    expect((await a.db.sets.get(set.id))?.sync).toBe("synced");
  });

  it("duplicate and reordered deliveries change nothing", async () => {
    const a = rig("a");
    const { set } = await logOne(a, 80000, 8);
    a.faults.push("duplicate");
    await a.engine.syncNow();
    expect(server.list("sets")).toHaveLength(1);

    // طلب قديم (reps 9) يتأخر في الشبكة ويصل بعد الأحدث (reps 10).
    await a.repo.updateSet(set.id, { reps: 9 });
    a.faults.push("reorder");
    await a.engine.syncNow();
    await a.repo.updateSet(set.id, { reps: 10 });
    await a.engine.syncNow({ force: true });
    expect(server.get("sets", set.id)?.reps).toBe(10);
    expect(server.deliverDelayed()).toBe(1);
    expect(server.get("sets", set.id)?.reps).toBe(10); // القديم لم يكتب فوق الجديد
    await a.engine.syncNow({ force: true });
    expect(await a.db.sets.get(set.id)).toMatchObject({ reps: 10, sync: "synced" });
    expect(await a.db.conflicts.count()).toBe(0);
    expect([...server.applyCount.values()].every((n) => n === 1)).toBe(true);
  });

  it("an edit made while the request is in flight is not marked as synced", async () => {
    const a = rig("a");
    const { set } = await logOne(a);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const inFlight = new Promise<void>((r) => (entered = r));
    const slow: SyncTransport = {
      push: async (batch: PushItem[]): Promise<PushResult[]> => {
        const res = server.push(USER_A, batch);
        entered();
        await gate;
        return res;
      },
      pull: (since, limit) => Promise.resolve(server.pull(USER_A, since, limit)),
    };
    const engine = new SyncEngine({ db: a.db, transport: slow, userId: USER_A, now: clock.now });
    const pending = engine.syncNow();
    await inFlight;
    await a.repo.updateSet(set.id, { reps: 12 }); // والطلب في الطريق
    release();
    await pending;
    expect(await a.db.sets.get(set.id)).toMatchObject({ reps: 12 });
    expect(server.get("sets", set.id)?.reps).toBe(12); // الدورة نفسها أعادت الرفع
    expect((await a.db.sets.get(set.id))?.sync).toBe("synced");
    expect(await a.db.outbox.count()).toBe(0);
    engine.dispose();
  });

  it("a response missing one record keeps that record in the outbox", async () => {
    const a = rig("a");
    const { set, session } = await logOne(a);
    const partial: SyncTransport = {
      push: async (batch) => server.push(USER_A, batch).filter((r) => r.table !== "sets"),
      pull: async (since) => ({ changes: [], cursor: since, hasMore: false }),
    };
    const engine = new SyncEngine({ db: a.db, transport: partial, userId: USER_A, now: clock.now, backoff: { baseMs: 3_600_000, maxMs: 86_400_000 } });
    await engine.syncNow();
    expect((await a.db.sessions.get(session.id))?.sync).toBe("synced");
    expect((await a.db.sets.get(set.id))?.sync).toBe("local");
    expect(await a.db.outbox.get(`sets:${set.id}`)).toMatchObject({ lastError: "no acknowledgement", attempts: 1 });
    engine.dispose();
  });

  it("a rejected record is flagged as a problem and stays queued", async () => {
    const a = rig("a");
    const { set } = await logOne(a);
    // نفس المعرّف مستخدم لحساب آخر على السيرفر → السيرفر يرفض.
    server.push(USER_B, [{ table: "sets", record: { ...set, userId: USER_B }, baseServerRev: null }]);
    const report = await a.engine.syncNow();
    expect(report).toMatchObject({ rejected: 1, pushed: 1, remaining: 1 });
    expect(await a.db.sets.get(set.id)).toMatchObject({ sync: "error", weightG: 80000, reps: 8 });
    expect((await a.db.outbox.get(`sets:${set.id}`))?.lastError).toContain("23505");
    expect(await a.repo.getSyncStatus(USER_A)).toMatchObject({ level: "problem", problem: "rejected", errors: 1 });
    expect(server.get("sets", set.id)?.userId).toBe(USER_B); // لم يُكتب فوق سجل غيره
  });

  it("an expired login shows as an auth problem and loses nothing", async () => {
    const a = rig("a");
    const { set } = await logOne(a);
    const expired: SyncTransport = {
      push: () => Promise.reject(new SyncAuthError("JWT expired")),
      pull: () => Promise.reject(new SyncAuthError("JWT expired")),
    };
    const engine = new SyncEngine({ db: a.db, transport: expired, userId: USER_A, now: clock.now });
    expect((await engine.syncNow()).error).toBe("auth");
    expect(await a.repo.getSyncStatus(USER_A)).toMatchObject({ level: "problem", problem: "auth", pending: 2 });
    expect((await a.db.sets.get(set.id))?.sync).toBe("local");
    engine.dispose();
    // بعد الدخول من جديد:
    await a.engine.syncNow({ force: true });
    expect(await a.repo.getSyncStatus(USER_A)).toMatchObject({ level: "account", problem: null });
  });

  it("guests are never uploaded; after sign-up their data is", async () => {
    expect(() => new SyncEngine({ db: rigs[0]?.db ?? openDevice(uniqueDbName()).db, transport: new MemoryServerTransport(server, GUEST_USER_ID), userId: GUEST_USER_ID })).toThrow();
    const a = rig("a");
    const { set } = await logOne(a, 70000, 10, GUEST_USER_ID);
    await a.repo.updateSet(set.id, { reps: 11 });
    await a.engine.syncNow();
    expect(server.size).toBe(0);
    expect(await a.db.outbox.count()).toBe(3);

    await a.repo.reownGuestData(USER_A);
    expect(await a.engine.syncNow()).toMatchObject({ pushed: 3, remaining: 0 });
    expect(server.get("sets", set.id)).toMatchObject({ userId: USER_A, weightG: 70000, reps: 11 });
    expect(server.list("setRevisions", USER_A)).toHaveLength(1);
    expect(await a.repo.getSyncStatus(USER_A)).toMatchObject({ level: "account" });
  });
});

describe("app killed mid-flush", () => {
  for (const fault of ["hang_before", "hang_after"] as const) {
    it(`${fault}: a new engine built from the persisted DB finishes the job with no loss or duplicate`, async () => {
      const a = rig("a", USER_A, { batchSize: 3 });
      const { session } = await a.repo.startSession({ userId: USER_A, title: "t" });
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) ids.push((await a.repo.logSet({ sessionId: session.id, ...bench, weightG: 50000 + i * 2500, reps: 5 })).id);

      a.faults.push("none", fault); // الدفعة الأولى تمر، الثانية تتعلق
      void a.engine.syncNow();
      await a.transport.whenHanging();
      // «قتل»: المحرك يموت والقاعدة تُغلق والاتصال ينقطع.
      a.engine.dispose();
      a.db.close();
      a.transport.abortHanging();

      const reopened = openDevice(a.name, { now: clock.now });
      rigs.push({ ...reopened, transport: a.transport, engine: a.engine, faults: [] });
      expect(await reopened.db.sets.count()).toBe(10);
      const pendingBefore = await reopened.db.outbox.count();
      expect(pendingBefore).toBeGreaterThanOrEqual(8); // ما لم يتأكد بقي في الصندوق

      const engine2 = new SyncEngine({ db: reopened.db, transport: new MemoryServerTransport(server, USER_A), userId: USER_A, now: clock.now });
      expect(await engine2.syncNow({ force: true })).toMatchObject({ error: null, remaining: 0, conflicts: 0 });
      expect(server.list("sets")).toHaveLength(10);
      expect(server.list("sets").map((s) => s.weightG).sort()).toEqual(ids.map((_, i) => 50000 + i * 2500));
      expect([...server.applyCount.values()].every((n) => n === 1)).toBe(true);
      expect(await reopened.db.sets.where("[userId+sync]").equals([USER_A, "synced"]).count()).toBe(10);
      engine2.dispose();
    });
  }
});

describe("two devices", () => {
  it("a set logged on one device appears on the other; an edit travels back", async () => {
    const a = rig("a");
    const b = rig("b");
    const { set, session } = await logOne(a);
    await a.engine.syncNow();
    expect(await b.engine.syncNow()).toMatchObject({ pulled: 2 });
    expect(await b.db.sets.get(set.id)).toMatchObject({ weightG: 80000, reps: 8, sync: "synced", sessionId: session.id });

    await b.repo.updateSet(set.id, { weightG: 85000 });
    await b.engine.syncNow();
    await a.engine.syncNow();
    expect(await a.db.sets.get(set.id)).toMatchObject({ weightG: 85000, reps: 8, sync: "synced", rev: 2 });
    expect(await a.db.conflicts.count()).toBe(0);
    // سجل التعديل وصل للجهاز الأول أيضًا.
    expect((await a.repo.getSetHistory(set.id))[0]).toMatchObject({ before: { weightG: 80000 }, after: { weightG: 85000 } });
    // سحب ثانٍ لا يجلب شيئًا.
    expect(await a.engine.syncNow()).toMatchObject({ pulled: 0, pushed: 0 });
  });

  it("a deletion syncs as a soft delete and can be undone from the other device", async () => {
    const a = rig("a");
    const b = rig("b");
    const { set } = await logOne(a);
    await a.engine.syncNow();
    await b.engine.syncNow();
    await a.repo.softDelete("sets", set.id);
    await a.engine.syncNow();
    await b.engine.syncNow();
    expect((await b.db.sets.get(set.id))?.deletedAt).not.toBeNull();
    await b.repo.undoDelete("sets", set.id);
    await b.engine.syncNow();
    await a.engine.syncNow();
    expect(await a.db.sets.get(set.id)).toMatchObject({ deletedAt: null, weightG: 80000, reps: 8 });
  });

  it("pulls in pages", async () => {
    const a = rig("a");
    const b = rig("b", USER_A, { pullLimit: 7 });
    const { session } = await a.repo.startSession({ userId: USER_A, title: "t" });
    for (let i = 0; i < 40; i++) await a.repo.logSet({ sessionId: session.id, ...bench, weightG: 40000 + i * 1000, reps: 5 });
    await a.engine.syncNow();
    expect(await b.engine.syncNow()).toMatchObject({ pulled: 41 });
    expect(await b.db.sets.count()).toBe(40);
  });

  it("never sees another account's data", async () => {
    const a = rig("a");
    const other = rig("other", USER_B);
    await logOne(a);
    await a.engine.syncNow();
    expect(await other.engine.syncNow()).toMatchObject({ pulled: 0 });
    expect(await other.db.sets.count()).toBe(0);
  });

  it("Safari wiped the site data: a fresh database gets everything back from the account", async () => {
    const a = rig("a");
    const { session } = await a.repo.startSession({ userId: USER_A, title: "t" });
    for (let i = 0; i < 30; i++) await a.repo.logSet({ sessionId: session.id, ...bench, weightG: 60000 + i * 500, reps: 8 });
    await a.engine.syncNow();
    const before = (await a.db.sets.toArray()).map((s) => [s.id, s.weightG, s.reps]).sort();
    a.engine.dispose();
    await a.db.delete();

    const fresh = rig("fresh");
    await fresh.engine.syncNow();
    expect((await fresh.db.sets.toArray()).map((s) => [s.id, s.weightG, s.reps]).sort()).toEqual(before);
    expect((await fresh.repo.getLastPerformances(USER_A, "bench-press"))[0].sets).toHaveLength(30);
    rigs.splice(rigs.indexOf(a), 1);
  });
});

describe("conflicts keep both versions", () => {
  async function diverge() {
    const a = rig("a");
    const b = rig("b");
    const { set } = await logOne(a, 80000, 8);
    await a.engine.syncNow();
    await b.engine.syncNow();
    // الجهازان يعدّلان نفس المجموعة بدون أن يرى أحدهما الآخر.
    await a.repo.updateSet(set.id, { weightG: 82500 });
    await b.repo.updateSet(set.id, { reps: 6 });
    await a.engine.syncNow();
    const report = await b.engine.syncNow();
    return { a, b, set, report };
  }

  it("the second device gets a conflict; nothing is overwritten on either side", async () => {
    const { a, b, set, report } = await diverge();
    expect(report.conflicts).toBe(1);
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 82500, reps: 8 }); // نسخة أ لم تُمس
    expect(await b.db.sets.get(set.id)).toMatchObject({ weightG: 80000, reps: 6, sync: "conflict" }); // نسخة ب لم تُمس
    const [conflict] = await b.repo.listConflicts(USER_A);
    expect(conflict).toMatchObject({ table: "sets", recordId: set.id, resolvedAt: null });
    expect(conflict.local).toMatchObject({ weightG: 80000, reps: 6 });
    expect(conflict.server).toMatchObject({ weightG: 82500, reps: 8 });
    expect(await b.repo.getSyncStatus(USER_A)).toMatchObject({ level: "problem", problem: "conflict", conflicts: 1 });
    expect(await a.db.conflicts.count()).toBe(0);
    // مزامنات إضافية لا تحسم شيئًا من نفسها.
    await b.engine.syncNow({ force: true });
    await a.engine.syncNow({ force: true });
    expect(await b.db.sets.get(set.id)).toMatchObject({ weightG: 80000, reps: 6, sync: "conflict" });
    expect(await a.db.sets.get(set.id)).toMatchObject({ weightG: 82500, reps: 8 });
  });

  it("choosing this device's version uploads it and the other device follows", async () => {
    const { a, b, set } = await diverge();
    const [conflict] = await b.repo.listConflicts(USER_A);
    await b.repo.resolveConflict(conflict.id, "local");
    expect(await b.engine.syncNow()).toMatchObject({ conflicts: 0, remaining: 0 });
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 80000, reps: 6 });
    await a.engine.syncNow();
    expect(await a.db.sets.get(set.id)).toMatchObject({ weightG: 80000, reps: 6, sync: "synced" });
    expect(await b.repo.listConflicts(USER_A)).toHaveLength(0);
    expect(await b.repo.getSyncStatus(USER_A)).toMatchObject({ level: "account" });
    // النسخة الخاسرة ما زالت محفوظة في سجل التعارض.
    expect((await b.db.conflicts.get(conflict.id))?.server).toMatchObject({ weightG: 82500, reps: 8 });
  });

  it("choosing the account's version replaces the local one and keeps the loser on file", async () => {
    const { b, set } = await diverge();
    const [conflict] = await b.repo.listConflicts(USER_A);
    await b.repo.resolveConflict(conflict.id, "server");
    expect(await b.db.sets.get(set.id)).toMatchObject({ weightG: 82500, reps: 8, sync: "synced" });
    expect(await b.db.conflicts.get(conflict.id)).toMatchObject({ resolution: "server", local: { weightG: 80000, reps: 6 } });
    expect(await b.engine.syncNow()).toMatchObject({ pushed: 0, conflicts: 0, remaining: 0 });
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 82500, reps: 8 });
    // التعديل بعد الحل يمر عاديًا.
    await b.repo.updateSet(set.id, { reps: 7 });
    await b.engine.syncNow();
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 82500, reps: 7 });
  });

  it("a pull never overwrites an unsynced local edit", async () => {
    const a = rig("a");
    const b = rig("b");
    const { set } = await logOne(a, 80000, 8);
    await a.engine.syncNow();
    await b.engine.syncNow();
    await a.repo.updateSet(set.id, { weightG: 90000 });
    await a.engine.syncNow();

    b.transport.online = false;
    await b.repo.updateSet(set.id, { reps: 3 }); // تعديل لم يُرفع
    b.transport.online = true;
    b.faults.push("drop_before"); // الرفع يفشل لكن...
    await b.engine.syncNow();
    expect(await b.db.sets.get(set.id)).toMatchObject({ weightG: 80000, reps: 3 }); // تعديل ب سليم
    // ...وعند نجاح الرفع يظهر التعارض بدل الكتابة الصامتة.
    await b.engine.syncNow({ force: true });
    expect(await b.db.sets.get(set.id)).toMatchObject({ weightG: 80000, reps: 3, sync: "conflict" });
    expect((await b.repo.listConflicts(USER_A))[0].server).toMatchObject({ weightG: 90000, reps: 8 });
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 90000, reps: 8 });
  });

  it("identical edits on both devices are not a conflict", async () => {
    const a = rig("a");
    const b = rig("b");
    const { set } = await logOne(a);
    await a.engine.syncNow();
    await b.engine.syncNow();
    await a.repo.updateSet(set.id, { reps: 10 });
    await b.repo.updateSet(set.id, { reps: 10 });
    await a.engine.syncNow();
    expect(await b.engine.syncNow()).toMatchObject({ conflicts: 0, remaining: 0 });
    expect(await b.db.sets.get(set.id)).toMatchObject({ reps: 10, sync: "synced" });
  });

  it("lost ack + the other device builds on that write: no false conflict", async () => {
    const a = rig("a");
    const b = rig("b");
    const { set } = await logOne(a, 80000, 8);
    await a.engine.syncNow();
    await b.engine.syncNow();
    await a.repo.updateSet(set.id, { weightG: 82500 });
    a.faults.push("drop_after"); // وصل السيرفر، أ لا يعرف
    await a.engine.syncNow();
    await b.engine.syncNow(); // ب يرى 82.5
    await b.repo.updateSet(set.id, { reps: 5 }); // ويبني عليها
    await b.engine.syncNow();
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 82500, reps: 5 });

    expect(await a.engine.syncNow({ force: true })).toMatchObject({ conflicts: 0, remaining: 0 });
    expect(await a.db.sets.get(set.id)).toMatchObject({ weightG: 82500, reps: 5, sync: "synced" });
    expect(await a.db.conflicts.count()).toBe(0);
  });

  it("lost ack + other device builds on it + this device edits again: a real conflict, both kept", async () => {
    const a = rig("a");
    const b = rig("b");
    const { set } = await logOne(a, 80000, 8);
    await a.engine.syncNow();
    await b.engine.syncNow();
    await a.repo.updateSet(set.id, { weightG: 82500 });
    a.faults.push("drop_after");
    await a.engine.syncNow();
    await b.engine.syncNow();
    await b.repo.updateSet(set.id, { reps: 5 });
    await b.engine.syncNow();
    await a.repo.updateSet(set.id, { weightG: 85000 });
    expect((await a.engine.syncNow({ force: true })).conflicts).toBe(1);
    expect(await a.db.sets.get(set.id)).toMatchObject({ weightG: 85000, reps: 8, sync: "conflict" });
    expect((await a.repo.listConflicts(USER_A))[0].server).toMatchObject({ weightG: 82500, reps: 5 });
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 82500, reps: 5 });
  });

  it("edits made while in conflict stay local until the user chooses", async () => {
    const { b, set } = await diverge();
    await b.repo.updateSet(set.id, { reps: 4 });
    expect(await b.db.sets.get(set.id)).toMatchObject({ reps: 4, sync: "conflict" });
    expect(await b.db.outbox.get(`sets:${set.id}`)).toBeUndefined();
    await b.engine.syncNow({ force: true });
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 82500, reps: 8 });
    const [conflict] = await b.repo.listConflicts(USER_A);
    await b.repo.resolveConflict(conflict.id, "local");
    await b.engine.syncNow();
    expect(server.get("sets", set.id)).toMatchObject({ weightG: 80000, reps: 4 });
  });
});
