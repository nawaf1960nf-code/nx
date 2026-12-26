import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MatnDB } from "@/lib/db/db";
import { createRepo, type Repo } from "@/lib/db/repo";
import { SYNC_TABLES } from "@/lib/domain/types";
import { SyncEngine } from "@/lib/sync/engine";
import { SupabaseTransport } from "@/lib/sync/supabase-transport";
import { SyncNetworkError, type PushItem, type SyncTransport } from "@/lib/sync/types";
import { encryptingRpc } from "@/lib/crypto/encrypting-rpc";
import { createVaultKey } from "@/lib/crypto/vault";
import { Client } from "pg";
import { createTestDb, hasPg, type TestDb } from "./pg-helpers";

/**
 * محرك المزامنة الحقيقي + SupabaseTransport الحقيقي فوق دالتي sync_push/sync_pull على PostgreSQL حقيقي.
 * الشيء الوحيد المستبدل هو طبقة HTTP: بدل supabase-js/PostgREST ننادي الدالة عبر `pg`
 * بنفس الدور (authenticated) ونفس الهوية (request.jwt.claims).
 */

let db: TestDb;
let A: string;
let B: string;
let seq = 0;
const opened: MatnDB[] = [];

/** عميل يشبه supabase.rpc() للمستخدم المحدد. */
function rpcClient(uid: string): Pick<SupabaseClient, "rpc"> {
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    try {
      if (fn === "sync_push") {
        const res = await db.as(uid).query("select public.sync_push($1::jsonb) as data", [JSON.stringify(args.p_changes)]);
        return { data: res.rows[0].data, error: null, status: 200 };
      }
      const res = await db.as(uid).query("select * from public.sync_pull($1, $2)", [args.p_since, args.p_limit]);
      return { data: res.rows, error: null, status: 200 };
    } catch (err) {
      const e = err as { message: string; code?: string };
      return { data: null, error: { message: e.message, code: e.code }, status: 400 };
    }
  };
  return { rpc } as unknown as Pick<SupabaseClient, "rpc">;
}

interface Rig {
  dbx: MatnDB;
  repo: Repo;
  engine: SyncEngine;
  /** أعطال للطلبات القادمة: after = السيرفر طبّق والرد ضاع، before = لم يصل، dup = وصل مرتين. */
  faults: ("after" | "before" | "dup")[];
}

/** مفتاح تشفير لكل مستخدم (في التطبيق: يُفك بعبارة السر على الجهاز). null = جهاز لم تُدخل فيه العبارة. */
const vaultKeys = new Map<string, CryptoKey>();
async function vaultKey(uid: string): Promise<CryptoKey> {
  let key = vaultKeys.get(uid);
  if (!key) {
    key = (await createVaultKey("عبارة سر للاختبار", 1000)).key;
    vaultKeys.set(uid, key);
  }
  return key;
}

function rig(uid: string, opts: { pullLimit?: number; locked?: boolean } = {}): Rig {
  const dbx = new MatnDB(`matn-pg-${process.pid}-${Date.now()}-${++seq}`);
  opened.push(dbx);
  const { locked, ...engineOpts } = opts;
  const real = new SupabaseTransport(encryptingRpc(rpcClient(uid), { getKey: async () => (locked ? null : vaultKey(uid)) }));
  const faults: Rig["faults"] = [];
  const transport: SyncTransport = {
    push: async (batch: PushItem[]) => {
      const f = faults.shift();
      if (f === "before") throw new SyncNetworkError("dropped before");
      const res = await real.push(batch);
      if (f === "dup") await real.push(batch);
      if (f === "after") throw new SyncNetworkError("ack lost");
      return res;
    },
    pull: (since, limit) => real.pull(since, limit),
  };
  return { dbx, repo: createRepo(dbx), engine: new SyncEngine({ db: dbx, transport, userId: uid, ...engineOpts }), faults };
}

const count = async (table: string, where = "true") =>
  (await db.admin.query(`select count(*)::int as n from public.${table} where ${where}`)).rows[0].n as number;

describe.skipIf(!hasPg)("sync engine against the real Postgres functions", () => {
  beforeAll(async () => {
    db = await createTestDb("sync");
    A = await db.createUser("sync-a@example.com");
    B = await db.createUser("sync-b@example.com");
  });
  afterAll(async () => {
    for (const d of opened) {
      d.close();
      await d.delete();
    }
    await db?.close();
  });

  it("every record type survives the trip to Postgres and back unchanged", async () => {
    const a = rig(A);
    const { session } = await a.repo.startSession({ userId: A, title: "صدر وكتف", programId: "p1", dayId: "push-a", weekIndex: 3, gymId: "aaaaaaaa-0000-4000-8000-000000000001", readiness: { sleep: 2, fatigue: 3, soreness: 1 } });
    const s1 = await a.repo.logSet({ sessionId: session.id, exerciseId: "bench-press", itemId: "i1", blockId: "b1", loadType: "barbell_total", weightG: 82500, enteredValue: 82.5, enteredUnit: "kg", reps: 8, rir: 1.5, isPR: true });
    await a.repo.logSet({ sessionId: session.id, exerciseId: "plank", loadType: "time", durationSec: 62.5, kind: "warmup" });
    await a.repo.logSet({ sessionId: session.id, exerciseId: "leg-press", loadType: "machine", weightG: 181437, enteredValue: 400, enteredUnit: "lb", reps: 10, machineLabel: "Hammer ١" });
    await a.repo.logSet({ sessionId: session.id, exerciseId: "run", loadType: "distance", distanceM: 1609.34, durationSec: 480 });
    await a.repo.updateSet(s1.id, { reps: 9, weightG: 85000 });
    await a.repo.finishSession(session.id, { note: "جلسة ممتازة" });
    await a.repo.createRecord("bodyMetrics", A, { date: "2026-03-01", measuredAt: "2026-03-01T05:30:00.000Z", weightG: 78500, measurementsMm: { waist: 842, chest: 1020 }, bodyFatPermille: 182, note: "صباحًا" });
    await a.repo.createRecord("bodyMetrics", A, { date: "2026-03-02", measuredAt: "2026-03-02T05:30:00.000Z", weightG: null, measurementsMm: {}, bodyFatPermille: null });
    await a.repo.createRecord("cycleLogs", A, { date: "2026-03-03", kind: "period_start", flow: 2 });
    await a.repo.createRecord("cycleLogs", A, { date: "2026-03-04", kind: "note", note: "ملاحظة" });
    await a.repo.createRecord("gyms", A, { name: "نادي الحي", unit: "kg", barWeightsG: [20000, 15000], platesG: [25000, 20000, 1250] });
    await a.repo.createRecord("nutritionLogs", A, { date: "2026-03-01", loggedAt: "2026-03-01T12:00:00.000Z", kind: "protein", amount: 35.5, unit: "g" });
    await a.repo.createRecord("readinessLogs", A, { date: "2026-03-01", readiness: { sleep: 3, fatigue: 2, soreness: 3 }, sessionId: session.id });
    await a.repo.createRecord("fitnessTests", A, { testId: "pushups", performedAt: "2026-03-01T06:00:00.000Z", value: 32, unit: "reps", details: { strict: "yes" } });
    await a.repo.createRecord("userPrograms", A, {
      active: true,
      startedOn: "2026-03-01",
      weekOrder: ["d1", null],
      program: { id: "mine", version: 1, title: { ar: "برنامجي", en: "Mine" }, summary: { ar: "", en: "" }, audience: "any", goal: "muscle", level: "intermediate", place: "gym", weeks: 16, daysPerWeek: 6, phases: [], days: [], defaultWeek: ["d1", null], source: "user" },
    });
    await a.repo.saveSettings(A, { unit: "lb", digits: "arab", extra: { theme: "dark" } });
    const deleted = await a.repo.logSet({ sessionId: session.id, exerciseId: "curl", loadType: "dumbbell_each", weightG: 12000, reps: 12 });
    await a.repo.softDelete("sets", deleted.id);

    expect(await a.engine.syncNow()).toMatchObject({ error: null, remaining: 0, rejected: 0, conflicts: 0 });

    const b = rig(A);
    expect(await b.engine.syncNow()).toMatchObject({ error: null, remaining: 0 });
    for (const table of SYNC_TABLES) {
      const mine = (await a.dbx.table(table).toArray()).sort((x, y) => x.id.localeCompare(y.id));
      const theirs = (await b.dbx.table(table).toArray()).sort((x, y) => x.id.localeCompare(y.id));
      expect(mine.length, table).toBeGreaterThan(0);
      expect(mine.every((r) => r.sync === "synced"), `${table} all synced`).toBe(true);
      // مطابقة تامة: كل حقل، كل وقت، كل رقم عشري.
      expect(theirs, table).toEqual(mine);
    }
    expect(await count("set_logs", `user_id = '${A}'`)).toBe(5);
    expect(await count("user_records", `user_id = '${A}'`)).toBe(6);
    const row = (await db.admin.query("select weight_g, reps, rir, entered_value, is_pr, client_rev from public.set_logs where id = $1", [s1.id])).rows[0];
    expect(row).toMatchObject({ weight_g: 85000, reps: 9, is_pr: true, client_rev: 2 });
    expect(Number(row.rir)).toBe(1.5);
    expect(Number(row.entered_value)).toBe(82.5);
  });

  it("cycle logs and body measurements reach the database encrypted only; a device without the passphrase neither uploads nor reads them, and weights still flow", async () => {
    // ما في القاعدة: نص مشفَّر وقيم ثابتة لا معنى لها. لا تاريخ، لا وزن، لا ملاحظة.
    const cycles = (await db.admin.query("select logged_on::text, kind, flow, note, enc from public.cycle_logs where user_id = $1", [A])).rows;
    expect(cycles).toHaveLength(2);
    for (const r of cycles) {
      expect(r).toMatchObject({ logged_on: "1970-01-01", kind: "note", flow: null, note: null });
      expect(r.enc).toMatch(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
    }
    const metrics = (await db.admin.query("select measured_on::text, weight_g, measurements_mm, body_fat_permille, note, enc from public.body_metrics where user_id = $1", [A])).rows;
    expect(metrics).toHaveLength(2);
    for (const r of metrics) expect(r).toMatchObject({ measured_on: "1970-01-01", weight_g: null, measurements_mm: {}, body_fat_permille: null, note: null });
    const dump = JSON.stringify((await db.admin.query("select to_jsonb(c) as j from public.cycle_logs c where user_id = $1 union all select to_jsonb(b) from public.body_metrics b where user_id = $1", [A])).rows);
    for (const secret of ["ملاحظة", "صباحًا", "period_start", "2026-03-0", "78500", "842"]) expect(dump).not.toContain(secret);

    // القاعدة نفسها ترفض صفًا غير مشفَّر، حتى من عميل لا يستخدم طبقة التشفير.
    const plain = { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", device_id: "raw", client_rev: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), logged_on: "2026-03-09", kind: "period_start" };
    const raw = await db.as(A).query("select public.sync_push($1::jsonb) as r", [JSON.stringify([{ tbl: "cycle_logs", base: null, row: plain }])]);
    expect((raw.rows[0].r as { status: string; error: string }[])[0]).toMatchObject({ status: "rejected", error: "invalid" });

    // جهاز بلا عبارة السر: يسحب التمارين، لا يطبّق السجلات الخاصة، وسجله الخاص الجديد يبقى في الصندوق الصادر.
    const locked = rig(A, { locked: true });
    expect(await locked.engine.syncNow()).toMatchObject({ error: null });
    expect(await locked.dbx.sets.count()).toBe(5);
    expect(await locked.dbx.table("cycleLogs").count()).toBe(0);
    expect(await locked.dbx.table("bodyMetrics").count()).toBe(0);
    const held = await locked.repo.createRecord("cycleLogs", A, { date: "2026-03-10", kind: "symptom", note: "محجوز" });
    const s = await locked.repo.logSet({ sessionId: (await locked.dbx.sessions.toCollection().first())!.id, exerciseId: "row", loadType: "machine", weightG: 50000, reps: 10 });
    const report = await locked.engine.syncNow({ force: true });
    expect(report).toMatchObject({ error: null, rejected: 0 });
    expect(await locked.dbx.sets.get(s.id)).toMatchObject({ sync: "synced" });
    expect(await locked.dbx.table("cycleLogs").get(held.id)).toMatchObject({ sync: "local", note: "محجوز" });
    expect((await locked.dbx.outbox.toArray()).filter((e) => e.recordId === held.id)).toHaveLength(1);
    expect(await count("cycle_logs", `user_id = '${A}'`)).toBe(2);

    // مفتاح آخر (عبارة سر أُعيد ضبطها): لا يُفك شيء ولا يُكتب فوق شيء.
    const other = (await createVaultKey("عبارة أخرى", 1000)).key;
    const wrong = new MatnDB(`matn-pg-wrong-${process.pid}-${Date.now()}`);
    opened.push(wrong);
    const wrongEngine = new SyncEngine({ db: wrong, userId: A, transport: new SupabaseTransport(encryptingRpc(rpcClient(A), { getKey: async () => other })) });
    expect(await wrongEngine.syncNow()).toMatchObject({ error: null });
    expect(await wrong.table("cycleLogs").count()).toBe(0);
    expect(await wrong.sets.count()).toBe(6);
    await db.admin.query("delete from public.set_logs where id = $1", [s.id]);
  });

  it("resending is harmless: lost acks and duplicate deliveries never create a second row", async () => {
    const a = rig(B);
    const { session } = await a.repo.startSession({ userId: B, title: "t" });
    const ids: string[] = [];
    for (let i = 0; i < 30; i++) ids.push((await a.repo.logSet({ sessionId: session.id, exerciseId: "squat", loadType: "barbell_total", weightG: 60000 + i * 2500, reps: 5 })).id);
    a.faults.push("after", "before", "dup");
    for (let i = 0; i < 6; i++) await a.engine.syncNow({ force: true });
    expect(a.faults).toEqual([]); // كل الأعطال وقعت فعلًا
    expect(await a.dbx.outbox.count()).toBe(0);
    expect(await count("set_logs", `user_id = '${B}'`)).toBe(30);
    expect(await count("sync_ops", `user_id = '${B}' and tbl = 'set_logs'`)).toBe(30); // كل عملية طُبقت مرة واحدة
    const weights = (await db.admin.query("select weight_g from public.set_logs where user_id = $1 order by weight_g", [B])).rows.map((r) => r.weight_g);
    expect(weights).toEqual(ids.map((_, i) => 60000 + i * 2500));
    expect(await a.dbx.sets.where("[userId+sync]").equals([B, "synced"]).count()).toBe(30);

    // ضاع التأكيد ثم عدّل المستخدم قبل إعادة المحاولة: لا تعارض وهمي.
    await a.repo.updateSet(ids[0], { reps: 6 });
    a.faults.push("after");
    await a.engine.syncNow({ force: true });
    await a.repo.updateSet(ids[0], { reps: 7 });
    expect(await a.engine.syncNow({ force: true })).toMatchObject({ conflicts: 0, remaining: 0 });
    expect((await db.admin.query("select reps, client_rev from public.set_logs where id = $1", [ids[0]])).rows[0]).toEqual({ reps: 7, client_rev: 3 });
  });

  it("concurrent edits from two devices become a conflict with both versions kept, then resolve either way", async () => {
    const a = rig(B);
    const b = rig(B);
    await a.engine.syncNow();
    await b.engine.syncNow();
    const [first, second] = (await a.dbx.sets.orderBy("id").limit(2).toArray()).map((s) => s.id);

    for (const id of [first, second]) {
      await a.repo.updateSet(id, { weightG: 123400 }); // قيمة ليست ضمن أوزان الاختبار السابق، وإلا صار التعديل بلا أثر
      await b.repo.updateSet(id, { reps: 3 });
    }
    await a.engine.syncNow();
    expect((await b.engine.syncNow()).conflicts).toBe(2);
    for (const id of [first, second]) {
      expect(await b.dbx.sets.get(id)).toMatchObject({ reps: 3, sync: "conflict" });
      expect((await db.admin.query("select weight_g from public.set_logs where id = $1", [id])).rows[0].weight_g).toBe(123400);
    }
    const conflicts = await b.repo.listConflicts(B);
    expect(conflicts).toHaveLength(2);
    expect(conflicts[0].server).toMatchObject({ weightG: 123400 });
    expect(conflicts[0].local).toMatchObject({ reps: 3 });

    await b.repo.resolveConflict(conflicts.find((c) => c.recordId === first)!.id, "local");
    await b.repo.resolveConflict(conflicts.find((c) => c.recordId === second)!.id, "server");
    expect(await b.engine.syncNow()).toMatchObject({ conflicts: 0, remaining: 0 });
    await a.engine.syncNow();
    const onServer = async (id: string) => (await db.admin.query("select weight_g, reps from public.set_logs where id = $1", [id])).rows[0];
    expect((await onServer(first)).reps).toBe(3); // نسخة ب
    expect((await onServer(first)).weight_g).not.toBe(123400);
    expect(await onServer(second)).toMatchObject({ weight_g: 123400 }); // نسخة أ
    for (const id of [first, second]) {
      const x = await a.dbx.sets.get(id);
      const y = await b.dbx.sets.get(id);
      expect([x?.weightG, x?.reps, x?.sync]).toEqual([y?.weightG, y?.reps, "synced"]);
    }
  });

  it("lost ack + the other device builds on that write: adopted, no false conflict", async () => {
    const a = rig(B);
    const b = rig(B);
    await a.engine.syncNow();
    await b.engine.syncNow();
    const id = (await a.dbx.sets.orderBy("id").last())!.id;
    await a.repo.updateSet(id, { weightG: 111000 });
    a.faults.push("after");
    await a.engine.syncNow();
    await b.engine.syncNow();
    await b.repo.updateSet(id, { reps: 2 });
    await b.engine.syncNow();
    expect(await a.engine.syncNow({ force: true })).toMatchObject({ conflicts: 0, remaining: 0 });
    expect(await a.dbx.sets.get(id)).toMatchObject({ weightG: 111000, reps: 2, sync: "synced" });
  });

  it("the server never trusts the client about ownership", async () => {
    const victim = (await db.admin.query("select id, weight_g from public.set_logs where user_id = $1 limit 1", [B])).rows[0];
    const forged = { id: victim.id, user_id: B, device_id: "evil", client_rev: 99, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), session_id: victim.id, exercise_id: "x", set_index: 0, kind: "work", load_type: "machine", weight_g: 1, performed_at: new Date().toISOString() };
    // أ يحاول الكتابة فوق مجموعة ب بمعرّفها.
    const res = await db.as(A).query("select public.sync_push($1::jsonb) as r", [JSON.stringify([{ tbl: "set_logs", base: null, row: forged }])]);
    // AUD-14: المعرّف فريد لكل مستخدم. أ يحصل على سجل خاص به بنفس المعرّف، وسجل ب لا يُمس ولا يُكشف وجوده.
    expect((res.rows[0].r as { status: string; error: string }[])[0]).toMatchObject({ status: "ok" });
    expect((await db.admin.query("select weight_g, user_id from public.set_logs where id = $1 and user_id = $2", [victim.id, B])).rows[0]).toEqual({ weight_g: victim.weight_g, user_id: B });
    expect((await db.admin.query("select weight_g from public.set_logs where id = $1 and user_id = $2", [victim.id, A])).rows[0]).toEqual({ weight_g: 1 });
    // أ يرسل سجلًا جديدًا ويدّعي أنه لـ ب: يُحفظ باسم أ.
    const fresh = { ...forged, id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", client_rev: 1 };
    const ok = await db.as(A).query("select public.sync_push($1::jsonb) as r", [JSON.stringify([{ tbl: "set_logs", base: null, row: fresh }, { tbl: "profiles", base: null, row: { id: A } }])]);
    expect((ok.rows[0].r as { status: string }[]).map((x) => x.status)).toEqual(["ok", "rejected"]);
    expect((await db.admin.query("select user_id from public.set_logs where id = $1", [fresh.id])).rows[0].user_id).toBe(A);
    // السحب: كل مستخدم يرى سجلاته فقط، والزائر لا يستدعي شيئًا.
    const pulledA = await db.as(A).query("select row_data ->> 'user_id' as u from public.sync_pull(0, 1000)");
    expect(new Set(pulledA.rows.map((r) => r.u))).toEqual(new Set([A]));
    expect(await db.denied(null, "select * from public.sync_pull(0, 10)")).toBe("42501");
    expect(await db.denied(null, "select public.sync_push('[]'::jsonb)")).toBe("42501");
  });

  it("two devices writing at the same instant are serialised per user, so a pull cursor can never skip a row", async () => {
    const row = (id: string) => ({
      tbl: "user_records",
      base: null,
      row: { id, device_id: "dev-x", client_rev: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), kind: "gyms", data: { name: id } },
    });
    const open = async () => {
      const c = new Client({ database: db.name });
      await c.connect();
      await c.query("begin");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: A })]);
      return c;
    };
    const first = await open();
    const second = await open();
    const reader = await open();
    const id1 = "e1111111-1111-4111-8111-111111111111";
    const id2 = "e2222222-2222-4222-8222-222222222222";

    // الجهاز الأول كتب ولم يُعتمد بعد (المعاملة مفتوحة).
    const r1 = (await first.query("select public.sync_push($1::jsonb) as r", [JSON.stringify([row(id1)])])).rows[0].r[0];
    expect(r1.status).toBe("ok");
    // الجهاز الثاني يكتب في نفس اللحظة: يجب أن ينتظر، لا أن يأخذ رقمًا ويُعتمد قبل الأول.
    let secondDone = false;
    const pending = second.query("select public.sync_push($1::jsonb) as r", [JSON.stringify([row(id2)])]).then((res) => {
      secondDone = true;
      return res.rows[0].r[0];
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(secondDone).toBe(false);
    // قارئ في هذه اللحظة لا يرى أيًا منهما (فلا يتقدم مؤشره فوقهما).
    const seen = await reader.query("select row_data ->> 'id' as id from public.sync_pull(0, 1000) where row_data ->> 'id' = any($1)", [[id1, id2]]);
    expect(seen.rows).toEqual([]);
    await reader.query("rollback");

    await first.query("commit");
    const r2 = await pending;
    await second.query("commit");
    expect(r2.status).toBe("ok");
    expect(Number(r2.server_rev)).toBeGreaterThan(Number(r1.server_rev)); // ترتيب الأرقام = ترتيب الاعتماد
    for (const c of [first, second, reader]) await c.end();
    // مستخدم آخر لا ينتظر قفل هذا المستخدم.
    const other = await db.as(B).query("select public.sync_push($1::jsonb) as r", [JSON.stringify([row("e3333333-3333-4333-8333-333333333333")])]);
    expect((other.rows[0].r as { status: string }[])[0].status).toBe("ok");
  });

  it("server_rev always increases, and paged pulls miss nothing", async () => {
    const revs = (await db.admin.query("select server_rev from public.sync_ops where user_id = $1 order by applied_at, server_rev", [B])).rows.map((r) => Number(r.server_rev));
    expect([...revs].sort((x, y) => x - y)).toEqual(revs);
    expect(new Set(revs).size).toBe(revs.length);
    const paged = rig(B, { pullLimit: 4 });
    await paged.engine.syncNow();
    expect(await paged.dbx.sets.count()).toBe(await count("set_logs", `user_id = '${B}'`));
    expect(await paged.dbx.sessions.count()).toBe(await count("workout_sessions", `user_id = '${B}'`));
    expect(await paged.dbx.setRevisions.count()).toBe(await count("set_revisions", `user_id = '${B}'`));
  });
});
