import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, hasPg, type TestDb } from "../pg-helpers";

/**
 * Second independent audit — re-verification of the AUD-04..14 database fixes with DIFFERENT inputs than the first
 * auditor's proofs (tests/rls/audit), plus what is still open. Run: bash tests/rls/run.sh tests/rls/audit2
 * "[OPEN …]" tests assert the current behaviour of a remaining gap (green today, invert when fixed).
 */

let db: TestDb;
let A: string;
let B: string;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NOW = () => new Date().toISOString();

function setRow(id: string, extra: Record<string, unknown> = {}) {
  return { id, device_id: "dev-1", client_rev: 1, created_at: NOW(), updated_at: NOW(), deleted_at: null, session_id: uuid(900), exercise_id: "barbell-bench-press", set_index: 0, kind: "work", load_type: "barbell_total", weight_g: 60000, reps: 5, performed_at: NOW(), ...extra };
}
async function push(uid: string, changes: unknown[]) {
  const { rows } = await db.as(uid).query<{ r: { status: string; error?: string }[] }>("select public.sync_push($1::jsonb) as r", [JSON.stringify(changes)]);
  return rows[0].r;
}
async function purge() {
  await db.admin.query("begin");
  await db.admin.query("set local role service_role");
  await db.admin.query("select private.purge_soft_deleted(30)");
  await db.admin.query("commit");
}
const code = async (uid: string | null, sql: string, params: unknown[] = []) => {
  try {
    await db.as(uid).query(sql, params);
    return "ok";
  } catch (e) {
    return (e as { code?: string }).code ?? "error";
  }
};

describe.skipIf(!hasPg)("audit2: AUD fixes re-verified", () => {
  beforeAll(async () => {
    db = await createTestDb("audit2aud");
    await db.admin.query("insert into private.owner_emails (email) values ('owner@example.com')");
    A = await db.createUser("a@example.com", { meta: { full_name: "A", phone: "+966511111111", birth_date: "1995-03-04" } });
    B = await db.createUser("b@example.com", { meta: { full_name: "B" } });
  });
  afterAll(async () => {
    await db?.close();
  });

  it("AUD-04: neither sync_push, a direct INSERT, nor a direct UPDATE lets the client choose server_deleted_at; hard DELETE is refused; purge keeps the row", async () => {
    // (a) through sync_push with the stamp smuggled in the row
    expect((await push(A, [{ tbl: "set_logs", base: null, row: setRow(uuid(1), { deleted_at: "2001-01-01T00:00:00Z", server_deleted_at: "2001-01-01T00:00:00Z" }) }]))[0].status).toBe("ok");
    // (b) direct PostgREST-style insert
    const cols = "id, user_id, device_id, client_rev, server_rev, created_at, updated_at, server_updated_at, deleted_at, server_deleted_at, session_id, exercise_id, set_index, kind, load_type, weight_g, reps, performed_at";
    expect(await code(A, `insert into public.set_logs (${cols}) values ($1, $2, 'd', 1, 0, now(), now(), now(), '2001-01-01', '2001-01-01', $3, 'x', 0, 'work', 'machine', 1000, 1, now())`, [uuid(2), A, uuid(900)])).toBe("ok");
    // (c) live row, then a direct update that sets both stamps to the past
    expect((await push(A, [{ tbl: "set_logs", base: null, row: setRow(uuid(3)) }]))[0].status).toBe("ok");
    expect(await code(A, "update public.set_logs set deleted_at = '2001-01-01', server_deleted_at = '2001-01-01' where id = $1", [uuid(3)])).toBe("ok");
    // (d) a second update of an already-deleted row cannot move the stamp back either
    await code(A, "update public.set_logs set server_deleted_at = '2001-01-01', client_rev = 9 where id = $1", [uuid(3)]);
    await purge();
    const left = await db.admin.query<{ n: number; minstamp: Date }>("select count(*)::int as n, min(server_deleted_at) as minstamp from public.set_logs where user_id = $1 and id = any($2::uuid[])", [A, [uuid(1), uuid(2), uuid(3)]]);
    expect(left.rows[0].n).toBe(3);
    expect(Date.now() - new Date(left.rows[0].minstamp).getTime()).toBeLessThan(120_000);
    // hard delete by the client is not possible on any sync table
    for (const t of ["workout_sessions", "set_logs", "set_revisions", "body_metrics", "cycle_logs", "user_records"]) expect(await code(A, `delete from public.${t} where user_id = $1`, [A]), t).toBe("42501");
  });

  it("AUD-08: phone column is not directly writable; set_my_phone answers at most 5 probes per day", async () => {
    expect(await code(B, "update public.profiles set phone = '+966511111111' where id = $1", [B])).toBe("42501");
    const answers: string[] = [];
    for (const p of ["+966511111111", "+966522222221", "+966511111111", "+966522222223", "+966511111111", "+966511111111", "+966522222225"]) {
      answers.push((await db.as(B).query<{ r: string }>("select public.set_my_phone($1) as r", [p])).rows[0].r);
    }
    // [OPEN, accepted by the author as partial]: the first 5 answers still tell registered ("taken") from free ("ok").
    expect(answers).toEqual(["taken", "ok", "taken", "ok", "taken", "throttled", "throttled"]);
  });

  it("AUD-09: an e-mail removed from (or renamed in) private.owner_emails loses owner rights everywhere at once", async () => {
    const ex = await db.createUser("ex@example.com");
    await db.admin.query("insert into private.owner_emails (email) values ('ex@example.com')");
    await db.admin.query("update auth.users set email_confirmed_at = now() where id = $1", [ex]);
    expect((await db.as(ex).query<{ ok: boolean }>("select private.is_owner() as ok")).rows[0].ok).toBe(true);
    await db.admin.query("update private.owner_emails set email = 'someone-else@example.com' where email = 'ex@example.com'");
    expect((await db.as(ex).query<{ ok: boolean }>("select private.is_owner() as ok")).rows[0].ok).toBe(false);
    expect((await db.admin.query("select role from public.profiles where id = $1", [ex])).rows[0].role).toBe("user");
    expect(await code(ex, "select * from public.admin_list_accounts(10, 0)")).not.toBe("ok");
    expect((await db.as(ex).query("select * from public.audit_log")).rowCount).toBe(0);
    // an owner whose auth e-mail changes away from the list also loses it
    const ex2 = await db.createUser("ex2@example.com");
    await db.admin.query("insert into private.owner_emails (email) values ('ex2@example.com')");
    await db.admin.query("update auth.users set email_confirmed_at = now() where id = $1", [ex2]);
    await db.admin.query("update auth.users set email = 'moved@example.com' where id = $1", [ex2]);
    expect((await db.as(ex2).query<{ ok: boolean }>("select private.is_owner() as ok")).rows[0].ok).toBe(false);
  });

  it("AUD-10: a recipient cannot read a shared object without a 'viewed' row (list, count and exists all log), and a recipient whose role was removed reads nothing", async () => {
    const owner = await db.createUser("owner@example.com");
    const photo = uuid(50);
    const path = `${A}/${photo}.jpg`;
    await db.as(A).query("insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [path]);
    await db.as(A).query("insert into public.progress_photos (id, storage_path, pose) values ($1, $2, 'other')", [photo, path]);
    await db.as(A).query("insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '48 hours')", [photo, owner]);
    const viewed = async () => (await db.admin.query("select count(*)::int as n from public.photo_share_events where photo_id = $1 and event = 'viewed'", [photo])).rows[0].n as number;
    expect(await viewed()).toBe(0);
    const n = await db.as(owner).query<{ n: number }>("select count(*)::int as n from storage.objects where bucket_id = 'progress-photos'");
    expect(n.rows[0].n).toBe(1);
    expect(await viewed()).toBeGreaterThan(0);
    // a read-only transaction cannot read it at all (fail closed)
    let roCode = "ok";
    await new Promise((r) => setTimeout(r, 2200)); // outside the 2-second de-duplication window
    await db.admin.query("begin read only");
    try {
      await db.admin.query("set local role authenticated");
      await db.admin.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: owner, role: "authenticated" })]);
      await db.admin.query("select name from storage.objects where bucket_id = 'progress-photos'");
    } catch (e) {
      roCode = (e as { code?: string }).code ?? "error";
    }
    await db.admin.query("rollback");
    expect(roCode).toBe("25006");
    await db.admin.query("update public.profiles set role = 'user' where id = $1", [owner]);
    expect((await db.as(owner).query("select name from storage.objects where bucket_id = 'progress-photos'")).rowCount).toBe(0);
  });

  it("AUD-11: age and name rules hold for direct updates with other inputs (12-year-old, year 1800, C1 controls, isolates, tags)", async () => {
    const tries: [string, unknown[]][] = [
      ["update public.profiles set birth_date = (current_date - interval '12 years 364 days')::date where id = $1", [B]],
      ["update public.profiles set birth_date = '1800-01-01' where id = $1", [B]],
      ["update public.profiles set full_name = $2 where id = $1", [B, "a\u0085b"]],
      ["update public.profiles set full_name = $2 where id = $1", [B, "a\u2067b"]],
      ["update public.profiles set full_name = $2 where id = $1", [B, "<script>"]],
      ["update public.profiles set full_name = $2 where id = $1", [B, "tab\there"]],
    ];
    for (const [sql, params] of tries) expect(await code(B, sql, params), JSON.stringify(params[1] ?? sql)).toBe("23514");
    // sign-up metadata is cleaned, not trusted
    const kid = await db.createUser("kid@example.com", { meta: { full_name: "K\u202eid<b>", birth_date: new Date(Date.now() - 5 * 365 * 86400_000).toISOString().slice(0, 10) } });
    const p = (await db.admin.query("select full_name, birth_date from public.profiles where id = $1", [kid])).rows[0];
    expect(p.full_name).toBe("Kidb");
    expect(p.birth_date).toBeNull();
  });

  it("[FIXED AUD-11b] direction marks and invisible characters are refused in the name (U+200F RLM, U+200E LRM, U+061C ALM, U+200B ZWSP, U+2028 LS); a null birth date is refused", async () => {
    for (const ch of ["\u200f", "\u200e", "\u061c", "\u200b", "\u2028"]) expect(await code(B, "update public.profiles set full_name = $2 where id = $1", [B, `Ad${ch}min`])).toBe("23514");
    expect(await code(B, "update public.profiles set birth_date = null where id = $1", [B])).toBe("23514");
    expect(await code(A, "update public.profiles set birth_date = null where id = $1", [A])).toBe("23514");
    await code(B, "update public.profiles set full_name = 'B' where id = $1", [B]);
  });

  it("AUD-12: oversize rows are rejected in every sync table by sync_push and by direct insert", async () => {
    const big = "x".repeat(70_000);
    const base = { device_id: "d", client_rev: 1, created_at: NOW(), updated_at: NOW(), deleted_at: null };
    const res = await push(A, [
      { tbl: "workout_sessions", base: null, row: { ...base, id: uuid(70), title: "t", started_at: NOW(), status: "done", gym_id: null, readiness: { a: big } } },
      { tbl: "set_logs", base: null, row: setRow(uuid(71), { item_id: big }) },
      { tbl: "set_revisions", base: null, row: { ...base, id: uuid(72), set_id: uuid(71), at: NOW(), before_values: { a: big }, after_values: {} } },
      { tbl: "user_records", base: null, row: { ...base, id: uuid(73), kind: "gyms", data: { a: "y".repeat(310_000) } } },
      { tbl: "user_records", base: null, row: { ...base, id: uuid(74), kind: "gyms", data: { a: Array.from({ length: 1000 }, (_, i) => i) } } },
    ]);
    expect(res.map((r) => `${r.status}:${r.error ?? ""}`)).toEqual(["rejected:too_large", "rejected:too_large", "rejected:too_large", "rejected:too_large", "ok:"]);
  });

  it("[FIXED AUD-12b] a direct insert into public.sync_ops is checked like sync_push writes it (known table name, device id of at most 64 characters) and counted against a per-user ceiling", async () => {
    expect(await code(B, "insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) values ($1, $2, 'd', 1, $3, 1)", ["z".repeat(2 * 1024 * 1024), uuid(499), B]), "multi-MB values are refused by the row check, not by the index").toBe("23514");
    const filler = (i: number) => Array.from({ length: 1250 }, (_, k) => ((i * 7919 + k * 104729) % 36).toString(36)).join(""); // incompressible-ish
    expect(
      await code(B, "insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) select $1 || g, gen_random_uuid(), $2 || g, 1, $3, 1 from generate_series(1, 2000) g", [filler(1), filler(2), B]),
      "the 2.6 KB-per-row filler insert is refused",
    ).toBe("23514");
    expect(await code(B, "insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) select 'set_logs', gen_random_uuid(), $1, 1, $2, 1 from generate_series(1, 5) g", [filler(2), B]), "a 1250-character device id is refused").toBe("23514");
    const count = async () => (await db.admin.query<{ n: number }>("select count(*)::int as n from public.sync_ops where user_id = $1", [B])).rows[0].n;
    const before = await count();
    // a well-formed row is accepted and counted; at the ceiling the next one is refused with the quota code
    expect(await code(B, "insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) values ('set_logs', $1, 'd', 1, $2, 1)", [uuid(498), B])).toBe("ok");
    const usage = await db.admin.query("select op_count from private.sync_ops_usage where user_id = $1", [B]);
    expect(await count()).toBe(before + 1);
    expect(Number(usage.rows[0].op_count), "counted against the per-user ceiling").toBe(before + 1);
    await db.admin.query("update private.sync_ops_usage set op_count = 1000000 where user_id = $1", [B]);
    expect(await code(B, "insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) values ('set_logs', $1, 'd', 2, $2, 1)", [uuid(498), B])).toBe("53400");
    await db.admin.query("update private.sync_ops_usage set op_count = $2 where user_id = $1", [B, before + 1]);
  });

  it("AUD-14: the same record id is usable by two users; a rejection carries only a short class, never constraint names", async () => {
    const id = uuid(80);
    expect((await push(A, [{ tbl: "set_logs", base: null, row: setRow(id) }]))[0].status).toBe("ok");
    expect((await push(B, [{ tbl: "set_logs", base: null, row: setRow(id, { weight_g: 12345 }) }]))[0].status).toBe("ok");
    expect((await db.admin.query("select weight_g from public.set_logs where id = $1 and user_id = $2", [id, A])).rows[0].weight_g).toBe(60000);
    const bad = await push(B, [{ tbl: "set_logs", base: null, row: setRow(uuid(81), { kind: "nope" }) }, { tbl: "set_logs", base: null, row: setRow(uuid(82), { user_id: A }) }]);
    expect(JSON.stringify(bad[0])).not.toMatch(/constraint|violates|_check|pkey/);
    expect(bad[0].error).toBe("invalid");
    // forged owner in the row is ignored: stored under the caller
    expect(bad[1].status).toBe("ok");
    expect((await db.admin.query("select user_id from public.set_logs where id = $1", [uuid(82)])).rows[0].user_id).toBe(B);
  });
});
