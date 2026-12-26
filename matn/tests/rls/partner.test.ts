import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, DENIED, hasPg, type TestDb } from "./pg-helpers";
import { expectNoSecrets, P8_TABLES, rpc, seedPrivate, seedSession, uuid } from "./p8-helpers";

/**
 * شريك التمرين (20261226000700_partner_trainer.sql):
 * الشريك لا يرى إلا الحقول التي فعّلها صاحبها، والإنهاء فوري، والرمز يصلح مرة واحدة.
 */

let db: TestDb;
let A: string;
let B: string;
let C: string;
let OWNER: string;

type Status = { status: string; code?: string; link_id?: string; invite_id?: string };
type Overview = {
  invites: { id: string }[];
  links: { id: string; partner_name: string | null; mine: Record<string, boolean>; theirs: Record<string, unknown> }[];
  events: { event: string; link_id: string | null; details: Record<string, unknown> }[];
};

const invite = (uid: string, flags: boolean[] = [true, false, false, false]) => rpc<Status>(db, uid, "partner_create_invite($1, $2, $3, $4)", flags);
const accept = (uid: string, code: string, flags: boolean[] = [false, false, false, false]) => rpc<Status>(db, uid, "partner_accept_invite($1, $2, $3, $4, $5)", [code, ...flags]);
const overview = (uid: string) => rpc<Overview>(db, uid, "partner_overview($1)", [0]);

describe.skipIf(!hasPg)("partner sharing", () => {
  beforeAll(async () => {
    db = await createTestDb("partner");
    await db.admin.query("insert into private.owner_emails (email) values ('owner@example.com')");
    A = await db.createUser("a@example.com", { meta: { full_name: "Alia Secretfamily" } });
    B = await db.createUser("b@example.com", { meta: { full_name: "Badr Otherfamily" } });
    C = await db.createUser("c@example.com", { meta: { full_name: "Chadi" } });
    OWNER = await db.createUser("owner@example.com", { meta: { full_name: "Owner" } });
    await seedSession(db, A, 10, { hoursAgo: 1, pr: true });
    await seedSession(db, A, 11, { hoursAgo: 25 });
    await seedSession(db, A, 12, { hoursAgo: 49 });
    await seedSession(db, A, 13, { hoursAgo: 24 * 5 }); // فجوة: لا تدخل في السلسلة
    await seedPrivate(db, A, 50);
    await seedSession(db, B, 20, { hoursAgo: 30 });
  });
  afterAll(async () => {
    await db?.close();
  });

  it("no direct table access for anyone: every table has RLS on and no grants", async () => {
    const { rows } = await db.admin.query("select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname = any($1)", [P8_TABLES]);
    expect(rows).toHaveLength(P8_TABLES.length);
    expect(rows.every((r) => r.relrowsecurity === true)).toBe(true);
    for (const t of P8_TABLES) {
      for (const uid of [A, OWNER, null]) {
        expect(await db.denied(uid, `select * from public.${t}`), t).toBe(DENIED);
        expect(await db.denied(uid, `delete from public.${t}`), t).toBe(DENIED);
      }
    }
    expect(await db.denied(A, "insert into public.partner_links (user_a, user_b) values ($1, $2)", [A, B])).toBe(DENIED);
    expect(await db.denied(A, "update public.partner_shares set share_prs = true")).toBe(DENIED);
  });

  it("every function is SECURITY DEFINER with an empty search_path and is not callable by anon", async () => {
    const { rows } = await db.admin.query<{ proname: string; prosecdef: boolean; proconfig: string[] | null; anon: boolean; auth: boolean }>(
      `select p.proname, p.prosecdef, p.proconfig,
              has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth
       from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'partner\\_%' or p.proname like 'trainer\\_%')`,
    );
    expect(rows.length).toBe(24); // +partner_peek_invite و trainer_disable (ترحيل 000800)
    for (const r of rows) {
      expect(r.prosecdef, r.proname).toBe(true);
      expect(r.proconfig, r.proname).toContain('search_path=""');
      expect(r.anon, r.proname).toBe(false);
      expect(r.auth, r.proname).toBe(true);
    }
    expect(await db.denied(null, "select public.partner_overview(0)")).toBe(DENIED);
    expect(await db.denied(null, "select public.partner_accept_invite('ABCDEFGHJKLM', true, true, true, true)")).toBe(DENIED);
    // الدوال الخاصة لا تُنادى من العميل.
    expect(await db.denied(A, "select private.partner_shared_view($1, $2, 0)", [B, uuid(1)])).toBe(DENIED);
    expect(await db.denied(A, "select private.done_streak($1, 0)", [B])).toBe(DENIED);
    expect(await db.denied(A, "select private.first_name($1)", [B])).toBe(DENIED);
  });

  it("invite code: 12 chars, only its hash is stored, single-use, not usable by its creator", async () => {
    const inv = await invite(A, [true, false, false, false]);
    expect(inv.status).toBe("ok");
    expect(inv.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/);
    const stored = await db.admin.query("select code_hash, expires_at from public.partner_invites where id = $1", [inv.invite_id]);
    expect(stored.rows[0].code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored.rows)).not.toContain(inv.code as string);
    const ttl = new Date(stored.rows[0].expires_at).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(23.9 * 3600_000);
    expect(ttl).toBeLessThanOrEqual(24 * 3600_000);

    expect((await accept(A, inv.code as string)).status).toBe("invalid"); // دعوتي أنا
    expect((await accept(B, "ZZZZZZZZZZZZ")).status).toBe("invalid");
    // يُقبل بشرطات وحروف صغيرة (كما يكتبه الناس).
    const code = inv.code as string;
    const ok = await accept(B, `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`.toLowerCase());
    expect(ok.status).toBe("ok");
    expect((await accept(C, code)).status).toBe("invalid"); // استُعمل
    expect((await accept(B, code)).status).toBe("invalid");
  });

  it("the partner sees ONLY the enabled fields; everything else is absent from the response", async () => {
    // A فعّلت «تمرّنت اليوم» فقط. B لم يفعّل شيئًا.
    const b = await overview(B);
    expect(b.links).toHaveLength(1);
    expect(b.links[0].partner_name).toBe("Alia"); // الاسم الأول فقط
    expect(Object.keys(b.links[0].theirs).sort()).toEqual(["shares", "today_done"]);
    expect(b.links[0].theirs.today_done).toBe(true);
    expectNoSecrets(b, ["Secretfamily", "80000", "barbell"]);

    const a = await overview(A);
    expect(Object.keys(a.links[0].theirs)).toEqual(["shares"]); // B لا يشارك شيئًا
    expectNoSecrets(a, ["Otherfamily"]);

    // A تفعّل الكل: يظهر الملخص بلا أوزان ولا ملاحظات، والأرقام القياسية (اختيارية) بوزنها.
    const link = a.links[0].id;
    expect((await rpc<Status>(db, A, "partner_set_shares($1, true, true, true, true)", [link])).status).toBe("ok");
    const full = (await overview(B)).links[0].theirs as { streak: number; summary: Record<string, unknown>; prs: Record<string, unknown>[] };
    expect(Object.keys(full).sort()).toEqual(["prs", "shares", "streak", "summary", "today_done"]);
    expect(full.streak).toBe(3); // اليوم + أمس + قبله؛ جلسة قبل 5 أيام خارج السلسلة
    expect(Object.keys(full.summary).sort()).toEqual(["duration_min", "exercises", "sets", "started_at", "title"]);
    expect(full.summary).toMatchObject({ title: "Push day", duration_min: 45, exercises: 2, sets: 3 });
    expect(full.prs).toHaveLength(1);
    expect(Object.keys(full.prs[0]).sort()).toEqual(["exercise_id", "performed_at", "reps", "weight_g"]);
    expectNoSecrets(full, ["Secretfamily"]);

    // بدون الأرقام القياسية: لا وزن إطلاقًا في الرد.
    await rpc(db, A, "partner_set_shares($1, true, true, true, false)", [link]);
    const noPrs = (await overview(B)).links[0].theirs;
    expect(noPrs).not.toHaveProperty("prs");
    expect(JSON.stringify(noPrs)).not.toMatch(/weight|80000|82500/);
  });

  it("only the owner of the data can change what is shared, and only on an active link they belong to", async () => {
    const link = (await overview(A)).links[0].id;
    // B يغيّر مشاركته هو فقط: مشاركة A لا تتأثر.
    await rpc(db, B, "partner_set_shares($1, false, true, false, false)", [link]);
    const rows = await db.admin.query("select owner, share_today, share_streak, share_summary, share_prs from public.partner_shares where link_id = $1 order by owner", [link]);
    const byOwner = Object.fromEntries(rows.rows.map((r) => [r.owner, r]));
    expect(byOwner[A]).toMatchObject({ share_today: true, share_streak: true, share_summary: true, share_prs: false });
    expect(byOwner[B]).toMatchObject({ share_today: false, share_streak: true, share_summary: false, share_prs: false });
    // طرف ثالث والمالك: لا شيء.
    for (const uid of [C, OWNER]) {
      expect((await rpc<Status>(db, uid, "partner_set_shares($1, true, true, true, true)", [link])).status).toBe("not_found");
      expect((await rpc<Status>(db, uid, "partner_end_link($1)", [link])).status).toBe("not_found");
      expect((await overview(uid)).links).toEqual([]);
      expect((await overview(uid)).events).toEqual([]);
    }
  });

  it("everything is logged for the owner of the data, including that the partner looked", async () => {
    const a = await overview(A);
    const events = a.events.map((e) => e.event);
    expect(events).toEqual(expect.arrayContaining(["invite_created", "link_started", "shares_changed", "viewed"]));
    expect(events.filter((e) => e === "viewed")).toHaveLength(1); // مرة في الساعة لكل رابط
    // سجل B لا يحتوي أحداث A.
    const b = await overview(B);
    expect(b.events.some((e) => e.event === "invite_created")).toBe(false);
    expectNoSecrets(a.events);
  });

  it("ending the link takes effect immediately, for either side, and the code cannot be reused", async () => {
    const link = (await overview(B)).links[0].id;
    expect((await rpc<Status>(db, B, "partner_end_link($1)", [link])).status).toBe("ok");
    expect((await overview(B)).links).toEqual([]);
    expect((await overview(A)).links).toEqual([]);
    expect((await rpc<Status>(db, A, "partner_set_shares($1, true, true, true, true)", [link])).status).toBe("not_found");
    expect((await rpc<Status>(db, A, "partner_end_link($1)", [link])).status).toBe("not_found");
    const shares = await db.admin.query("select bool_or(share_today or share_streak or share_summary or share_prs) as any from public.partner_shares where link_id = $1", [link]);
    expect(shares.rows[0].any).toBe(false);
    const a = await overview(A);
    expect(a.events[0]).toMatchObject({ event: "link_ended", details: { by_me: false } });
    expect((await overview(B)).events[0]).toMatchObject({ event: "link_ended", details: { by_me: true } });
  });

  it("revoked and expired invites are refused with the same answer as a wrong code", async () => {
    const one = await invite(A);
    expect((await rpc<Status>(db, B, "partner_revoke_invite($1)", [one.invite_id])).status).toBe("not_found"); // ليست دعوته
    expect((await rpc<Status>(db, A, "partner_revoke_invite($1)", [one.invite_id])).status).toBe("ok");
    expect((await accept(B, one.code as string)).status).toBe("invalid");

    const two = await invite(A);
    await db.admin.query("update public.partner_invites set expires_at = now() - interval '1 second' where id = $1", [two.invite_id]);
    expect((await accept(B, two.code as string)).status).toBe("invalid");
    expect((await overview(A)).invites).toEqual([]); // المنتهية والملغاة لا تُعرض
    expect((await overview(A)).links).toEqual([]);
  });

  it("a second link between the same two people is refused; a disabled account cannot use any of it", async () => {
    const one = await invite(A, [true, true, false, false]);
    expect((await accept(B, one.code as string, [true, false, false, false])).status).toBe("ok");
    const back = await invite(B);
    // الرد لا يكشف أن الرمز صحيح (I-2): «مرتبطان أصلًا» ترجع مثل الرمز الخاطئ، والرمز لا يُستهلك.
    expect((await accept(A, back.code as string)).status).toBe("invalid");
    expect((await db.admin.query("select used_at from public.partner_invites where inviter = $1 and used_at is null and revoked_at is null", [B])).rows.length).toBe(1);

    await db.admin.query("update public.profiles set disabled_at = now() where id = $1", [B]);
    expect(await db.denied(B, "select public.partner_overview(0)")).toBe(DENIED);
    expect(await db.denied(B, "select public.partner_create_invite(true, true, true, true)")).toBe(DENIED);
    await db.admin.query("update public.profiles set disabled_at = null where id = $1", [B]);
  });

  it("guessing codes is throttled per account inside the database", async () => {
    const results: string[] = [];
    for (let i = 0; i < 12; i++) results.push((await accept(C, `AAAAAAAAAA${String(i).padStart(2, "2")}`)).status);
    expect(results.filter((s) => s === "invalid").length).toBeLessThanOrEqual(10);
    expect(results.at(-1)).toBe("throttled");
    // حتى الرمز الصحيح يُرفض وهو محجوب، ولا يُستهلك.
    const inv = await invite(A);
    expect((await accept(C, inv.code as string)).status).toBe("throttled");
    await db.admin.query("delete from private.invite_attempts where user_id = $1", [C]);
    expect((await accept(C, inv.code as string)).status).toBe("ok");
  });

  it("limits: at most 5 open invites", async () => {
    await db.admin.query("update public.partner_invites set revoked_at = now() where inviter = $1 and used_at is null and revoked_at is null", [B]);
    for (let i = 0; i < 5; i++) expect((await invite(B)).status).toBe("ok");
    expect((await invite(B)).status).toBe("too_many_invites");
  });

  it("deleting an account removes its links, shares and log", async () => {
    await db.admin.query("delete from auth.users where id = $1", [C]);
    const left = await db.admin.query("select (select count(*) from public.partner_links where $1 in (user_a, user_b)) as links, (select count(*) from public.partner_events where user_id = $1) as events", [C]);
    expect(left.rows[0]).toEqual({ links: "0", events: "0" });
  });
});
