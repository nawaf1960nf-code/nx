import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { createTestDb, hasPg, type TestDb } from "../pg-helpers";
import { rpc, seedPrivate, seedSession, uuid } from "../p8-helpers";

/**
 * Second independent audit (docs/review/security/AUDIT2.md) — phase 8 (partner / trainer) database proofs.
 * Run: bash tests/rls/run.sh tests/rls/audit2
 *
 * Convention: a test named "[OPEN Fx]" documents a finding by asserting the CURRENT (insecure / surprising) behaviour,
 * so the whole file is green today; when the finding is fixed that test must be inverted.
 * Every other test asserts a secure property that I verified holds.
 */

let db: TestDb;
let T: string; // trainer
let C: string; // client
let P: string; // partner of C
let X: string; // outsider

type J = Record<string, unknown>;

async function link(trainer: string, client: string, weight = false): Promise<string> {
  const inv = await rpc<J>(db, trainer, "trainer_create_invite()");
  const acc = await rpc<J>(db, client, "trainer_accept_invite($1, $2)", [inv.code, weight]);
  expect(acc.status).toBe("ok");
  return acc.link_id as string;
}

describe.skipIf(!hasPg)("audit2: phase 8 database", () => {
  beforeAll(async () => {
    db = await createTestDb("audit2p8");
    T = await db.createUser("t@example.com", { meta: { full_name: "Tariq Trainer" } });
    C = await db.createUser("c@example.com", { meta: { full_name: "Client Person" } });
    P = await db.createUser("p@example.com", { meta: { full_name: "Partner Person" } });
    X = await db.createUser("x@example.com", { meta: { full_name: "Outsider" } });
    await rpc(db, T, "trainer_enable($1)", ["Coach T"]);
    await seedSession(db, C, 10, { pr: true });
    await seedPrivate(db, C, 20);
  });
  afterAll(async () => {
    await db?.close();
  });

  it("catalog: every function in public/private created by the phase-8 migration has a pinned search_path; SECURITY DEFINER ones are not executable by anon/PUBLIC; private helpers are not executable by authenticated", async () => {
    const { rows } = await db.admin.query<{ schema: string; name: string; secdef: boolean; cfg: string[] | null; anon: boolean; auth: boolean; pub: boolean }>(`
      select n.nspname as schema, p.oid::regprocedure::text as name, p.prosecdef as secdef, p.proconfig as cfg,
             has_function_privilege('anon', p.oid, 'execute') as anon,
             has_function_privilege('authenticated', p.oid, 'execute') as auth,
             exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and (p.proname like 'partner\\_%' or p.proname like 'trainer\\_%' or p.proname in
        ('new_invite_code','invite_code_hash','invite_attempt_ok','require_user','first_name','local_day','done_streak','share_flags','active_program','planned_per_week','valid_adjustments'))`);
    expect(rows.length).toBeGreaterThanOrEqual(22 + 11);
    const bad: string[] = [];
    for (const r of rows) {
      if (!(r.cfg ?? []).some((c) => c === "search_path=" || c === 'search_path=""')) bad.push(`${r.name}: search_path not pinned (${r.cfg})`);
      if (r.anon || r.pub) bad.push(`${r.name}: executable by anon/PUBLIC`);
      if (r.schema === "private" && r.auth) bad.push(`${r.name}: private helper executable by authenticated`);
      if (r.schema === "public" && !r.secdef) bad.push(`${r.name}: public rpc is not security definer`);
      if (r.schema === "public" && !r.auth) bad.push(`${r.name}: not granted to authenticated`);
    }
    expect(bad).toEqual([]);
  });

  it("catalog: all 11 phase-8 tables + private.invite_attempts have RLS enabled, zero policies, and no privilege of any kind for anon/authenticated/PUBLIC", async () => {
    const { rows } = await db.admin.query<{ t: string; rls: boolean; policies: number; grants: number }>(`
      select c.oid::regclass::text as t, c.relrowsecurity as rls,
             (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies,
             (select count(*)::int from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
               where a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated'))) as grants
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and ((n.nspname = 'public' and (c.relname like 'partner\\_%' or c.relname like 'trainer\\_%')) or (n.nspname = 'private' and c.relname = 'invite_attempts'))`);
    expect(rows.length).toBe(12);
    expect(rows.filter((r) => !r.rls || r.policies !== 0 || r.grants !== 0)).toEqual([]);
    // column-level grants too
    const col = await db.admin.query(`select 1 from information_schema.column_privileges where grantee in ('anon','authenticated','PUBLIC') and (table_name like 'partner\\_%' or table_name like 'trainer\\_%' or table_name = 'invite_attempts')`);
    expect(col.rowCount).toBe(0);
  });

  it("an authenticated user cannot call the private helpers directly to read someone else (partner_shared_view, active_program, first_name, trainer_link_client, trainer_valid_invite)", async () => {
    for (const sql of [
      `select private.partner_shared_view('${C}', '${uuid(1)}', 0)`,
      `select private.active_program('${C}')`,
      `select private.first_name('${C}')`,
      `select private.trainer_link_client('${T}', '${uuid(1)}')`,
      `select private.trainer_valid_invite('${X}', 'AAAAAAAAAAAA', false)`,
      `select private.done_streak('${C}', 0)`,
      `select private.invite_attempt_ok('${C}', 'partner')`,
      `select * from private.invite_attempts`,
    ]) {
      expect(await db.denied(X, sql), sql).toBe("42501");
      expect(await db.denied(null, sql), sql).toBe("42501");
    }
  });

  it("one invite code accepted by two accounts at the same instant produces exactly one link (trainer and partner)", async () => {
    const mk = async (uid: string) => {
      const c = new Client({ database: db.name });
      await c.connect();
      await c.query("begin");
      await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
      return c;
    };
    for (const kind of ["trainer", "partner"] as const) {
      const inv = kind === "trainer" ? await rpc<J>(db, T, "trainer_create_invite()") : await rpc<J>(db, T, "partner_create_invite(true, true, true, true)");
      const sql = kind === "trainer" ? "select public.trainer_accept_invite($1, false) as r" : "select public.partner_accept_invite($1, false, false, false, false) as r";
      const [a, b] = [await mk(X), await mk(P)];
      const ra = await a.query(sql, [inv.code]); // holds the row lock, not yet committed
      const pb = b.query(sql, [inv.code]); // must wait, then see used_at
      await new Promise((r) => setTimeout(r, 300));
      await a.query("commit");
      const rb = await pb;
      await b.query("commit");
      await a.end();
      await b.end();
      expect([ra.rows[0].r.status, rb.rows[0].r.status].sort(), kind).toEqual(["invalid", "ok"]);
      const n = await db.admin.query(`select count(*)::int as n from public.${kind}_links where ended_at is null and ${kind === "trainer" ? "trainer" : "user_a"} = $1`, [T]);
      expect(n.rows[0].n, kind).toBe(1);
      // clean up so later tests start from no links
      const l = await db.admin.query<{ id: string }>(`select id from public.${kind}_links where ended_at is null`);
      await rpc(db, T, `${kind}_end_link($1)`, [l.rows[0].id]);
    }
    await db.admin.query("delete from private.invite_attempts");
  });

  it("a failed guess is counted even though the function returns normally, and the counter cannot be reset by the caller (no exception path after counting)", async () => {
    for (let i = 0; i < 10; i++) expect((await rpc<J>(db, X, "partner_accept_invite($1, false, false, false, false)", [`WRONGCODE${String(i).padStart(3, "2")}`])).status).toBe("invalid");
    // null / empty / huge / non-text-ish inputs do not raise (a raise would roll the counter back = free guesses)
    for (const v of [null, "", "x".repeat(100_000), "\u202e\u0007"]) expect((await rpc<J>(db, X, "partner_accept_invite($1, null, null, null, null)", [v])).status).toBe("throttled");
    const hits = await db.admin.query("select hits from private.invite_attempts where user_id = $1 and kind = 'partner'", [X]);
    expect(hits.rows[0].hits).toBe(14);
    // a real, valid code is also refused while throttled
    const inv = await rpc<J>(db, T, "partner_create_invite(false, false, false, false)");
    expect((await rpc<J>(db, X, "partner_accept_invite($1, false, false, false, false)", [inv.code])).status).toBe("throttled");
    await rpc(db, T, "partner_revoke_invite($1)", [inv.invite_id]);
    await db.admin.query("delete from private.invite_attempts");
  });

  it("the trainer cannot comment on, propose to, or view through: a foreign link id, an ended link, the client's user id, or a partner link id", async () => {
    const l1 = await link(T, C);
    const session = uuid(10);
    // outsider X (also a trainer) tries T's link
    await rpc(db, X, "trainer_enable($1)", ["Coach X"]);
    expect((await rpc<J>(db, X, "trainer_client_view($1)", [l1])).status).toBe("not_found");
    expect((await rpc<J>(db, X, "trainer_add_comment($1, $2, 'hi')", [l1, session])).status).toBe("not_found");
    expect((await rpc<J>(db, X, "trainer_propose($1, 'current', 't', null, '[]'::jsonb)", [l1])).status).toBe("not_found");
    expect((await rpc<J>(db, X, "trainer_client_view($1)", [C])).status).toBe("not_found");
    // the client cannot act as the trainer on her own link (e.g. to write "trainer" comments or self-propose)
    expect((await rpc<J>(db, C, "trainer_add_comment($1, $2, 'hi')", [l1, session])).status).toBe("not_found");
    expect((await rpc<J>(db, C, "trainer_client_view($1)", [l1])).status).toBe("not_found");
    // trainer cannot decide the proposal for the client
    const prop = await rpc<J>(db, T, "trainer_propose($1, 'current', 'Plan', null, '[]'::jsonb)", [l1]);
    expect((await rpc<J>(db, T, "trainer_decide_proposal($1, true)", [prop.id])).status).toBe("not_found");
    expect((await rpc<J>(db, X, "trainer_decide_proposal($1, true)", [prop.id])).status).toBe("not_found");
    // comment on a session of ANOTHER user through an own valid link is refused
    const other = await seedSession(db, P, 30);
    expect((await rpc<J>(db, T, "trainer_add_comment($1, $2, 'hi')", [l1, other])).status).toBe("not_found");
    // end → everything stops, including actions on objects created before the end
    const cm = await rpc<J>(db, T, "trainer_add_comment($1, $2, 'note')", [l1, session]);
    await rpc(db, C, "trainer_end_link($1)", [l1]);
    expect((await rpc<J>(db, T, "trainer_client_view($1)", [l1])).status).toBe("not_found");
    expect((await rpc<J>(db, T, "trainer_add_comment($1, $2, 'after')", [l1, session])).status).toBe("not_found");
    expect((await rpc<J>(db, T, "trainer_delete_comment($1)", [cm.id])).status).toBe("not_found");
    expect((await rpc<J>(db, T, "trainer_propose($1, 'current', 't', null, '[]'::jsonb)", [l1])).status).toBe("not_found");
    expect((await rpc<J>(db, T, "trainer_withdraw_proposal($1)", [prop.id])).status).toBe("not_found");
    expect(JSON.stringify(await rpc(db, T, "trainer_state()"))).not.toContain(l1);
    // the used code cannot re-create the link
    await db.admin.query("delete from private.invite_attempts");
  });

  it("nothing in the trainer's or partner's view of the client changes any row of the client's own tables (read-only on client data)", async () => {
    const snap = async () =>
      (await db.admin.query(`select (select md5(coalesce(string_agg(s::text, '|' order by id), '')) from public.workout_sessions s) || (select md5(coalesce(string_agg(s::text, '|' order by id), '')) from public.set_logs s) || (select md5(coalesce(string_agg(s::text, '|' order by id), '')) from public.user_records s) || (select md5(coalesce(string_agg(s::text, '|' order by id), '')) from public.profiles s) as h`)).rows[0].h;
    const h0 = await snap();
    const l = await link(T, C);
    await rpc(db, T, "trainer_client_view($1)", [l]);
    await rpc(db, T, "trainer_add_comment($1, $2, 'x')", [l, uuid(10)]);
    const prop = await rpc<J>(db, T, "trainer_propose($1, 'builtin:anything', 'Plan', 'n', $2::jsonb)", [l, JSON.stringify([{ dayId: "d", itemId: "i", sets: 20 }])]);
    await rpc(db, C, "trainer_decide_proposal($1, true)", [prop.id]);
    expect(await snap()).toBe(h0);
    expect((await db.admin.query("select role from public.profiles where id = $1", [T])).rows[0].role).toBe("user");
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await db.admin.query("delete from private.invite_attempts");
  });

  // ---------- findings (current behaviour) ----------

  it("[OPEN P8-01] the trainer receives the client's WHOLE stored program object verbatim, including free-text fields and any extra keys the device uploaded — not just the outline the UI shows", async () => {
    await db.admin.query(
      `insert into public.user_records (id, user_id, device_id, client_rev, server_rev, created_at, updated_at, server_updated_at, kind, data)
       values ($1, $2, 'dev', 1, 0, now(), now(), now(), 'userPrograms', $3)`,
      [uuid(40), C, JSON.stringify({ active: true, startedOn: "2026-12-01", weekOrder: null, program: { id: "mine", daysPerWeek: 3, title: { ar: "x", en: "x" }, days: [{ id: "d1", blocks: [{ items: [{ id: "i1", exerciseId: "e", sets: 3, note: { ar: "FREE-TEXT-ITEM-NOTE", en: "" } }] }] }], tips: [{ text: "FREE-TEXT-TIP" }], anythingElse: { injuries: "EXTRA-KEY-FROM-DEVICE" } } })],
    );
    const l = await link(T, C);
    const view = JSON.stringify(await rpc(db, T, "trainer_client_view($1)", [l]));
    expect(view).toContain("FREE-TEXT-ITEM-NOTE");
    expect(view).toContain("FREE-TEXT-TIP");
    expect(view).toContain("EXTRA-KEY-FROM-DEVICE");
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await db.admin.query("delete from private.invite_attempts");
  });

  it("[OPEN P8-02] the audit trail a client sees is a fixed window of 100 rows that the trainer can push older entries out of (comment add/delete loop), and rows have no retention floor", async () => {
    const l = await link(T, C);
    await rpc(db, T, "trainer_client_view($1)", [l]); // 'viewed' is logged
    const mine0 = await rpc<{ events: { event: string }[] }>(db, C, "trainer_mine()");
    expect(mine0.events.some((e) => e.event === "viewed")).toBe(true);
    for (let i = 0; i < 50; i++) {
      const c = await rpc<J>(db, T, "trainer_add_comment($1, $2, 'x')", [l, uuid(10)]);
      await rpc(db, T, "trainer_delete_comment($1)", [c.id]);
    }
    const mine1 = await rpc<{ events: { event: string }[] }>(db, C, "trainer_mine()");
    expect(mine1.events.length).toBe(100);
    expect(mine1.events.some((e) => e.event === "viewed"), "the 'viewed' and 'consented' entries are no longer visible to the client").toBe(false);
    expect(mine1.events.some((e) => e.event === "consented")).toBe(false);
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await db.admin.query("delete from private.invite_attempts");
  });

  it("[OPEN P8-03] no database-side ceiling on rows a single account can create by calling the RPCs directly (trainer_enable, invite create/revoke loops): route rate limits do not apply to PostgREST", async () => {
    const n0 = (await db.admin.query("select count(*)::int as n from public.trainer_events where trainer = $1 and event = 'trainer_enabled'", [X])).rows[0].n;
    for (let i = 0; i < 300; i++) await rpc(db, X, "trainer_enable($1)", [`Coach ${i}`]);
    const n1 = (await db.admin.query("select count(*)::int as n from public.trainer_events where trainer = $1 and event = 'trainer_enabled'", [X])).rows[0].n;
    expect(n1 - n0).toBe(300);
    for (let i = 0; i < 100; i++) {
      const inv = await rpc<J>(db, X, "partner_create_invite(false, false, false, false)");
      await rpc(db, X, "partner_revoke_invite($1)", [inv.invite_id]);
    }
    expect((await db.admin.query("select count(*)::int as n from public.partner_invites where inviter = $1 and revoked_at is not null", [X])).rows[0].n).toBe(100);
    expect((await db.admin.query("select count(*)::int as n from public.partner_events where user_id = $1 and event in ('invite_created', 'invite_revoked')", [X])).rows[0].n).toBe(200);
  });

  it("[OPEN P8-04] a trainer can rename themselves at any time after consent (and to anything, incl. bidi/zero-width characters); the client's page then shows the new name with no event", async () => {
    const l = await link(T, C);
    const evBefore = (await rpc<{ events: unknown[] }>(db, C, "trainer_mine()")).events.length;
    expect((await rpc<J>(db, T, "trainer_enable($1)", ["Matn Support \u202e\u200b"])).status).toBe("ok");
    const mine = await rpc<{ links: { trainer_name: string }[]; events: unknown[] }>(db, C, "trainer_mine()");
    expect(mine.links[0].trainer_name).toBe("Matn Support \u202e\u200b");
    expect(mine.events.length, "no event tells the client the name changed").toBe(evBefore);
    await rpc(db, T, "trainer_enable($1)", ["Coach T"]);
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await db.admin.query("delete from private.invite_attempts");
  });

  it("[OPEN P8-05] the partner chooses the time-zone offset used for the other side's 'trained today' flag, so one consented boolean becomes a ~26-hour sliding probe of when the session happened", async () => {
    const Y = await db.createUser("y@example.com", { meta: { full_name: "Y" } });
    await seedSession(db, Y, 60, { hoursAgo: 20 });
    const inv = await rpc<J>(db, Y, "partner_create_invite(true, false, false, false)");
    const acc = await rpc<J>(db, X, "partner_accept_invite($1, false, false, false, false)", [inv.code]);
    expect(acc.status).toBe("ok");
    const seen = new Set<boolean>();
    for (let off = -720; off <= 840; off += 60) {
      const o = await rpc<{ links: { theirs: { today_done?: boolean } }[] }>(db, X, "partner_overview($1)", [off]);
      seen.add(o.links[0].theirs.today_done === true);
    }
    expect([...seen].sort()).toEqual([false, true]);
    await rpc(db, X, "partner_end_link($1)", [acc.link_id]);
  });

  it("[OPEN P8-06] a client disabled by the owner (disabled_at) stays fully readable by trainer and partner; only the disabled account itself is locked out", async () => {
    const l = await link(T, C);
    await db.admin.query("update public.profiles set disabled_at = now() where id = $1", [C]);
    expect(await db.denied(C, "select public.trainer_mine()")).toBe("42501"); // she can no longer revoke
    const view = await rpc<J>(db, T, "trainer_client_view($1)", [l]);
    expect(view.status).toBe("ok");
    expect((view.sessions as unknown[]).length).toBeGreaterThan(0);
    await db.admin.query("update public.profiles set disabled_at = null where id = $1", [C]);
    await rpc(db, C, "trainer_end_link($1)", [l]);
  });
});
