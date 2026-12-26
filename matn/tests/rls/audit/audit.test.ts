import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, hasPg, type TestDb } from "../pg-helpers";

/**
 * Independent security audit (docs/review/security/AUDIT.md) — database proofs.
 * Each test states the SECURE expectation, so it FAILS today while the hole is open and
 * turns green once it is fixed. Run: bash tests/rls/run.sh tests/rls/audit
 *
 * Same harness as the owner's tests: local PostgreSQL 16 + tests/rls/supabase-stub.sql + the real migrations.
 */

let db: TestDb;
let A: string;
let B: string;
let OWNER: string;

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NOW = () => new Date().toISOString();

async function asService<R extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R[]> {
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

function setRow(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    device_id: "dev-1",
    client_rev: 1,
    created_at: NOW(),
    updated_at: NOW(),
    deleted_at: null,
    session_id: uuid(900),
    exercise_id: "barbell-bench-press",
    set_index: 0,
    kind: "work",
    load_type: "barbell_total",
    weight_g: 60000,
    reps: 5,
    performed_at: NOW(),
    ...extra,
  };
}

async function push(uid: string, changes: unknown[]) {
  const { rows } = await db.as(uid).query<{ r: { status: string; error?: string }[] }>("select public.sync_push($1::jsonb) as r", [JSON.stringify(changes)]);
  return rows[0].r;
}

describe.skipIf(!hasPg)("security audit: database", () => {
  beforeAll(async () => {
    db = await createTestDb("audit");
    await db.admin.query("insert into private.owner_emails (email) values ('owner@example.com')");
    A = await db.createUser("a@example.com", { meta: { full_name: "A", phone: "+966511111111", birth_date: "1995-03-04" } });
    B = await db.createUser("b@example.com", { meta: { full_name: "B" } });
    OWNER = await db.createUser("owner@example.com", { meta: { full_name: "Owner" } });
  });
  afterAll(async () => {
    await db?.close();
  });

  // AUD-04
  it("a soft-deleted record is kept 30 days from the moment the SERVER saw the deletion (not from a client-supplied timestamp)", async () => {
    const id = uuid(1);
    expect((await push(A, [{ tbl: "set_logs", base: null, row: setRow(id) }]))[0].status).toBe("ok");
    // The device (wrong clock, bug, or a hostile script holding the session) marks it deleted "in 2001".
    const res = await push(A, [{ tbl: "set_logs", base: null, row: setRow(id, { client_rev: 2, deleted_at: "2001-01-01T00:00:00Z" }) }]);
    expect(res[0].status).toBe("ok");
    // The daily job from docs/setup-accounts.md runs a minute later.
    await asService("select private.purge_soft_deleted(30)");
    const left = await db.admin.query("select count(*)::int as n from public.set_logs where id = $1", [id]);
    expect(left.rows[0].n, "the weight record was hard-deleted the same day it was soft-deleted").toBe(1);
  });

  // AUD-08
  it("an authenticated user cannot learn whether a phone number belongs to another account", async () => {
    const tryPhone = async (phone: string) => {
      try {
        await db.as(B).query("update public.profiles set phone = $1 where id = $2", [phone, B]);
        return "ok";
      } catch (err) {
        return (err as { code?: string }).code ?? "error";
      }
    };
    const registered = await tryPhone("+966511111111"); // A's number
    const unregistered = await tryPhone("+966599999999");
    expect(registered, "direct PostgREST update is an unthrottled membership oracle (23505 vs ok)").toBe(unregistered);
  });

  // AUD-09
  it("removing an e-mail from private.owner_emails takes the owner role away", async () => {
    const ex = await db.createUser("ex-owner@example.com");
    await db.admin.query("insert into private.owner_emails (email) values ('ex-owner@example.com')");
    // role is granted by the trigger on confirmation
    await db.admin.query("update auth.users set email_confirmed_at = now() where id = $1", [ex]);
    expect((await db.admin.query("select role from public.profiles where id = $1", [ex])).rows[0].role).toBe("owner");
    // The site owner revokes the co-owner the way the setup guide adds one: by editing the list.
    await db.admin.query("delete from private.owner_emails where email = 'ex-owner@example.com'");
    const still = await db.as(ex).query<{ ok: boolean }>("select private.is_owner() as ok");
    expect(still.rows[0].ok, "ex-owner keeps DB-level owner rights (account list with e-mails/phones, all support threads, settings)").toBe(false);
  });

  // AUD-10
  it("every read of a shared photo by the recipient leaves a 'viewed' event for the photo's owner", async () => {
    const photo = uuid(50);
    const path = `${A}/${photo}.jpg`;
    await db.as(A).query("insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [path]);
    await db.as(A).query("insert into public.progress_photos (id, storage_path, pose) values ($1, $2, 'other')", [photo, path]);
    await db.as(A).query("insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '48 hours')", [photo, OWNER]);
    // The recipient skips open_shared_photo(): the share row itself tells them the owner id and photo id,
    // and the storage policy lets them read the object directly.
    const share = await db.as(OWNER).query<{ user_id: string; photo_id: string }>("select user_id, photo_id from public.photo_shares");
    const guessed = `${share.rows[0].user_id}/${share.rows[0].photo_id}.jpg`;
    const obj = await db.as(OWNER).query("select name from storage.objects where bucket_id = 'progress-photos' and name = $1", [guessed]);
    expect(obj.rowCount).toBe(1); // file is readable
    const events = await db.admin.query("select event from public.photo_share_events where photo_id = $1 and event = 'viewed'", [photo]);
    expect(events.rowCount, "file was readable by the recipient with no 'viewed' event").toBeGreaterThan(0);
    await db.as(A).query("update public.photo_shares set revoked_at = now() where photo_id = $1", [photo]);
  });

  // AUD-11
  it("profile rules enforced by the site (age 13+, no future birth date, no control characters in the name) also hold for direct API writes", async () => {
    const attempts: [string, unknown[]][] = [
      ["update public.profiles set birth_date = (current_date + 3650) where id = $1", [B]],
      ["update public.profiles set birth_date = (current_date - 365) where id = $1", [B]],
      ["update public.profiles set full_name = $2 where id = $1", [B, "x\u202e\u0000<img src=x onerror=alert(1)>".replace("\u0000", "\u0007")]],
    ];
    const accepted: string[] = [];
    for (const [sql, params] of attempts) {
      try {
        await db.as(B).query(sql, params);
        accepted.push(sql);
      } catch {
        /* rejected = good */
      }
    }
    expect(accepted, "accepted by the database although /api/account/profile rejects them").toEqual([]);
  });

  // AUD-12
  it("columns a user can write through sync have a size ceiling", async () => {
    const big = "x".repeat(3 * 1024 * 1024);
    const res = await push(A, [
      {
        tbl: "workout_sessions",
        base: null,
        row: { id: uuid(70), device_id: "dev-1", client_rev: 1, created_at: NOW(), updated_at: NOW(), deleted_at: null, title: "t", started_at: NOW(), status: "done", readiness: { blob: big }, program_id: big },
      },
    ]);
    expect(res[0].status, "a 6 MB row was stored; nothing caps readiness/program_id/day_id/item_id/block_id/set_revisions.*_values/measurements_mm or rows per user").toBe("rejected");
  });

  // AUD-14
  it("one user's record ids cannot block another user's sync, and rejections do not echo raw database errors", async () => {
    const id = uuid(80);
    expect((await push(A, [{ tbl: "set_logs", base: null, row: setRow(id) }]))[0].status).toBe("ok");
    const res = await push(B, [{ tbl: "set_logs", base: null, row: setRow(id) }]);
    expect(res[0].error ?? "", "raw SQLSTATE + message (constraint name) returned to the client").not.toMatch(/duplicate key|set_logs_pkey/);
    expect(res[0].status).toBe("ok");
  });
});
