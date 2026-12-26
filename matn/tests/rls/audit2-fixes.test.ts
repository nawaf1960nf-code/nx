import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, hasPg, type TestDb } from "./pg-helpers";
import { rpc, seedSession, uuid } from "./p8-helpers";

/**
 * إصلاحات المراجعة الأمنية الثانية (ترحيل 20261226000800_audit2.sql). إثباتات المراجع نفسها معكوسة في tests/rls/audit2؛
 * هنا ما يكمّلها: الحدود، الحالات الجانبية، وما أضافه الإصلاح من دوال.
 *   bash tests/rls/run.sh tests/rls/audit2-fixes.test.ts
 */

let db: TestDb;
let T: string; // مدرب
let C: string; // عميل
let P: string; // شريك
let X: string; // غريب

type J = Record<string, unknown>;
type Mine = { links: { link_id: string; trainer_name: string | null }[]; events: { event: string; at: string; by: string; link_id: string | null; details: J }[] };
type Overview = { links: { id: string; suspended: boolean; partner_name: string | null; theirs: { today_done?: boolean; streak?: number } }[]; events: { event: string }[] };

const code = async (uid: string | null, sql: string, params: unknown[] = []) => {
  try {
    await db.as(uid).query(sql, params);
    return "ok";
  } catch (e) {
    return (e as { code?: string }).code ?? "error";
  }
};
async function trainerLink(trainer: string, client: string): Promise<string> {
  const inv = await rpc<J>(db, trainer, "trainer_create_invite()");
  const acc = await rpc<J>(db, client, "trainer_accept_invite($1, false)", [inv.code]);
  expect(acc.status).toBe("ok");
  return acc.link_id as string;
}
async function partnerLink(inviter: string, other: string, shares = [true, true, false, false]): Promise<string> {
  const inv = await rpc<J>(db, inviter, "partner_create_invite($1, $2, $3, $4)", shares);
  const acc = await rpc<J>(db, other, "partner_accept_invite($1, false, false, false, false)", [inv.code]);
  expect(acc.status).toBe("ok");
  return acc.link_id as string;
}
const resetAttempts = () => db.admin.query("delete from private.invite_attempts; delete from private.p8_quota");
const program = (p: unknown) => JSON.stringify({ active: true, startedOn: "2026-12-01", weekOrder: null, program: p });
async function setProgram(user: string, n: number, data: string) {
  await db.admin.query("delete from public.user_records where user_id = $1 and kind = 'userPrograms'", [user]);
  await db.admin.query(
    `insert into public.user_records (id, user_id, device_id, client_rev, server_rev, created_at, updated_at, server_updated_at, kind, data)
     values ($1, $2, 'dev', 1, 0, now(), now(), now(), 'userPrograms', $3)`,
    [uuid(n), user, data],
  );
}

describe.skipIf(!hasPg)("audit2 fixes (migration 000800)", () => {
  beforeAll(async () => {
    db = await createTestDb("audit2fix");
    T = await db.createUser("t@example.com", { meta: { full_name: "Tariq Trainer" } });
    C = await db.createUser("c@example.com", { meta: { full_name: "Client Person", birth_date: "1995-03-04" } });
    P = await db.createUser("p@example.com", { meta: { full_name: "Partner Person" } });
    X = await db.createUser("x@example.com", { meta: { full_name: "Outsider" } });
    await rpc(db, T, "trainer_enable($1)", ["Coach T"]);
    await seedSession(db, C, 10, { pr: true });
  });
  afterAll(async () => {
    await db?.close();
  });

  it("catalog: every new function has a pinned search_path, new private helpers and tables are closed to clients, new public RPCs are SECURITY DEFINER and closed to anon", async () => {
    const { rows } = await db.admin.query<{ schema: string; name: string; secdef: boolean; cfg: string[] | null; anon: boolean; auth: boolean }>(`
      select n.nspname as schema, p.proname as name, p.prosecdef as secdef, p.proconfig as cfg,
             has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname = 'private' and p.proname in ('name_invisible_pattern','name_has_invisible','name_forbidden_pattern','name_has_forbidden','profile_rules','profile_birth_not_null','sync_ops_guard','sync_ops_gone','p8_quota_ok','user_offset','is_enabled',
               'partner_valid_invite','safe_date','outline_text','outline_localized','outline_item','program_outline','purge_dead_invites','active_program','trainer_link_client','partner_shared_view'))
         or (n.nspname = 'public' and p.proname in ('partner_peek_invite','trainer_disable'))`);
    expect(rows.length).toBe(23);
    for (const r of rows) {
      expect((r.cfg ?? []).some((c) => c === "search_path=" || c === 'search_path=""'), r.name).toBe(true);
      expect(r.anon, r.name).toBe(false);
      expect(r.auth, r.name).toBe(r.schema === "public");
      if (r.schema === "public") expect(r.secdef, r.name).toBe(true);
    }
    for (const t of ["sync_ops_usage", "p8_quota", "user_tz"]) {
      const rls = await db.admin.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where oid = ('private.' || $1)::regclass", [t]);
      expect(rls.rows[0].relrowsecurity, t).toBe(true);
      expect(await db.denied(C, `select * from private.${t}`)).toBe("42501");
      expect(await db.denied(null, `select * from private.${t}`)).toBe("42501");
    }
    expect(await db.denied(C, "select private.purge_dead_invites(30)")).toBe("42501");
  });

  it("AUD-11b: the name filter refuses every bidi / zero-width / separator control on update, strips them at sign-up, and still accepts ordinary Arabic and Latin names", async () => {
    const bad = ["\u200e", "\u200f", "\u061c", "\u200b", "\u200c", "\u200d", "\u2028", "\u2029", "\u202a", "\u202e", "\u2060", "\u2066", "\u2069", "\ufeff", "\u00ad", "\u3164", "\ufe0f", "\u0007", "\u0085", "<", ">"];
    for (const ch of bad) expect(await code(C, "update public.profiles set full_name = $2 where id = $1", [C, `Ad${ch}min`]), `U+${ch.codePointAt(0)?.toString(16)}`).toBe("23514");
    for (const ok of ["سارة القحطاني", "عبد الله", "Jean-Luc O'Neil", "محمّد بن سلمان", "李小龙"]) expect(await code(C, "update public.profiles set full_name = $2 where id = $1", [C, ok]), ok).toBe("ok");
    const S = await db.createUser("s@example.com", { meta: { full_name: "Ma\u200ftn \u202eSupport\u200b" } });
    expect((await db.admin.query("select full_name from public.profiles where id = $1", [S])).rows[0].full_name).toBe("Matn Support");
    // الاسم نفسه يراه الشريك والمدرب كاسم أول
    expect((await db.admin.query("select private.first_name($1) as n", [S])).rows[0].n).toBe("Matn");
    await db.admin.query("update public.profiles set full_name = 'Client Person' where id = $1", [C]);
  });

  it("AUD-11b: a birth date can be corrected but never cleared, and the 13-year rule still holds", async () => {
    expect(await code(C, "update public.profiles set birth_date = null where id = $1", [C])).toBe("23514");
    expect(await code(P, "update public.profiles set birth_date = null where id = $1", [P])).toBe("23514"); // فارغ أصلًا: لا يُقبل null صريح
    expect(await code(C, "update public.profiles set birth_date = '1994-02-03' where id = $1", [C])).toBe("ok");
    expect(await code(C, "update public.profiles set birth_date = (current_date - interval '5 years')::date where id = $1", [C])).toBe("23514");
    expect(await code(P, "update public.profiles set full_name = 'Partner Person' where id = $1", [P])).toBe("ok"); // تعديل لا يذكر العمود لا يتأثر
    expect((await db.admin.query("select birth_date::text as d from public.profiles where id = $1", [C])).rows[0].d).toBe("1994-02-03");
  });

  it("AUD-12b: sync_push still records its operations; the server stamps applied_at; deleting operations lowers the counter; at the ceiling sync_push answers 'quota' without losing the batch", async () => {
    const now = new Date().toISOString();
    const row = (n: number) => ({ id: uuid(n), device_id: "dev-1", client_rev: 1, created_at: now, updated_at: now, deleted_at: null, kind: "settings", data: { a: n } });
    const push = async (changes: unknown[]) => (await db.as(X).query<{ r: { status: string; error?: string }[] }>("select public.sync_push($1::jsonb) as r", [JSON.stringify(changes)])).rows[0].r;
    expect((await push([{ tbl: "user_records", base: null, row: row(701) }, { tbl: "user_records", base: null, row: row(702) }])).map((r) => r.status)).toEqual(["ok", "ok"]);
    const usage = async () => Number((await db.admin.query("select op_count from private.sync_ops_usage where user_id = $1", [X])).rows[0]?.op_count ?? 0);
    expect(await usage()).toBe(2);
    // إعادة نفس الدفعة لا تضيف عمليات
    expect((await push([{ tbl: "user_records", base: null, row: row(701) }])).map((r) => r.status)).toEqual(["ok"]);
    expect(await usage()).toBe(2);
    // تاريخ تطبيق مستقبلي من العميل لا يُقبل كما هو
    expect(await code(X, "insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev, applied_at) values ('set_logs', $1, 'd', 1, $2, 1, '2999-01-01')", [uuid(703), X])).toBe("ok");
    expect((await db.admin.query("select (applied_at <= now()) as ok from public.sync_ops where user_id = $1 and record_id = $2", [X, uuid(703)])).rows[0].ok).toBe(true);
    for (const [sql, params] of [
      ["insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) values ('profiles', $1, 'd', 1, $2, 1)", [uuid(704), X]],
      ["insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) values ('set_logs', $1, '', 1, $2, 1)", [uuid(704), X]],
      ["insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) values ('set_logs', $1, 'd', 0, $2, 1)", [uuid(704), X]],
      ["insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) values ('set_logs', $1, $3, 1, $2, 1)", [uuid(704), X, "d".repeat(65)]],
    ] as const) expect(await code(X, sql, [...params])).toBe("23514");
    expect(await code(X, "insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) values ('set_logs', $1, 'd', 1, $2, 1)", [uuid(705), C]), "not for another user").toBe("42501");
    expect(await usage()).toBe(3);
    await db.admin.query("delete from public.sync_ops where user_id = $1 and record_id = $2", [X, uuid(703)]);
    expect(await usage()).toBe(2);
    // عند السقف: السجل الجديد يُرفض بتصنيف quota (والسجل نفسه لا يُكتب)، وبقية الدفعة لا تسقط
    await db.admin.query("update private.sync_ops_usage set op_count = 1000000 where user_id = $1", [X]);
    const res = await push([{ tbl: "user_records", base: null, row: row(706) }]);
    expect(res[0]).toMatchObject({ status: "rejected", error: "quota" });
    expect((await db.admin.query("select count(*)::int as n from public.user_records where id = $1", [uuid(706)])).rows[0].n).toBe(0);
    await db.admin.query("update private.sync_ops_usage set op_count = 2 where user_id = $1", [X]);
    expect((await push([{ tbl: "user_records", base: null, row: row(706) }]))[0].status).toBe("ok");
  });

  it("P8-01: the outline keeps exactly the listed fields, and malformed stored programs give an empty or null outline instead of an error", async () => {
    const l = await trainerLink(T, C);
    await setProgram(C, 40, program({
      id: "mine", version: 9, daysPerWeek: 4, title: { ar: "برنامجي", en: "Mine", fr: "LEAK-LOCALE" }, summary: { ar: "LEAK-SUMMARY", en: "" }, tips: [{ text: "LEAK-TIP" }],
      days: [
        { id: "d1", name: { ar: "يوم", en: "Day" }, focus: "LEAK-FOCUS", blocks: [{ kind: "LEAK-BLOCK", items: [
          { id: "i1", exerciseId: "bench", sets: 3, target: { kind: "reps", min: 6, max: 8, perSide: "LEAK-SIDE" }, note: { ar: "LEAK-NOTE", en: "" }, name: { ar: "ضغط", en: "Bench", x: "LEAK-NAME" } },
          { id: "i2", exerciseId: "plank", sets: 2, target: { kind: "time", seconds: 4242 } },
          { id: "i3", exerciseId: "bad", sets: "3", target: { kind: "reps", min: 1, max: 2 } },
          { id: "i4", exerciseId: "bad2", sets: 3, target: { kind: "LEAK-KIND" } },
          "LEAK-STRING-ITEM",
        ] }, "LEAK-BLOCK-STRING"] },
        "LEAK-DAY-STRING",
        { name: { ar: "بلا معرّف", en: "LEAK-NO-ID" }, blocks: [] },
      ],
    }));
    const view = await rpc<{ status: string; program: { program: J; started_on: string; week_order: unknown } }>(db, T, "trainer_client_view($1)", [l]);
    expect(JSON.stringify(view)).not.toMatch(/LEAK|4242/);
    expect(view.program.program).toEqual({
      id: "mine", title: { ar: "برنامجي", en: "Mine" }, daysPerWeek: 4,
      days: [{ id: "d1", name: { ar: "يوم", en: "Day" }, blocks: [{ items: [
        { id: "i1", exerciseId: "bench", sets: 3, name: { ar: "ضغط", en: "Bench" }, target: { kind: "reps", min: 6, max: 8 } },
        { id: "i2", exerciseId: "plank", sets: 2, target: { kind: "time" } },
      ] }] }],
    });
    expect(view.program.started_on).toBe("2026-12-01");
    expect((await rpc<{ clients: { planned_per_week: number | null }[] }>(db, T, "trainer_state()")).clients[0].planned_per_week).toBe(4);

    for (const [i, bad] of [{ id: "x", days: "LEAK", title: 5, daysPerWeek: "LEAK" }, { id: "x", days: [1, null, [2]], title: null }, { days: [] }, "LEAK", null, [1, 2], { id: 7 }].entries()) {
      await setProgram(C, 41 + i, program(bad));
      const v = await rpc<{ status: string; program: { program: J | null } | null }>(db, T, "trainer_client_view($1)", [l]);
      expect(v.status, JSON.stringify(bad)).toBe("ok");
      expect(JSON.stringify(v)).not.toContain("LEAK");
      const p = v.program?.program ?? null;
      if (p !== null) expect(p).toEqual({ id: "x", title: { ar: "", en: "" }, daysPerWeek: null, days: [] });
    }
    // week_order ومفاتيح السجل نفسه: نصوص قصيرة أو null فقط
    await setProgram(C, 60, JSON.stringify({ active: true, startedOn: "2026-12-01", weekOrder: ["d1", null, { x: "LEAK-ORDER" }, 5], extra: "LEAK-RECORD", program: { id: "x", days: [] } }));
    const v = await rpc<{ program: { week_order: unknown } }>(db, T, "trainer_client_view($1)", [l]);
    expect(v.program.week_order).toEqual(["d1", null, null, null]);
    expect(JSON.stringify(v)).not.toContain("LEAK");
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await resetAttempts();
  });

  it("P8-02: 'viewed' entries have their own window, and the first and last view of every active link stay visible however old they are", async () => {
    const l = await trainerLink(T, C);
    const ins = (event: string, hoursAgo: number) =>
      db.admin.query("insert into public.trainer_events (link_id, trainer, client, actor, event, at) values ($1, $2, $3, $2, $4, now() - make_interval(hours => $5))", [l, T, C, event, hoursAgo]);
    // 400 اطلاعًا قديمًا + 300 حدث تعليق أحدث منها كلها
    await db.admin.query(
      "insert into public.trainer_events (link_id, trainer, client, actor, event, at) select $1, $2, $3, $2, 'viewed', now() - make_interval(hours => 1000 + g) from generate_series(1, 400) g", [l, T, C]);
    await ins("viewed", 5000); // أول اطلاع
    await db.admin.query(
      "insert into public.trainer_events (link_id, trainer, client, actor, event, at) select $1, $2, $3, $2, case when g % 2 = 0 then 'comment_added' else 'comment_deleted' end, now() - make_interval(mins => g) from generate_series(1, 300) g", [l, T, C]);
    const mine = await rpc<Mine>(db, C, "trainer_mine()");
    const of = (e: string) => mine.events.filter((x) => x.event === e && x.link_id === l);
    expect(of("comment_added").length + of("comment_deleted").length).toBe(60);
    expect(of("consented").length).toBe(1);
    expect(mine.events.filter((x) => x.event === "viewed").length).toBe(151); // أحدث 150 (عبر كل روابطها) + أول اطلاع على هذا الرابط
    const oldest = Math.min(...of("viewed").map((x) => Date.parse(x.at)));
    expect(Date.now() - oldest).toBeGreaterThan(4999 * 3600_000);
    // لا تكرار، والترتيب من الأحدث
    const ats = mine.events.map((x) => Date.parse(x.at));
    expect([...ats].sort((a, b) => b - a)).toEqual(ats);
    // المعرّفات الداخلية لا تخرج
    expect(JSON.stringify(mine.events)).not.toMatch(/"(comment|proposal|session)":/);
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await db.admin.query("delete from public.trainer_events where link_id = $1", [l]);
    await resetAttempts();
  });

  it("P8-03: daily ceilings apply inside the database (comments, proposals, invites, share and consent changes), and unchanged values log nothing", async () => {
    const l = await trainerLink(T, C);
    const hits = (user: string, action: string, n: number) =>
      db.admin.query("insert into private.p8_quota (user_id, action, hits) values ($1, $2, $3) on conflict (user_id, action) do update set hits = excluded.hits, window_start = now()", [user, action, n]);
    await hits(T, "trainer_comment", 199);
    expect((await rpc<J>(db, T, "trainer_add_comment($1, $2, 'a')", [l, uuid(10)])).status).toBe("ok");
    expect((await rpc<J>(db, T, "trainer_add_comment($1, $2, 'b')", [l, uuid(10)])).status).toBe("too_many");
    await hits(T, "trainer_proposal", 29);
    const adj = JSON.stringify([{ dayId: "d1", itemId: "i1", sets: 4 }]);
    const p1 = await rpc<J>(db, T, "trainer_propose($1, 'current', 'A', null, $2::jsonb)", [l, adj]);
    expect(p1.status).toBe("ok");
    await rpc(db, T, "trainer_withdraw_proposal($1)", [p1.id]);
    expect((await rpc<J>(db, T, "trainer_propose($1, 'current', 'B', null, $2::jsonb)", [l, adj])).status).toBe("too_many");
    await hits(T, "trainer_invite", 30);
    expect((await rpc<J>(db, T, "trainer_create_invite()")).status).toBe("too_many_invites");
    // نافذة انتهت (قبل أكثر من 24 ساعة) تبدأ من جديد
    await db.admin.query("update private.p8_quota set window_start = now() - interval '25 hours' where user_id = $1 and action = 'trainer_invite'", [T]);
    const inv = await rpc<J>(db, T, "trainer_create_invite()");
    expect(inv.status).toBe("ok");
    await rpc(db, T, "trainer_revoke_invite($1)", [inv.invite_id]);

    // قيمة لم تتغير: لا حدث ولا خصم من الحد
    const events = async () => (await db.admin.query("select count(*)::int as n from public.trainer_events where link_id = $1", [l])).rows[0].n as number;
    const e0 = await events();
    for (let i = 0; i < 5; i++) expect((await rpc<J>(db, C, "trainer_set_consent($1, false)", [l])).status).toBe("ok");
    expect(await events()).toBe(e0);
    await hits(C, "trainer_consent", 60);
    expect((await rpc<J>(db, C, "trainer_set_consent($1, true)", [l])).status).toBe("too_many");
    await hits(C, "trainer_consent", 0);
    expect((await rpc<J>(db, C, "trainer_set_consent($1, true)", [l])).status).toBe("ok");
    // سحب الموافقة لا يُرفض مهما بلغ الحد
    await hits(C, "trainer_consent", 999);
    expect((await rpc<J>(db, C, "trainer_set_consent($1, false)", [l])).status).toBe("ok");
    expect((await db.admin.query("select share_body_weight from public.trainer_links where id = $1", [l])).rows[0].share_body_weight).toBe(false);

    const pl = await partnerLink(C, P);
    const pe = async () => (await db.admin.query("select count(*)::int as n from public.partner_events where user_id = $1 and event = 'shares_changed'", [C])).rows[0].n as number;
    const s0 = await pe();
    for (let i = 0; i < 5; i++) expect((await rpc<J>(db, C, "partner_set_shares($1, true, true, false, false)", [pl])).status).toBe("ok");
    expect(await pe()).toBe(s0);
    await hits(C, "partner_shares", 60);
    expect((await rpc<J>(db, C, "partner_set_shares($1, true, true, true, false)", [pl])).status).toBe("too_many");
    await rpc(db, C, "partner_end_link($1)", [pl]);
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await resetAttempts();
  });

  it("P8-04: enabling again with the same name logs nothing; a rename reaches every linked client once, with old and new name; ended links get nothing", async () => {
    const l1 = await trainerLink(T, C);
    const l2 = await trainerLink(T, P);
    await rpc(db, P, "trainer_end_link($1)", [l2]);
    const count = async (client: string) => (await db.admin.query("select count(*)::int as n from public.trainer_events where client = $1 and event = 'trainer_renamed'", [client])).rows[0].n as number;
    const c0 = await count(C);
    expect((await rpc<J>(db, T, "trainer_enable($1)", ["Coach T"])).status).toBe("ok");
    expect((await rpc<J>(db, T, "trainer_enable($1)", ["  Coach T  "])).status).toBe("ok");
    expect(await count(C)).toBe(c0);
    expect((await rpc<J>(db, T, "trainer_enable($1)", ["Coach Tariq"])).status).toBe("ok");
    expect(await count(C)).toBe(c0 + 1);
    expect(await count(P)).toBe(0);
    const mine = await rpc<Mine>(db, C, "trainer_mine()");
    expect(mine.events[0]).toMatchObject({ event: "trainer_renamed", by: "trainer", link_id: l1, details: { from: "Coach T", to: "Coach Tariq" } });
    expect((await db.admin.query("select count(*)::int as n from public.trainer_events where trainer = $1 and event = 'trainer_enabled'", [T])).rows[0].n).toBe(1);
    for (const bad of ["A", "x".repeat(61), "Coach\u200fT", "Coach\u200eT", "Coach\u061cT", "Coach\u200bT", "Coach\u2028T", "Coach\u202eT", "Coach\u2066T", "Coach\ufeffT"]) expect((await rpc<J>(db, T, "trainer_enable($1)", [bad])).status, bad).toBe("invalid_name");
    await rpc(db, T, "trainer_enable($1)", ["Coach T"]);
    await rpc(db, C, "trainer_end_link($1)", [l1]);
    await resetAttempts();
  });

  it("P8-05: 'trained today' and the streak follow the data owner's own stored offset; the viewer's offset only describes the viewer", async () => {
    const O = await db.createUser("o@example.com", { meta: { full_name: "Owner Zone" } });
    const pl = await partnerLink(O, X, [true, true, false, false]);
    // جلسة قبل 5 ساعات. نختار لصاحبها إزاحتين: واحدة تجعل «الآن» و«قبل 5 ساعات» في نفس اليوم، وأخرى تجعلهما في يومين.
    await seedSession(db, O, 80, { hoursAgo: 5 });
    const utcMin = new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
    const sameDay = ((12 * 60 - utcMin + 2160) % 1440) - 720; // الوقت المحلي ≈ 12:00 → قبل 5 ساعات 07:00 نفس اليوم
    const splitDay = ((2 * 60 - utcMin + 2160) % 1440) - 720; // الوقت المحلي ≈ 02:00 → قبل 5 ساعات 21:00 أمس
    const theirs = async (viewerOffset: number) => (await rpc<Overview>(db, X, "partner_overview($1)", [viewerOffset])).links.find((x) => x.id === pl)!.theirs;

    await rpc(db, O, "partner_overview($1)", [sameDay]);
    for (const off of [-720, -300, 0, 180, 840]) expect(await theirs(off), `viewer ${off}`).toMatchObject({ today_done: true, streak: 1 });
    await rpc(db, O, "partner_overview($1)", [splitDay]);
    for (const off of [-720, -300, 0, 180, 840]) expect((await theirs(off)).today_done, `viewer ${off}`).toBe(false);
    // الإزاحة تُقصّ إلى المدى المعقول ولا تُسقط النداء
    await rpc(db, O, "partner_overview($1)", [999999]);
    expect((await db.admin.query("select offset_min from private.user_tz where user_id = $1", [O])).rows[0].offset_min).toBe(840);
    // بلا قيمة محفوظة: توقيت الرياض
    expect((await db.admin.query("select private.user_offset($1) as o", [uuid(999)])).rows[0].o).toBe(180);
    await rpc(db, X, "partner_end_link($1)", [pl]);
    await resetAttempts();
  });

  it("P8-06: while an account is disabled, its partner sees nothing of it and logs no view, its trainer can neither read nor comment nor propose, and its open invites stop working; all of it resumes on re-enable", async () => {
    const l = await trainerLink(T, C);
    const pl = await partnerLink(C, P, [true, true, true, true]);
    const pInv = await rpc<J>(db, C, "partner_create_invite(true, false, false, false)");
    const before = (await rpc<Overview>(db, P, "partner_overview(0)")).links[0];
    expect(before.suspended).toBe(false);
    expect(before.theirs.today_done).toBeDefined();
    await db.admin.query("delete from public.partner_events where user_id = $1 and event = 'viewed'", [C]);

    await db.admin.query("update public.profiles set disabled_at = now() where id = $1", [C]);
    const during = (await rpc<Overview>(db, P, "partner_overview(0)")).links[0];
    expect(during.suspended).toBe(true);
    expect(during.theirs).toEqual({});
    expect((await db.admin.query("select count(*)::int as n from public.partner_events where user_id = $1 and event = 'viewed'", [C])).rows[0].n).toBe(0);
    expect((await rpc<J>(db, T, "trainer_client_view($1)", [l])).status).toBe("not_found");
    expect((await rpc<J>(db, T, "trainer_add_comment($1, $2, 'x')", [l, uuid(10)])).status).toBe("not_found");
    expect((await rpc<J>(db, T, "trainer_propose($1, 'current', 'A', null, $2::jsonb)", [l, JSON.stringify([{ dayId: "d", itemId: "i", sets: 3 }])])).status).toBe("not_found");
    const st = await rpc<{ clients: unknown[]; suspended_clients: number }>(db, T, "trainer_state()");
    expect(st.clients).toEqual([]);
    expect(st.suspended_clients).toBe(1);
    expect((await rpc<J>(db, X, "partner_peek_invite($1)", [pInv.code])).status).toBe("invalid");
    expect((await rpc<J>(db, X, "partner_accept_invite($1, false, false, false, false)", [pInv.code])).status).toBe("invalid");
    // المدرب ما زال يقدر أن ينهي الرابط من جهته (الإنهاء ليس قراءة)
    await db.admin.query("update public.profiles set disabled_at = null where id = $1", [C]);
    expect((await rpc<J>(db, T, "trainer_client_view($1)", [l])).status).toBe("ok");
    expect((await rpc<Overview>(db, P, "partner_overview(0)")).links[0].theirs.today_done).toBeDefined();
    expect((await rpc<J>(db, X, "partner_peek_invite($1)", [pInv.code])).status).toBe("ok");
    await rpc(db, C, "partner_revoke_invite($1)", [pInv.invite_id]);
    await rpc(db, C, "partner_end_link($1)", [pl]);
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await resetAttempts();
  });

  it("I-1: partner_peek_invite shows only the inviter's first name and what they will share, does not consume the code, and counts as an attempt", async () => {
    const inv = await rpc<J>(db, C, "partner_create_invite(true, false, true, false)");
    expect(await rpc<J>(db, P, "partner_peek_invite($1)", [inv.code])).toEqual({ status: "ok", inviter_name: "Client", shares: { today: true, streak: false, summary: true, prs: false } });
    expect((await rpc<J>(db, C, "partner_peek_invite($1)", [inv.code])).status).toBe("invalid"); // دعوتي أنا
    expect((await rpc<J>(db, P, "partner_peek_invite($1)", ["ABCDEFGHJKLM"])).status).toBe("invalid");
    expect((await db.admin.query("select used_at from public.partner_invites where id = $1", [inv.invite_id])).rows[0].used_at).toBeNull();
    expect(await db.denied(null, `select public.partner_peek_invite('ABCDEFGHJKLM')`)).toBe("42501");
    await resetAttempts();
    const seen: string[] = [];
    for (let i = 0; i < 12; i++) seen.push((await rpc<J>(db, P, "partner_peek_invite($1)", ["ABCDEFGHJKLM"])).status as string);
    expect(seen.slice(0, 10).every((s) => s === "invalid")).toBe(true);
    expect(seen.slice(10)).toEqual(["throttled", "throttled"]);
    // والحد مشترك مع القبول: لا يُتجاوز بالتبديل بين الدالتين
    expect((await rpc<J>(db, P, "partner_accept_invite($1, false, false, false, false)", [inv.code])).status).toBe("throttled");
    await rpc(db, C, "partner_revoke_invite($1)", [inv.invite_id]);
    await resetAttempts();
  });

  it("I-2: the answer to a code never tells a valid code from a guessed one (already linked, inviter at the limit, own limit)", async () => {
    // مدرب: مرتبطان أصلًا
    const l = await trainerLink(T, C);
    const again = await rpc<J>(db, T, "trainer_create_invite()");
    expect((await rpc<J>(db, C, "trainer_accept_invite($1, false)", [again.code])).status).toBe("invalid");
    expect((await rpc<J>(db, C, "trainer_accept_invite($1, false)", ["ABCDEFGHJKLM"])).status).toBe("invalid");
    expect((await db.admin.query("select used_at from public.trainer_invites where id = $1", [again.invite_id])).rows[0].used_at).toBeNull();
    await rpc(db, T, "trainer_revoke_invite($1)", [again.invite_id]);
    // حد المنادي نفسه (10 شركاء): نفس الرد للرمز الصحيح والخاطئ، قبل النظر في الرمز
    const inv = await rpc<J>(db, C, "partner_create_invite(true, false, false, false)");
    const fillers: string[] = [];
    for (let i = 0; i < 10; i++) fillers.push(await db.createUser(`f${i}@example.com`, { meta: { full_name: `Filler ${i}` } }));
    for (const f of fillers) await db.admin.query("insert into public.partner_links (user_a, user_b) values ($1, $2)", [X, f]);
    expect((await rpc<J>(db, X, "partner_accept_invite($1, false, false, false, false)", [inv.code])).status).toBe("too_many_links");
    expect((await rpc<J>(db, X, "partner_accept_invite($1, false, false, false, false)", ["ABCDEFGHJKLM"])).status).toBe("too_many_links");
    await db.admin.query("delete from public.partner_links where user_a = $1", [X]);
    // صاحب الدعوة بلغ حدّه: الرمز الصحيح يرجع invalid مثل الخاطئ ولا يُستهلك
    for (const f of fillers) await db.admin.query("insert into public.partner_links (user_a, user_b) values ($1, $2)", [C, f]);
    expect((await rpc<J>(db, X, "partner_accept_invite($1, false, false, false, false)", [inv.code])).status).toBe("invalid");
    expect((await db.admin.query("select used_at from public.partner_invites where id = $1", [inv.invite_id])).rows[0].used_at).toBeNull();
    await db.admin.query("delete from public.partner_links where user_a = $1", [C]);
    expect((await rpc<J>(db, X, "partner_accept_invite($1, false, false, false, false)", [inv.code])).status).toBe("ok");
    await db.admin.query("update public.partner_links set ended_at = now() where ended_at is null");
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await resetAttempts();
  });

  it("I-6: trainer_disable ends every active link with an entry each client sees, wipes shared weights and invites, and the account can enable again later", async () => {
    const l = await trainerLink(T, C);
    await rpc(db, C, "trainer_set_consent($1, true)", [l]);
    await rpc(db, C, "trainer_share_weights($1, $2::jsonb)", [l, JSON.stringify([{ date: "2026-12-01", weight_g: 70000 }])]);
    const prop = await rpc<J>(db, T, "trainer_propose($1, 'current', 'A', null, $2::jsonb)", [l, JSON.stringify([{ dayId: "d", itemId: "i", sets: 3 }])]);
    await rpc(db, T, "trainer_create_invite()");
    expect((await rpc<J>(db, X, "trainer_disable()")).status).toBe("not_trainer");
    expect(await db.denied(null, "select public.trainer_disable()")).toBe("42501");

    expect(await rpc<J>(db, T, "trainer_disable()")).toEqual({ status: "ok", links_ended: 1 });
    expect(await rpc<J>(db, T, "trainer_state()")).toEqual({ is_trainer: false });
    expect((await db.admin.query("select count(*)::int as n from public.trainer_shared_weights where link_id = $1", [l])).rows[0].n).toBe(0);
    expect((await db.admin.query("select count(*)::int as n from public.trainer_invites where trainer = $1", [T])).rows[0].n).toBe(0);
    expect((await db.admin.query("select status from public.trainer_proposals where id = $1", [prop.id])).rows[0].status).toBe("withdrawn");
    const mine = await rpc<Mine>(db, C, "trainer_mine()");
    expect(mine.links).toEqual([]);
    expect(mine.events[0]).toMatchObject({ event: "link_ended", by: "trainer", link_id: l });
    expect((await rpc<J>(db, T, "trainer_client_view($1)", [l])).status).toBe("not_found");
    expect((await rpc<J>(db, T, "trainer_create_invite()")).status).toBe("not_trainer");
    // التفعيل من جديد لا يعيد أي رابط
    expect((await rpc<J>(db, T, "trainer_enable($1)", ["Coach T"])).status).toBe("ok");
    expect((await rpc<{ clients: unknown[] }>(db, T, "trainer_state()")).clients).toEqual([]);
    await resetAttempts();
  });

  it("I-7: a date that only looks like a date in trainer_share_weights is answered with 'invalid', not a database error, and nothing is replaced", async () => {
    const l = await trainerLink(T, C);
    await rpc(db, C, "trainer_set_consent($1, true)", [l]);
    const share = (rows: unknown) => rpc<J>(db, C, "trainer_share_weights($1, $2::jsonb)", [l, JSON.stringify(rows)]);
    expect((await share([{ date: "2026-12-01", weight_g: 70000 }])).status).toBe("ok");
    for (const bad of [[{ date: "2026-13-45", weight_g: 70000 }], [{ date: "2026-02-30", weight_g: 70000 }], [{ date: "2026-12-02", weight_g: 70000 }, { date: "0000-00-00", weight_g: 70000 }], [{ date: "2999-01-01", weight_g: 70000 }], [{ date: "2026-12-01", weight_g: 99999999 }], [7], "x"]) {
      expect((await share(bad)).status, JSON.stringify(bad)).toBe("invalid");
    }
    expect((await db.admin.query("select measured_on::text as d, weight_g from public.trainer_shared_weights where link_id = $1", [l])).rows).toEqual([{ d: "2026-12-01", weight_g: 70000 }]);
    await rpc(db, C, "trainer_end_link($1)", [l]);
    await resetAttempts();
  });

  it("dead invites and old quota windows are purged by the server job only, never younger than 7 days", async () => {
    const inv = await rpc<J>(db, C, "partner_create_invite(false, false, false, false)");
    await rpc(db, C, "partner_revoke_invite($1)", [inv.invite_id]);
    const live = await rpc<J>(db, C, "partner_create_invite(false, false, false, false)");
    await db.admin.query("update public.partner_invites set revoked_at = now() - interval '40 days', created_at = now() - interval '41 days', expires_at = now() - interval '40 days' where id = $1", [inv.invite_id]);
    const purge = async (days: number) => {
      await db.admin.query("begin");
      try {
        await db.admin.query("set local role service_role");
        const r = await db.admin.query<{ n: number }>("select private.purge_dead_invites($1) as n", [days]);
        await db.admin.query("commit");
        return r.rows[0].n;
      } catch (e) {
        await db.admin.query("rollback");
        return (e as { code?: string }).code ?? "error";
      }
    };
    expect(await purge(3)).toBe("22023");
    expect(await purge(30)).toBe(1);
    expect((await db.admin.query("select count(*)::int as n from public.partner_invites where id = $1", [live.invite_id])).rows[0].n).toBe(1);
    await rpc(db, C, "partner_revoke_invite($1)", [live.invite_id]);
  });
});
