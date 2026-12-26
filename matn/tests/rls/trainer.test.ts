import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, DENIED, hasPg, type TestDb } from "./pg-helpers";
import { expectNoSecrets, rpc, seedPrivate, seedProgram, seedSession, uuid } from "./p8-helpers";

/**
 * المدرب البشري (20261226000700_partner_trainer.sql):
 * لا يرى إلا من وافق، ولا يرى إلا ما وافق عليه، ويفقد الوصول فور الإلغاء، ولا يصير مالكًا ولا مشرفًا.
 */

let db: TestDb;
let T: string; // مدرب
let T2: string; // مدرب آخر
let CL: string; // عميلة وافقت
let X: string; // مستخدم لم يوافق
let OWNER: string;
let link: string;
let session: string;

type Status = { status: string; code?: string; link_id?: string; invite_id?: string; id?: string; trainer_name?: string; count?: number };
type ClientView = Record<string, unknown> & {
  status: string;
  sessions: (Record<string, unknown> & { id: string; sets: Record<string, unknown>[] })[];
  comments: { id: string; body: string }[];
  proposals: { id: string; status: string }[];
};
type State = { is_trainer: boolean; clients?: Record<string, unknown>[]; invites?: unknown[] };
type Mine = {
  links: { link_id: string; trainer_name: string; body_weight: boolean; comments: { body: string }[]; proposals: { id: string; status: string; adjustments: unknown[] }[] }[];
  events: { event: string; by: string }[];
};

const view = (uid: string, l = link) => rpc<ClientView>(db, uid, "trainer_client_view($1)", [l]);
const mine = (uid: string) => rpc<Mine>(db, uid, "trainer_mine()");
const state = (uid: string) => rpc<State>(db, uid, "trainer_state()");

describe.skipIf(!hasPg)("human trainer", () => {
  beforeAll(async () => {
    db = await createTestDb("trainer");
    await db.admin.query("insert into private.owner_emails (email) values ('owner@example.com')");
    T = await db.createUser("t@example.com", { meta: { full_name: "Tariq Coachfamily" } });
    T2 = await db.createUser("t2@example.com", { meta: { full_name: "Second Trainer" } });
    CL = await db.createUser("cl@example.com", { meta: { full_name: "Lama Clientfamily" } });
    X = await db.createUser("x@example.com", { meta: { full_name: "Xavier" } });
    OWNER = await db.createUser("owner@example.com", { meta: { full_name: "Owner" } });
    session = await seedSession(db, CL, 10, { hoursAgo: 2, pr: true });
    await seedSession(db, CL, 11, { hoursAgo: 50 });
    await seedSession(db, CL, 12, { hoursAgo: 3, status: "active", title: "In progress" });
    await seedPrivate(db, CL, 50);
    await seedProgram(db, CL, 60);
    await seedSession(db, X, 20, { hoursAgo: 2 });
    await seedPrivate(db, X, 70);
  });
  afterAll(async () => {
    await db?.close();
  });

  it("trainer mode is opt-in and gives no role: not owner, not staff, no admin functions", async () => {
    expect((await state(T)).is_trainer).toBe(false);
    expect((await rpc<Status>(db, T, "trainer_create_invite()")).status).toBe("not_trainer");
    expect((await rpc<Status>(db, T, "trainer_enable($1)", ["x"])).status).toBe("invalid_name");
    expect((await rpc<Status>(db, T, "trainer_enable($1)", ["الكابتن طارق"])).status).toBe("ok");
    expect((await rpc<Status>(db, T2, "trainer_enable($1)", ["Coach Two"])).status).toBe("ok");
    expect(await state(T)).toMatchObject({ is_trainer: true, clients: [], invites: [] });

    const role = await db.admin.query("select role from public.profiles where id = $1", [T]);
    expect(role.rows[0].role).toBe("user");
    const flags = await db.as(T).query<{ owner: boolean }>("select private.is_owner() as owner");
    expect(flags.rows[0].owner).toBe(false);
    // لا يستطيع رفع دوره، ولا قراءة سجل التدقيق العام، ولا دوال الإدارة.
    expect(await db.denied(T, "update public.profiles set role = 'owner' where id = $1", [T])).toBe(DENIED);
    expect((await db.as(T).query("select * from public.audit_log")).rows).toEqual([]);
    expect((await db.as(T).query("select id from public.profiles")).rows.map((r) => r.id)).toEqual([T]);
    expect(await db.denied(T, "select * from public.admin_list_accounts(10, 0)")).toBe(DENIED);
  });

  it("no partner/trainer function (public or private helper) reads body metrics, cycle logs, photos, or user records other than the active program", async () => {
    const { rows } = await db.admin.query<{ f: string; src: string }>(
      `select n.nspname || '.' || p.proname as f, p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where (n.nspname = 'public' and (p.proname like 'partner\\_%' or p.proname like 'trainer\\_%'))
          or (n.nspname = 'private' and p.proname in ('partner_shared_view', 'done_streak', 'first_name', 'active_program', 'planned_per_week', 'trainer_link_client', 'trainer_valid_invite', 'require_user', 'invite_attempt_ok',
                                                    'partner_valid_invite', 'program_outline', 'outline_item', 'is_enabled', 'user_offset', 'p8_quota_ok'))`,
    );
    expect(rows.length).toBe(39); // +2 عامة و+6 مساعدة (ترحيل 000800)
    for (const r of rows) {
      expect(r.src, r.f).not.toMatch(/body_metrics|cycle_logs|progress_photos|photo_shares|set_revisions|readiness|\b(w|w2|s|g)\.note\b|gym_id|machine_label|phone|birth_date|email/);
      if (/user_records/.test(r.src)) {
        expect(r.f).toBe("private.active_program");
        expect(r.src).toMatch(/r\.kind = 'userPrograms'/);
      }
    }
  });

  it("before consent the trainer sees nobody; a code only reveals the trainer's display name to the client", async () => {
    const inv = await rpc<Status>(db, T, "trainer_create_invite()");
    expect(inv.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/);
    const stored = await db.admin.query("select * from public.trainer_invites where id = $1", [inv.invite_id]);
    expect(JSON.stringify(stored.rows)).not.toContain(inv.code as string);

    const peek = await rpc<Status>(db, CL, "trainer_peek_invite($1)", [inv.code]);
    expect(peek).toEqual({ status: "ok", trainer_name: "الكابتن طارق" });
    // النظر لا يستهلك الرمز ولا ينشئ رابطًا.
    expect((await state(T)).clients).toEqual([]);
    expect((await rpc<Status>(db, T, "trainer_peek_invite($1)", [inv.code])).status).toBe("invalid"); // رمزه هو
    expect((await rpc<Status>(db, T, "trainer_accept_invite($1, true)", [inv.code])).status).toBe("invalid");

    const ok = await rpc<Status>(db, CL, "trainer_accept_invite($1, false)", [inv.code]);
    expect(ok.status).toBe("ok");
    link = ok.link_id as string;
    expect((await rpc<Status>(db, X, "trainer_accept_invite($1, false)", [inv.code])).status).toBe("invalid"); // مرة واحدة
    expect((await rpc<Status>(db, X, "trainer_peek_invite($1)", [inv.code])).status).toBe("invalid");
  });

  it("the trainer sees exactly the consented scope: program, logs, adherence, PRs. Never notes, readiness, body data or settings", async () => {
    const st = await state(T);
    expect(st.clients).toHaveLength(1);
    expect(st.clients?.[0]).toMatchObject({ name: "Lama", planned_per_week: 4, done_7d: 2, done_28d: 2, body_weight: false });
    expect(Object.keys(st.clients?.[0] ?? {}).sort()).toEqual(["body_weight", "done_28d", "done_7d", "last_activity", "link_id", "name", "planned_per_week", "since"]);
    expectNoSecrets(st, ["Clientfamily"]);

    const v = await view(T);
    expect(v.status).toBe("ok");
    expect(Object.keys(v).sort()).toEqual(["body_weight_shared", "comments", "link_id", "name", "planned_per_week", "program", "proposals", "prs", "sessions", "status", "weekly_done"]);
    expect(v).not.toHaveProperty("body_weights");
    expect(v.sessions.map((s) => s.title)).toEqual(["Push day", "Push day"]); // الجلسة الجارية لا تُعرض
    expect(Object.keys(v.sessions[0]).sort()).toEqual(["day_id", "ended_at", "id", "program_id", "sets", "started_at", "status", "title", "week_index"]);
    expect(Object.keys(v.sessions[0].sets[0]).sort()).toEqual(["distance_m", "duration_sec", "exercise_id", "is_pr", "kind", "load_type", "reps", "rir", "set_index", "weight_g"]);
    expect(v.sessions[0].sets).toHaveLength(3);
    expect((v.program as { program: { id: string } }).program.id).toBe("ppl");
    expect((v.prs as unknown[]).length).toBe(1);
    expect(v.weekly_done).toEqual([{ weeks_ago: 0, done: 2 }, { weeks_ago: 1, done: 0 }, { weeks_ago: 2, done: 0 }, { weeks_ago: 3, done: 0 }]);
    expectNoSecrets(v, ["Clientfamily", "gym_id", "note"]);
  });

  it("the trainer cannot reach a user who did not consent, by any id", async () => {
    // لا رابط مع X: لا يظهر في القائمة، ولا يُفتح بأي معرّف (رابط، مستخدم، جلسة).
    expect(JSON.stringify(await state(T))).not.toContain("Xavier");
    for (const id of [X, uuid(20), uuid(999), CL]) expect((await view(T, id)).status).toBe("not_found");
    expect((await rpc<Status>(db, T, "trainer_add_comment($1, $2, $3)", [link, uuid(20), "hi"])).status).toBe("not_found"); // جلسة X عبر رابط CL
    // القراءة المباشرة للجداول تبقى بصلاحيات الصف: لا صف لغير صاحبه.
    expect((await db.as(T).query("select id from public.workout_sessions")).rows).toEqual([]);
    expect((await db.as(T).query("select id from public.set_logs")).rows).toEqual([]);
    expect((await db.as(T).query("select id from public.body_metrics")).rows).toEqual([]);
    expect((await db.as(T).query("select id from public.cycle_logs")).rows).toEqual([]);
    expect((await db.as(T).query("select id from public.user_records")).rows).toEqual([]);
    // مدرب آخر لا يرى عميلة غيره، وكذلك المالك.
    for (const uid of [T2, OWNER, X]) {
      expect((await view(uid)).status).toBe("not_found");
      expect((await rpc<Status>(db, uid, "trainer_add_comment($1, $2, $3)", [link, session, "hi"])).status).toBe("not_found");
      expect((await rpc<Status>(db, uid, "trainer_propose($1, 'current', 't', null, '[]'::jsonb)", [link])).status).toBe("not_found");
      expect((await rpc<Status>(db, uid, "trainer_end_link($1)", [link])).status).toBe("not_found");
      expect((await rpc<Status>(db, uid, "trainer_set_consent($1, true)", [link])).status).toBe("not_found");
    }
    expect((await state(OWNER)).is_trainer).toBe(false);
    expect((await mine(OWNER)).links).toEqual([]);
  });

  it("body weight is visible only while the client's toggle is on, and only what her device chose to send", async () => {
    const rows = JSON.stringify([{ date: "2026-12-20", weight_g: 64200 }, { date: "2026-12-24", weight_g: 63900 }]);
    // المشاركة مغلقة: لا تُقبل أوزان، والمدرب لا يستطيع تشغيلها.
    expect((await rpc<Status>(db, CL, "trainer_share_weights($1, $2::jsonb)", [link, rows])).status).toBe("not_found");
    expect((await rpc<Status>(db, T, "trainer_set_consent($1, true)", [link])).status).toBe("not_found");
    expect((await rpc<Status>(db, T, "trainer_share_weights($1, $2::jsonb)", [link, rows])).status).toBe("not_found");

    expect((await rpc<Status>(db, CL, "trainer_set_consent($1, true)", [link])).status).toBe("ok");
    expect((await rpc<Status>(db, CL, "trainer_share_weights($1, $2::jsonb)", [link, rows])).count).toBe(2);
    expect((await view(T)).body_weights).toEqual([{ date: "2026-12-24", weight_g: 63900 }, { date: "2026-12-20", weight_g: 64200 }]);
    // مدخلات فاسدة تُرفض كلها ولا تغيّر شيئًا.
    for (const bad of ['[{"date":"2026-12-20","weight_g":5}]', '[{"date":"x","weight_g":64000}]', '{"date":"2026-12-20"}', '[{"date":"2026-12-20","weight_g":"64000; drop"}]']) {
      expect((await rpc<Status>(db, CL, "trainer_share_weights($1, $2::jsonb)", [link, bad])).status).toBe("invalid");
    }
    expect((await view(T)).body_weights).toHaveLength(2);

    // الإغلاق: تُمسح من السيرفر فورًا.
    expect((await rpc<Status>(db, CL, "trainer_set_consent($1, false)", [link])).status).toBe("ok");
    expect(await view(T)).not.toHaveProperty("body_weights");
    expect((await db.admin.query("select count(*) from public.trainer_shared_weights")).rows[0].count).toBe("0");
  });

  it("comments: only on the client's own sessions, only by the linked trainer, visible to the client", async () => {
    const c = await rpc<Status>(db, T, "trainer_add_comment($1, $2, $3)", [link, session, "  ثبّتي الكتف في آخر مجموعة  "]);
    expect(c.status).toBe("ok");
    expect((await rpc<Status>(db, T, "trainer_add_comment($1, $2, $3)", [link, session, "   "])).status).toBe("invalid");
    expect((await rpc<Status>(db, T, "trainer_add_comment($1, $2, $3)", [link, session, "x".repeat(1001)])).status).toBe("invalid");
    expect((await rpc<Status>(db, CL, "trainer_add_comment($1, $2, $3)", [link, session, "أنا العميلة"])).status).toBe("not_found");
    expect((await mine(CL)).links[0].comments.map((x) => x.body)).toEqual(["ثبّتي الكتف في آخر مجموعة"]);
    expect((await rpc<Status>(db, T2, "trainer_delete_comment($1)", [c.id])).status).toBe("not_found");
    expect((await rpc<Status>(db, CL, "trainer_delete_comment($1)", [c.id])).status).toBe("not_found");
  });

  it("a program proposal never touches the client's data; only the client decides", async () => {
    const before = await db.admin.query("select id, data, server_rev from public.user_records where user_id = $1 order by id", [CL]);
    const adj = JSON.stringify([{ dayId: "day-a", itemId: "bench", sets: 4, repsMin: 6, repsMax: 8 }]);
    const p = await rpc<Status>(db, T, "trainer_propose($1, 'current', $2, $3, $4::jsonb)", [link, "أسبوع أثقل", "زدنا مجموعة", adj]);
    expect(p.status).toBe("ok");
    // مدخلات غير صالحة.
    for (const bad of [
      '[{"dayId":"d","itemId":"i","sets":0}]', '[{"dayId":"d","itemId":"i","sets":4,"repsMin":9,"repsMax":8}]', '[{"dayId":"d","itemId":"i","sets":4,"repsMin":5}]',
      '[{"dayId":"d","itemId":"i","sets":4,"program":{"evil":true}}]', '{"a":1}', '[{"dayId":1,"itemId":"i","sets":4}]',
    ]) {
      expect((await rpc<Status>(db, T, "trainer_propose($1, 'current', 't', null, $2::jsonb)", [link, bad])).status, bad).toBe("invalid");
    }
    expect((await rpc<Status>(db, T, "trainer_propose($1, 'builtin:../../x', 't', null, '[]'::jsonb)", [link])).status).toBe("invalid");

    // المدرب لا يستطيع قبول اقتراحه.
    expect((await rpc<Status>(db, T, "trainer_decide_proposal($1, true)", [p.id])).status).toBe("not_found");
    expect((await rpc<Status>(db, X, "trainer_decide_proposal($1, true)", [p.id])).status).toBe("not_found");
    const pending = (await mine(CL)).links[0].proposals;
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ status: "pending", adjustments: [{ dayId: "day-a", itemId: "bench", sets: 4, repsMin: 6, repsMax: 8 }] });

    expect((await rpc<Status>(db, CL, "trainer_decide_proposal($1, true)", [p.id])).status).toBe("ok");
    expect((await rpc<Status>(db, CL, "trainer_decide_proposal($1, false)", [p.id])).status).toBe("not_found"); // قرار واحد
    expect((await rpc<Status>(db, T, "trainer_withdraw_proposal($1)", [p.id])).status).toBe("not_found");
    expect((await view(T)).proposals[0]).toMatchObject({ id: p.id, status: "accepted" });
    // بيانات العميلة على السيرفر لم يلمسها شيء: برنامجها يغيّره جهازها فقط.
    const after = await db.admin.query("select id, data, server_rev from public.user_records where user_id = $1 order by id", [CL]);
    expect(after.rows).toEqual(before.rows);

    // حد الاقتراحات المعلّقة.
    for (let i = 0; i < 3; i++) expect((await rpc<Status>(db, T, "trainer_propose($1, 'builtin:ppl-6', $2, null, '[]'::jsonb)", [link, `p${i}`])).status).toBe("ok");
    expect((await rpc<Status>(db, T, "trainer_propose($1, 'current', 'p', null, '[]'::jsonb)", [link])).status).toBe("too_many");
    const open = (await view(T)).proposals.filter((x) => x.status === "pending");
    expect((await rpc<Status>(db, T, "trainer_withdraw_proposal($1)", [open[0].id])).status).toBe("ok");
    expect((await rpc<Status>(db, CL, "trainer_decide_proposal($1, false)", [open[1].id])).status).toBe("ok");
  });

  it("everything is audited for the client, including each time the trainer looked", async () => {
    const m = await mine(CL);
    const events = m.events.map((e) => e.event);
    expect(events).toEqual(expect.arrayContaining(["consented", "consent_changed", "weights_shared", "viewed", "comment_added", "proposal_created", "proposal_accepted", "proposal_declined", "proposal_withdrawn"]));
    expect(events.filter((e) => e === "viewed")).toHaveLength(1);
    expect(m.events.find((e) => e.event === "viewed")?.by).toBe("trainer");
    expect(m.events.find((e) => e.event === "consented")?.by).toBe("me");
    // غير الطرفين لا يرى السجل.
    expect((await mine(X)).events).toEqual([]);
    expect((await mine(T)).events).toEqual([]); // المدرب ليس «عميلًا» في هذا الرابط
  });

  it("revocation by the client takes effect immediately and wipes shared weights and open proposals", async () => {
    await rpc(db, CL, "trainer_set_consent($1, true)", [link]);
    await rpc(db, CL, "trainer_share_weights($1, $2::jsonb)", [link, JSON.stringify([{ date: "2026-12-25", weight_g: 63800 }])]);
    expect((await view(T)).status).toBe("ok");

    expect((await rpc<Status>(db, CL, "trainer_end_link($1)", [link])).status).toBe("ok");
    expect((await view(T)).status).toBe("not_found");
    expect((await state(T)).clients).toEqual([]);
    expect((await rpc<Status>(db, T, "trainer_add_comment($1, $2, $3)", [link, session, "بعد الإلغاء"])).status).toBe("not_found");
    expect((await rpc<Status>(db, T, "trainer_propose($1, 'current', 't', null, '[]'::jsonb)", [link])).status).toBe("not_found");
    expect((await rpc<Status>(db, T, "trainer_end_link($1)", [link])).status).toBe("not_found");
    expect((await db.admin.query("select count(*) from public.trainer_shared_weights")).rows[0].count).toBe("0");
    expect((await db.admin.query("select count(*) from public.trainer_proposals where link_id = $1 and status = 'pending'", [link])).rows[0].count).toBe("0");
    expect((await mine(CL)).links).toEqual([]);
    expect((await mine(CL)).events[0]).toMatchObject({ event: "link_ended", by: "me" });
  });

  it("revoked/expired trainer invites are refused; the trainer can also end a link; a client can hold at most 3 trainers", async () => {
    const a = await rpc<Status>(db, T, "trainer_create_invite()");
    expect((await rpc<Status>(db, T2, "trainer_revoke_invite($1)", [a.invite_id])).status).toBe("not_found");
    expect((await rpc<Status>(db, T, "trainer_revoke_invite($1)", [a.invite_id])).status).toBe("ok");
    expect((await rpc<Status>(db, CL, "trainer_accept_invite($1, false)", [a.code])).status).toBe("invalid");
    const b = await rpc<Status>(db, T, "trainer_create_invite()");
    await db.admin.query("update public.trainer_invites set expires_at = now() - interval '1 second' where id = $1", [b.invite_id]);
    expect((await rpc<Status>(db, CL, "trainer_peek_invite($1)", [b.code])).status).toBe("invalid");

    const c = await rpc<Status>(db, T, "trainer_create_invite()");
    const again = await rpc<Status>(db, CL, "trainer_accept_invite($1, true)", [c.code]);
    expect(again.status).toBe("ok");
    expect((await view(T, again.link_id)).status).toBe("ok");
    expect((await rpc<Status>(db, T, "trainer_end_link($1)", [again.link_id])).status).toBe("ok");
    expect((await view(T, again.link_id)).status).toBe("not_found");
    expect((await mine(CL)).events[0]).toMatchObject({ event: "link_ended", by: "trainer" });

    await db.admin.query("delete from private.invite_attempts");
    for (const [i, email] of ["t3@example.com", "t4@example.com", "t5@example.com", "t6@example.com"].entries()) {
      const t = await db.createUser(email, { meta: { full_name: `Trainer ${i}` } });
      await rpc(db, t, "trainer_enable($1)", [`Trainer ${i}`]);
      const inv = await rpc<Status>(db, t, "trainer_create_invite()");
      expect((await rpc<Status>(db, CL, "trainer_accept_invite($1, false)", [inv.code])).status).toBe(i < 3 ? "ok" : "too_many_links");
    }
  });

  it("a disabled trainer loses access at once; deleting the client removes every trace", async () => {
    await db.admin.query("delete from private.invite_attempts");
    const inv = await rpc<Status>(db, T2, "trainer_create_invite()");
    const l = await rpc<Status>(db, X, "trainer_accept_invite($1, false)", [inv.code]);
    expect((await view(T2, l.link_id)).status).toBe("ok");
    await db.admin.query("update public.profiles set disabled_at = now() where id = $1", [T2]);
    expect(await db.denied(T2, "select public.trainer_client_view($1)", [l.link_id])).toBe(DENIED);
    expect(await db.denied(T2, "select public.trainer_state()")).toBe(DENIED);
    await db.admin.query("update public.profiles set disabled_at = null where id = $1", [T2]);

    await db.admin.query("delete from auth.users where id = $1", [X]);
    expect((await view(T2, l.link_id)).status).toBe("not_found");
    const left = await db.admin.query("select (select count(*) from public.trainer_links where client = $1) as links, (select count(*) from public.trainer_events where client = $1) as events", [X]);
    expect(left.rows[0]).toEqual({ links: "0", events: "0" });
  });
});
