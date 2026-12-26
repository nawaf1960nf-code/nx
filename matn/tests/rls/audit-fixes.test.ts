import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, DENIED, hasPg, type TestDb } from "./pg-helpers";

/**
 * اختبارات ترحيل إصلاحات المراجعة الأمنية (20261226000600_audit.sql) لما لا تغطيه إثباتات المراجِع في tests/rls/audit.
 */

let db: TestDb;
let A: string;
let B: string;
let OWNER: string;

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NOW = () => new Date().toISOString();
const ENC = "v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAA";

const setRow = (id: string, extra: Record<string, unknown> = {}) => ({
  id, device_id: "dev-1", client_rev: 1, created_at: NOW(), updated_at: NOW(), deleted_at: null, session_id: uuid(900),
  exercise_id: "bench", set_index: 0, kind: "work", load_type: "machine", weight_g: 60000, reps: 5, performed_at: NOW(), ...extra,
});

async function push(uid: string, changes: unknown[]) {
  const { rows } = await db.as(uid).query<{ r: { status: string; error?: string; server_rev?: number }[] }>("select public.sync_push($1::jsonb) as r", [JSON.stringify(changes)]);
  return rows[0].r;
}

async function service<R extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R[]> {
  await db.admin.query("begin");
  try {
    await db.admin.query("set local role service_role");
    const res = await db.admin.query(sql, params);
    await db.admin.query("commit");
    return res.rows as R[];
  } catch (err) {
    await db.admin.query("rollback");
    throw err;
  }
}

describe.skipIf(!hasPg)("audit fixes migration", () => {
  beforeAll(async () => {
    db = await createTestDb("auditfix");
    await db.admin.query("insert into private.owner_emails (email) values ('owner@example.com')");
    A = await db.createUser("a@example.com", { meta: { full_name: "A" } });
    B = await db.createUser("b@example.com", { meta: { full_name: "B" } });
    OWNER = await db.createUser("owner@example.com", { meta: { full_name: "Owner" } });
  });
  afterAll(async () => {
    await db?.close();
  });

  describe("AUD-04 server-stamped deletion", () => {
    it("the client cannot supply or change server_deleted_at; undelete clears it; purge ignores deleted_at", async () => {
      const id = uuid(1);
      await push(A, [{ tbl: "set_logs", base: null, row: setRow(id, { deleted_at: "1999-01-01T00:00:00Z", server_deleted_at: "1999-01-01T00:00:00Z" }) }]);
      const read = async () => (await db.admin.query("select deleted_at, server_deleted_at from public.set_logs where id = $1 and user_id = $2", [id, A])).rows[0];
      const first = await read();
      expect(Date.now() - new Date(first.server_deleted_at).getTime()).toBeLessThan(60_000);
      // تعديل لاحق وهو محذوف: الختم لا يتحرك.
      await push(A, [{ tbl: "set_logs", base: null, row: setRow(id, { client_rev: 2, deleted_at: "1998-01-01T00:00:00Z", server_deleted_at: "1990-01-01T00:00:00Z" }) }]);
      expect((await read()).server_deleted_at).toEqual(first.server_deleted_at);
      await db.as(A).query("update public.set_logs set server_deleted_at = '1990-01-01' where id = $1", [id]);
      expect((await read()).server_deleted_at).toEqual(first.server_deleted_at);
      expect((await service<{ n: number }>("select private.purge_soft_deleted(30) as n"))[0].n).toBe(0);
      expect(await read()).toBeTruthy();
      await push(A, [{ tbl: "set_logs", base: null, row: setRow(id, { client_rev: 3, deleted_at: null }) }]);
      expect((await read()).server_deleted_at).toBeNull();
    });
  });

  describe("AUD-12 size and count ceilings", () => {
    it("an oversized row is rejected with a short code, and the rest of the batch still goes through", async () => {
      const res = await push(A, [
        { tbl: "set_logs", base: null, row: setRow(uuid(10), { machine_label: "x".repeat(121) }) },
        { tbl: "user_records", base: null, row: { id: uuid(11), device_id: "d", client_rev: 1, created_at: NOW(), updated_at: NOW(), kind: "settings", data: { blob: Array.from({ length: 40_000 }, (_, i) => `k${i}-${Math.random()}`) } } },
        { tbl: "set_logs", base: null, row: setRow(uuid(12)) },
      ]);
      expect(res.map((r) => r.status)).toEqual(["rejected", "rejected", "ok"]);
      expect(res[0].error).toBe("invalid");
      expect(["too_large", "invalid"]).toContain(res[1].error);
      for (const r of res) expect(r.error ?? "").not.toMatch(/violates|constraint|relation|_check|pkey/);
    });

    it("the per-user row counter follows inserts and purges, and the quota stops new rows", async () => {
      const used = async (u: string) => Number((await db.admin.query("select row_count from private.sync_usage where user_id = $1", [u])).rows[0]?.row_count ?? 0);
      const before = await used(B);
      expect((await push(B, [{ tbl: "set_logs", base: null, row: setRow(uuid(20)) }, { tbl: "set_logs", base: null, row: setRow(uuid(21)) }])).map((r) => r.status)).toEqual(["ok", "ok"]);
      expect(await used(B)).toBe(before + 2);
      // تعديل سجل موجود لا يُحسب صفًا جديدًا.
      await push(B, [{ tbl: "set_logs", base: null, row: setRow(uuid(20), { client_rev: 2, reps: 6 }) }]);
      expect(await used(B)).toBe(before + 2);
      await db.admin.query("update private.sync_usage set row_count = 500000 where user_id = $1", [B]);
      const full = await push(B, [{ tbl: "set_logs", base: null, row: setRow(uuid(22)) }, { tbl: "set_logs", base: null, row: setRow(uuid(20), { client_rev: 3, reps: 7 }) }]);
      expect(full[0]).toMatchObject({ status: "rejected", error: "quota" });
      expect(full[1].status).toBe("ok"); // التعديل على الموجود يبقى ممكنًا
      await db.admin.query("update private.sync_usage set row_count = $2 where user_id = $1", [B, before + 2]);
      expect(await db.denied(B, "select * from private.sync_usage")).toBe(DENIED);
    });

    it("the photo bucket has a size limit and an image-only type list, and uploads go to the user's top folder only", async () => {
      const bucket = (await db.admin.query("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'progress-photos'")).rows[0];
      expect(bucket).toEqual({ public: false, file_size_limit: "5242880", allowed_mime_types: ["image/jpeg", "image/png", "image/webp"] });
      const up = (name: string) => db.as(A).query("insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [name]);
      expect((await up(`${A}/ok.jpg`)).rowCount).toBe(1);
      expect(await db.denied(A, "insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [`${A}/deep/er/x.jpg`])).toBe(DENIED);
      expect(await db.denied(A, "insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [`${A}/${"n".repeat(130)}.jpg`])).toBe(DENIED);
      expect(await db.denied(A, "insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [`${B}/x.jpg`])).toBe(DENIED);
      expect(await db.denied(A, "update storage.objects set name = $2 where name = $1", [`${A}/ok.jpg`, `${A}/a/b.jpg`])).toBe(DENIED);
    });
  });

  describe("AUD-14 record ids are per user", () => {
    it("the same id in two accounts is two independent rows; neither user can tell the other exists", async () => {
      const id = uuid(30);
      expect((await push(A, [{ tbl: "set_logs", base: null, row: setRow(id, { weight_g: 11000 }) }]))[0].status).toBe("ok");
      expect((await push(B, [{ tbl: "set_logs", base: null, row: setRow(id, { weight_g: 22000 }) }]))[0].status).toBe("ok");
      const rows = (await db.admin.query("select user_id, weight_g from public.set_logs where id = $1 order by weight_g", [id])).rows;
      expect(rows).toEqual([{ user_id: A, weight_g: 11000 }, { user_id: B, weight_g: 22000 }]);
      // تعديل ب يغيّر صفه هو فقط.
      await push(B, [{ tbl: "set_logs", base: null, row: setRow(id, { client_rev: 2, weight_g: 33000 }) }]);
      expect((await db.admin.query("select weight_g from public.set_logs where id = $1 and user_id = $2", [id, A])).rows[0].weight_g).toBe(11000);
      expect((await db.as(A).query("select weight_g from public.set_logs where id = $1", [id])).rows).toEqual([{ weight_g: 11000 }]);
    });
  });

  describe("AUD-05 rate limit peek", () => {
    it("reads the counter without counting, and is for the server only", async () => {
      const peek = async () => (await service<{ allowed: boolean; remaining: number }>("select * from public.rate_limit_peek('t:peek', 2, 60)"))[0];
      expect(await peek()).toMatchObject({ allowed: true, remaining: 2 });
      expect(await peek()).toMatchObject({ allowed: true, remaining: 2 });
      await service("select * from public.rate_limit_hit('t:peek', 2, 60)");
      expect(await peek()).toMatchObject({ allowed: true, remaining: 1 });
      await service("select * from public.rate_limit_hit('t:peek', 2, 60)");
      const full = (await service<{ allowed: boolean; retry_after_seconds: number }>("select * from public.rate_limit_peek('t:peek', 2, 60)"))[0];
      expect(full.allowed).toBe(false);
      expect(full.retry_after_seconds).toBeGreaterThan(0);
      expect(await db.denied(A, "select * from public.rate_limit_peek('t:peek', 2, 60)")).toBe(DENIED);
      expect(await db.denied(null, "select * from public.rate_limit_peek('t:peek', 2, 60)")).toBe(DENIED);
    });
  });

  describe("AUD-09 owner role follows the list", () => {
    it("removing the e-mail demotes the profile at once and closes every owner-only door", async () => {
      await db.admin.query("insert into private.owner_emails (email) values ('second@example.com')");
      const second = await db.createUser("second@example.com");
      expect((await db.as(second).query("select private.is_owner() as o")).rows[0].o).toBe(true);
      expect((await db.as(second).query("select count(*)::int as n from public.app_settings")).rows[0].n).toBe(1);
      await db.admin.query("delete from private.owner_emails where email = 'second@example.com'");
      expect((await db.admin.query("select role from public.profiles where id = $1", [second])).rows[0].role).toBe("user");
      expect((await db.as(second).query("select private.is_owner() as o")).rows[0].o).toBe(false);
      expect((await db.as(second).query("select count(*)::int as n from public.app_settings")).rows[0].n).toBe(0);
      // حتى لو بقي الدور مكتوبًا في الملف الشخصي (كتابة يدوية)، القائمة هي الحكم.
      await db.admin.query("update public.profiles set role = 'owner' where id = $1", [second]);
      expect((await db.as(second).query("select private.is_owner() as o")).rows[0].o).toBe(false);
      expect((await db.as(OWNER).query("select private.is_owner() as o")).rows[0].o).toBe(true);
    });
  });

  describe("AUD-10 every read of a shared photo is logged", () => {
    it("the recipient's direct read writes a 'viewed' event; a stranger and a demoted recipient read nothing; expired shares are listed for cleanup", async () => {
      const photo = uuid(40);
      const path = `${A}/${photo}.jpg`;
      await db.as(A).query("insert into public.progress_photos (id, storage_path) values ($1, $2)", [photo, path]);
      await db.as(A).query("insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [path]);
      await db.as(A).query("insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '1 hour')", [photo, OWNER]);
      const viewed = async () => (await db.admin.query("select count(*)::int as n from public.photo_share_events where photo_id = $1 and event = 'viewed'", [photo])).rows[0].n as number;
      expect(await viewed()).toBe(0);
      expect((await db.as(B).query("select name from storage.objects where name = $1", [path])).rowCount).toBe(0);
      expect(await viewed()).toBe(0);
      expect((await db.as(OWNER).query("select name from storage.objects where name = $1", [path])).rowCount).toBe(1);
      expect(await viewed()).toBe(1);
      // صاحب الصورة يقرأ ملفه بلا تسجيل.
      expect((await db.as(A).query("select name from storage.objects where name = $1", [path])).rowCount).toBe(1);
      expect(await viewed()).toBe(1);
      expect((await db.as(A).query("select event from public.photo_share_events where photo_id = $1 order by id", [photo])).rows.map((r) => r.event)).toEqual(["created", "viewed"]);

      expect((await service("select * from public.expired_photo_shares(100)")).length).toBe(0);
      await db.admin.query("set session_replication_role = replica");
      await db.admin.query("update public.photo_shares set created_at = now() - interval '3 hours', expires_at = now() - interval '1 hour' where photo_id = $1", [photo]);
      await db.admin.query("set session_replication_role = origin");
      expect((await db.as(OWNER).query("select name from storage.objects where name = $1", [path])).rowCount).toBe(0);
      expect(await service("select storage_path from public.expired_photo_shares(100)")).toEqual([{ storage_path: path }]);
      expect(await db.denied(A, "select * from public.expired_photo_shares(100)")).toBe(DENIED);
    });
  });

  describe("client-side encryption storage", () => {
    const key = { kdf: "PBKDF2-SHA256", iterations: 600000, salt: "A".repeat(22), wrapped_key: "B".repeat(80) };
    const insert = (uid: string, k: Record<string, unknown> = key) =>
      db.as(uid).query("insert into public.user_keys (kdf, iterations, salt, wrapped_key) values ($1, $2, $3, $4)", [k.kdf, k.iterations, k.salt, k.wrapped_key]);

    it("the wrapped key is readable and writable by its owner only (not the site owner, not anonymous)", async () => {
      expect((await insert(A)).rowCount).toBe(1);
      expect((await db.as(A).query("select user_id from public.user_keys")).rows).toEqual([{ user_id: A }]);
      expect((await db.as(B).query("select 1 from public.user_keys")).rows).toEqual([]);
      expect((await db.as(OWNER).query("select 1 from public.user_keys")).rows).toEqual([]);
      expect(await db.denied(null, "select 1 from public.user_keys")).toBe(DENIED);
      expect(await db.denied(B, "insert into public.user_keys (user_id, kdf, iterations, salt, wrapped_key) values ($1, 'PBKDF2-SHA256', 600000, $2, $3)", [A, key.salt, key.wrapped_key])).toBe(DENIED);
      expect((await db.as(B).query("update public.user_keys set wrapped_key = $1", ["C".repeat(80)])).rowCount).toBe(0);
      expect((await db.as(A).query("update public.user_keys set wrapped_key = $1, salt = $2", ["C".repeat(80), "D".repeat(22)])).rowCount).toBe(1);
      expect(await db.denied(A, "delete from public.user_keys")).toBe(DENIED);
    });

    it("weak key-derivation settings are refused by the database", async () => {
      await expect(insert(B, { ...key, iterations: 1000 })).rejects.toThrow(/check constraint/);
      await expect(insert(B, { ...key, kdf: "none" })).rejects.toThrow(/check constraint/);
      await expect(insert(B, { ...key, wrapped_key: "short" })).rejects.toThrow(/check constraint/);
    });

    it("cycle logs and body measurements cannot be stored unencrypted, even by a direct insert", async () => {
      const meta = "id, user_id, device_id, client_rev, created_at, updated_at";
      expect(await db.denied(A, `insert into public.cycle_logs (${meta}, logged_on, kind) values ($1, auth.uid(), 'd', 1, now(), now(), current_date, 'period_start')`, [uuid(50)])).toBe("23514");
      expect(await db.denied(A, `insert into public.cycle_logs (${meta}, logged_on, kind, enc) values ($1, auth.uid(), 'd', 1, now(), now(), current_date, 'period_start', $2)`, [uuid(50), ENC])).toBe("23514");
      expect(await db.denied(A, `insert into public.cycle_logs (${meta}, logged_on, kind, note, enc) values ($1, auth.uid(), 'd', 1, now(), now(), date '1970-01-01', 'note', 'سر', $2)`, [uuid(50), ENC])).toBe("23514");
      expect((await db.as(A).query(`insert into public.cycle_logs (${meta}, logged_on, kind, enc) values ($1, auth.uid(), 'd', 1, now(), now(), date '1970-01-01', 'note', $2)`, [uuid(50), ENC])).rowCount).toBe(1);
      expect(await db.denied(A, `insert into public.body_metrics (${meta}, measured_on, measured_at, weight_g, enc) values ($1, auth.uid(), 'd', 1, now(), now(), date '1970-01-01', timestamptz '1970-01-01 00:00:00+00', 78000, $2)`, [uuid(51), ENC])).toBe("23514");
      expect(await db.denied(A, `insert into public.body_metrics (${meta}, measured_on, measured_at, enc) values ($1, auth.uid(), 'd', 1, now(), now(), date '1970-01-01', timestamptz '1970-01-01 00:00:00+00', 'not-encrypted')`, [uuid(51)])).toBe("23514");
      expect((await db.as(A).query(`insert into public.body_metrics (${meta}, measured_on, measured_at, enc) values ($1, auth.uid(), 'd', 1, now(), now(), date '1970-01-01', timestamptz '1970-01-01 00:00:00+00', $2)`, [uuid(51), ENC])).rowCount).toBe(1);
    });
  });
});
