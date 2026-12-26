import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, DENIED, hasPg, type TestDb } from "./pg-helpers";

/**
 * مرحلة الحسابات (ترحيل 000500): حد المحاولات، الحساب المعطَّل، إحصاءات المالك، الجوال المكرر،
 * مشاركة واحدة سارية، تعديلات التمارين، مواضع الإعلانات، وسجل التدقيق.
 * التشغيل: bash tests/rls/run.sh
 */

let db: TestDb;
let A: string;
let B: string;
let OWNER: string;

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** ينفّذ كدور الخدمة (ما يستخدمه السيرفر بمفتاح service_role). */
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

describe.skipIf(!hasPg)("accounts phase (migration 000500)", () => {
  beforeAll(async () => {
    db = await createTestDb("accounts");
    await db.admin.query("insert into private.owner_emails (email) values ('owner@example.com')");
    A = await db.createUser("a@example.com", { meta: { full_name: "مستخدم أ", phone: "+966511111111", birth_date: "1995-03-04" } });
    B = await db.createUser("b@example.com", { meta: { full_name: "مستخدم ب", phone: "+966522222222" } });
    OWNER = await db.createUser("owner@example.com", { meta: { full_name: "المالك" } });
  });
  afterAll(async () => {
    await db?.close();
  });

  describe("signup trigger", () => {
    it("copies the validated profile fields and never trusts role from metadata", async () => {
      const { rows } = await db.admin.query("select full_name, phone, birth_date::text, role, disabled_at from public.profiles where id = $1", [A]);
      expect(rows[0]).toEqual({ full_name: "مستخدم أ", phone: "+966511111111", birth_date: "1995-03-04", role: "user", disabled_at: null });
      const evil = await db.createUser("evil@example.com", { meta: { full_name: "x", role: "owner", disabled_at: null } });
      expect((await db.admin.query("select role from public.profiles where id = $1", [evil])).rows[0].role).toBe("user");
    });

    it("a phone already used by another account is stored as NULL (signup still succeeds, nothing is revealed)", async () => {
      const dup = await db.createUser("dup@example.com", { meta: { full_name: "مكرر", phone: "+966511111111" } });
      const { rows } = await db.admin.query("select phone, full_name from public.profiles where id = $1", [dup]);
      expect(rows[0]).toEqual({ phone: null, full_name: "مكرر" });
      // صاحب الرقم الأصلي لم يتأثر
      expect((await db.admin.query("select phone from public.profiles where id = $1", [A])).rows[0].phone).toBe("+966511111111");
    });

    it("garbage phone / birth date in metadata does not break signup", async () => {
      const id = await db.createUser("garbage@example.com", { meta: { full_name: "y", phone: "0511111111", birth_date: "not-a-date" } });
      const { rows } = await db.admin.query("select phone, birth_date from public.profiles where id = $1", [id]);
      expect(rows[0]).toEqual({ phone: null, birth_date: null });
    });

    it("the phone is changed only through the throttled function (AUD-08): direct update is refused, a taken number is reported, and probing stops after five tries a day", async () => {
      expect(await db.denied(B, "update public.profiles set phone = '+966511111111' where id = $1", [B])).toBe(DENIED);
      const call = async (phone: string | null) => (await db.as(B).query<{ r: string }>("select public.set_my_phone($1) as r", [phone])).rows[0].r;
      expect(await call("0511")).toBe("invalid");
      expect(await call("+966522222222")).toBe("ok"); // رقمه الحالي: لا يُحسب محاولة
      expect(await call("+966511111111")).toBe("taken");
      expect(await call("+966533333301")).toBe("ok");
      expect(await call("+966522222222")).toBe("ok");
      expect(await call("+966511111111")).toBe("taken");
      expect(await call("+966533333302")).toBe("ok");
      // المحاولة السادسة في اليوم: نفس الجواب لرقم مسجل وغير مسجل.
      expect(await call("+966511111111")).toBe("throttled");
      expect(await call("+966533333303")).toBe("throttled");
      await db.admin.query("delete from private.rate_limits where key like 'phone:set:%'");
      expect(await call("+966522222222")).toBe("ok");
      expect(await db.denied(null, "select public.set_my_phone('+966544444444')")).toBe(DENIED);
      expect(await call("+966533333333")).toBe("ok");
      expect((await db.admin.query("select phone from public.profiles where id = $1", [B])).rows[0].phone).toBe("+966533333333");
    });

    it("a user cannot change their own role or disabled flag", async () => {
      expect(await db.denied(A, "update public.profiles set role = 'owner' where id = $1", [A])).toBe(DENIED);
      expect(await db.denied(A, "update public.profiles set disabled_at = null where id = $1", [A])).toBe(DENIED);
    });
  });

  describe("rate limiter", () => {
    it("clients (anon, authenticated) cannot call it or read its table", async () => {
      expect(await db.denied(null, "select * from public.rate_limit_hit('k', 3, 60)")).toBe(DENIED);
      expect(await db.denied(A, "select * from public.rate_limit_hit('k', 3, 60)")).toBe(DENIED);
      expect(await db.denied(OWNER, "select * from public.rate_limit_hit('k', 3, 60)")).toBe(DENIED);
      expect(await db.denied(A, "select * from private.rate_limits")).toBe(DENIED);
      expect(await db.denied(A, "delete from private.rate_limits")).toBe(DENIED);
    });

    it("counts a fixed window: allows max hits, then blocks with a retry time", async () => {
      const call = () => asService<{ allowed: boolean; remaining: number; retry_after_seconds: number }>("select * from public.rate_limit_hit('test:window', 3, 60)");
      expect((await call())[0]).toEqual({ allowed: true, remaining: 2, retry_after_seconds: 0 });
      expect((await call())[0]).toEqual({ allowed: true, remaining: 1, retry_after_seconds: 0 });
      expect((await call())[0]).toEqual({ allowed: true, remaining: 0, retry_after_seconds: 0 });
      const blocked = (await call())[0];
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
      expect(blocked.retry_after_seconds).toBeGreaterThanOrEqual(58);
      expect(blocked.retry_after_seconds).toBeLessThanOrEqual(60);
    });

    it("a new window starts after the old one ends, and keys are independent", async () => {
      await db.admin.query("update private.rate_limits set window_start = now() - interval '61 seconds' where key = 'test:window'");
      const [again] = await asService<{ allowed: boolean; remaining: number }>("select * from public.rate_limit_hit('test:window', 3, 60)");
      expect(again).toMatchObject({ allowed: true, remaining: 2 });
      const [other] = await asService<{ allowed: boolean; remaining: number }>("select * from public.rate_limit_hit('test:other', 3, 60)");
      expect(other).toMatchObject({ allowed: true, remaining: 2 });
    });

    it("rejects bad arguments and purges old windows", async () => {
      await expect(asService("select * from public.rate_limit_hit('', 3, 60)")).rejects.toMatchObject({ code: "22023" });
      await expect(asService("select * from public.rate_limit_hit('k', 0, 60)")).rejects.toMatchObject({ code: "22023" });
      await db.admin.query("insert into private.rate_limits (key, window_start, hits) values ('old', now() - interval '3 days', 9)");
      const [{ n }] = await asService<{ n: number }>("select private.purge_rate_limits() as n");
      expect(n).toBe(1);
      expect((await db.admin.query("select 1 from private.rate_limits where key = 'old'")).rows).toEqual([]);
    });

    it("concurrent hits never undercount", async () => {
      // اتصالات مستقلة: 20 ضربة متزامنة على مفتاح حدّه 5 → بالضبط 5 مسموحة.
      const { Client } = await import("pg");
      const clients = await Promise.all(
        Array.from({ length: 5 }, async () => {
          const c = new Client({ database: db.name });
          await c.connect();
          await c.query("set role service_role");
          return c;
        }),
      );
      try {
        const results = await Promise.all(
          Array.from({ length: 20 }, (_, i) => clients[i % clients.length].query("select allowed from public.rate_limit_hit('test:race', 5, 60)")),
        );
        expect(results.filter((r) => r.rows[0].allowed === true)).toHaveLength(5);
        expect((await db.admin.query("select hits from private.rate_limits where key = 'test:race'")).rows[0].hits).toBe(20);
      } finally {
        await Promise.all(clients.map((c) => c.end()));
      }
    });
  });

  describe("disabled account", () => {
    const sid = uuid(1);
    beforeAll(async () => {
      await db.admin.query(
        `insert into public.workout_sessions (id, user_id, device_id, client_rev, created_at, updated_at, title, started_at, status)
         values ($1, $2, 'dev-1', 1, now(), now(), 't', now(), 'done')`,
        [sid, B],
      );
    });

    it("reads nothing and writes nothing while disabled; everything returns when re-enabled", async () => {
      expect((await db.as(B).query("select 1 from public.workout_sessions")).rows).toHaveLength(1);
      await db.as(OWNER).query("select public.admin_set_account_disabled($1, true)", [B]);

      expect((await db.as(B).query("select 1 from public.workout_sessions")).rows).toEqual([]);
      expect((await db.as(B).query("update public.workout_sessions set title = 'x' where id = $1", [sid])).rowCount).toBe(0);
      expect(
        await db.denied(
          B,
          `insert into public.workout_sessions (id, user_id, device_id, client_rev, created_at, updated_at, title, started_at, status)
           values ($1, $2, 'dev-1', 1, now(), now(), 't', now(), 'done')`,
          [uuid(2), B],
        ),
      ).toBe(DENIED);
      expect((await db.as(B).query("select 1 from public.body_metrics")).rows).toEqual([]);
      expect(await db.denied(B, "insert into public.progress_photos (storage_path) values ($1)", [`${B}/x.jpg`])).toBe(DENIED);
      expect(await db.denied(B, "insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [`${B}/x.jpg`])).toBe(DENIED);

      // البيانات لم تُحذف: التعطيل ليس حذفًا
      expect((await db.admin.query("select title from public.workout_sessions where id = $1", [sid])).rows[0].title).toBe("t");

      await db.as(OWNER).query("select public.admin_set_account_disabled($1, false)", [B]);
      expect((await db.as(B).query("select 1 from public.workout_sessions")).rows).toHaveLength(1);
    });

    it("every user-owned table carries the restrictive active-only policy", async () => {
      const { rows } = await db.admin.query(
        "select tablename from pg_policies where schemaname = 'public' and permissive = 'RESTRICTIVE' and policyname like '%_active_only' order by 1",
      );
      expect(rows.map((r) => r.tablename)).toEqual([
        "body_metrics", "cycle_logs", "entitlements", "photo_share_events", "photo_shares", "progress_photos",
        "set_logs", "set_revisions", "support_messages", "sync_ops", "user_keys", "user_records", "workout_sessions",
      ]);
    });
  });

  describe("owner statistics and admin RPCs", () => {
    it("admin_stats: owner only, and counts only", async () => {
      expect(await db.denied(A, "select public.admin_stats()")).toBe(DENIED);
      expect(await db.denied(null, "select public.admin_stats()")).toBe(DENIED);
      const { rows } = await db.as(OWNER).query<{ s: Record<string, unknown> }>("select public.admin_stats() as s");
      const stats = rows[0].s;
      expect(Object.keys(stats).sort()).toEqual(["accounts", "active_7d", "active_photo_shares", "confirmed", "disabled", "new_30d", "new_7d", "sets", "workouts", "workouts_7d"]);
      for (const v of Object.values(stats)) expect(typeof v).toBe("number");
      expect(stats.accounts).toBeGreaterThanOrEqual(3);
      expect(stats.workouts).toBe(1);
    });

    it("no function callable by a signed-in client returns private health data (photos, body metrics, cycle, onboarding/user records)", async () => {
      // كل دالة يقدر عميل مسجل أن يناديها، مع نصها ونوع ما ترجعه.
      const { rows } = await db.admin.query<{ f: string; definer: boolean; src: string; result: string }>(
        `select n.nspname || '.' || p.proname as f, p.prosecdef as definer, p.prosrc as src, pg_get_function_result(p.oid) as result
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute') order by 1`,
      );
      const names = rows.map((r) => r.f);
      expect(names).toEqual([
        "public.admin_list_accounts",
        "public.admin_set_account_disabled",
        "public.admin_stats",
        "public.open_shared_photo",
        // المرحلة 8 (شريك التمرين): اختباراتها السلوكية في partner.test.ts
        "public.partner_accept_invite",
        "public.partner_create_invite",
        "public.partner_end_link",
        "public.partner_overview",
        "public.partner_peek_invite",
        "public.partner_revoke_invite",
        "public.partner_set_shares",
        "public.public_app_flags",
        "public.set_my_phone",
        "public.staff_list_photo_shares",
        "public.support_recipient",
        "public.sync_pull",
        "public.sync_push",
        // المرحلة 8 (المدرب البشري): اختباراتها السلوكية في trainer.test.ts
        "public.trainer_accept_invite",
        "public.trainer_add_comment",
        "public.trainer_client_view",
        "public.trainer_create_invite",
        "public.trainer_decide_proposal",
        "public.trainer_delete_comment",
        "public.trainer_disable",
        "public.trainer_enable",
        "public.trainer_end_link",
        "public.trainer_mine",
        "public.trainer_peek_invite",
        "public.trainer_propose",
        "public.trainer_revoke_invite",
        "public.trainer_set_consent",
        "public.trainer_share_weights",
        "public.trainer_state",
        "public.trainer_withdraw_proposal",
      ]);
      const PRIVATE_TABLES = /\b(body_metrics|cycle_logs|user_records|set_logs|set_revisions|workout_sessions|progress_photos)\b/;
      // دوال تتجاوز RLS (security definer) ويحق للمالك نداؤها: يجب ألا تلمس الجداول الخاصة إلا للعدّ أو عبر مشاركة صريحة.
      const allowed: Record<string, RegExp> = {
        "public.admin_stats": /^(?:(?!select\s+(?!count\(\*\))[^;]*\bfrom\s+public\.(body_metrics|cycle_logs|user_records|progress_photos)).|\n)*$/i,
        "public.open_shared_photo": /photo_shares/, // طريق المشاركة الوحيد؛ اختباره السلوكي في rls.test.ts
        // المرحلة 8: المدرب يرى سجل تمارين من وافق فقط (رابط نشط يخصه)، ولا قياسات ولا دورة ولا صور ولا user_records مباشرة.
        "public.trainer_state": /^(?![\s\S]*\b(body_metrics|cycle_logs|progress_photos|user_records)\b)[\s\S]*l\.trainer = v_uid and l\.ended_at is null/,
        "public.trainer_client_view": /^(?![\s\S]*\b(body_metrics|cycle_logs|progress_photos|user_records)\b)[\s\S]*private\.trainer_link_client\(v_uid, p_link\)/,
        "public.trainer_add_comment": /^(?![\s\S]*\b(body_metrics|cycle_logs|progress_photos|user_records)\b)[\s\S]*private\.trainer_link_client\(v_uid, p_link\)/,
      };
      for (const r of rows.filter((x) => x.definer)) {
        if (!PRIVATE_TABLES.test(r.src)) continue;
        expect(Object.keys(allowed), `${r.f} is SECURITY DEFINER and touches a private table`).toContain(r.f);
        expect(r.src, r.f).toMatch(allowed[r.f]);
      }
      // sync_push / sync_pull تعملان بصلاحية المنادي (RLS يطبَّق): المالك لا يرى بها إلا بياناته.
      expect(rows.filter((r) => /sync_/.test(r.f)).every((r) => !r.definer)).toBe(true);
      // admin_stats لا تقرأ القياسات ولا الدورة ولا السجلات الخاصة إطلاقًا
      const stats = rows.find((r) => r.f === "public.admin_stats")!;
      expect(stats.src).not.toMatch(/body_metrics|cycle_logs|user_records|progress_photos/);
      expect(stats.result).toBe("jsonb");
    });

    it("admin_list_accounts returns identity columns only", async () => {
      const { rows } = await db.as(OWNER).query("select * from public.admin_list_accounts(10, 0)");
      expect(rows.length).toBeGreaterThanOrEqual(3);
      expect(Object.keys(rows[0]).sort()).toEqual(["birth_date", "created_at", "disabled_at", "email", "email_confirmed", "full_name", "id", "last_sign_in_at", "phone", "role", "sex"]);
    });

    it("the owner, as a database client, still reads none of another user's private rows", async () => {
      await db.admin.query(
        `insert into public.body_metrics (id, user_id, device_id, client_rev, created_at, updated_at, measured_on, measured_at, enc)
         values ($1, $2, 'dev-1', 1, now(), now(), date '1970-01-01', timestamptz '1970-01-01 00:00:00+00', 'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAA')`,
        [uuid(10), A],
      );
      await db.admin.query(
        `insert into public.cycle_logs (id, user_id, device_id, client_rev, created_at, updated_at, logged_on, kind, enc)
         values ($1, $2, 'dev-1', 1, now(), now(), date '1970-01-01', 'note', 'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAA')`,
        [uuid(11), A],
      );
      await db.admin.query(
        `insert into public.user_records (id, user_id, device_id, client_rev, created_at, updated_at, kind, data)
         values ($1, $2, 'dev-1', 1, now(), now(), 'settings', '{"onboarding":{"injuries":["knee"]}}')`,
        [uuid(12), A],
      );
      await db.admin.query("insert into public.progress_photos (id, user_id, storage_path) values ($1, $2, $3)", [uuid(13), A, `${A}/${uuid(13)}.jpg`]);
      for (const t of ["body_metrics", "cycle_logs", "user_records", "progress_photos", "workout_sessions", "set_logs"]) {
        expect((await db.as(OWNER).query(`select 1 from public.${t} where user_id <> $1`, [OWNER])).rows, t).toEqual([]);
      }
      const pulled = await db.as(OWNER).query("select * from public.sync_pull(0, 500)");
      expect(JSON.stringify(pulled.rows)).not.toContain(A);
    });
  });

  describe("photo share with support", () => {
    const p1 = uuid(13);
    const p2 = uuid(20);
    let share: string;

    it("support_recipient returns the owner id to signed-in users only", async () => {
      expect((await db.as(A).query("select public.support_recipient() as id")).rows[0].id).toBe(OWNER);
      expect(await db.denied(null, "select public.support_recipient()")).toBe(DENIED);
    });

    it("only one active share at a time", async () => {
      await db.as(A).query("insert into public.progress_photos (id, storage_path) values ($1, $2)", [p2, `${A}/${p2}.jpg`]);
      const first = await db.as(A).query<{ id: string }>(
        "insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '48 hours') returning id",
        [p1, OWNER],
      );
      share = first.rows[0].id;
      expect(
        await db.denied(A, "insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '48 hours')", [p2, OWNER]),
      ).toBe("23505");
    });

    it("staff_list_photo_shares shows the recipient only active shares addressed to them", async () => {
      const list = await db.as(OWNER).query("select * from public.staff_list_photo_shares()");
      expect(list.rows).toHaveLength(1);
      expect(list.rows[0]).toMatchObject({ share_id: share, user_id: A, full_name: "مستخدم أ" });
      expect(Object.keys(list.rows[0]).sort()).toEqual(["created_at", "expires_at", "full_name", "share_id", "user_id"]);
      expect((await db.as(B).query("select * from public.staff_list_photo_shares()")).rows).toEqual([]);
      expect(await db.denied(null, "select * from public.staff_list_photo_shares()")).toBe(DENIED);
    });

    it("after revoke: the list is empty, the photo cannot be opened, and a new share is allowed", async () => {
      await db.as(A).query("update public.photo_shares set revoked_at = now() where id = $1", [share]);
      expect((await db.as(OWNER).query("select * from public.staff_list_photo_shares()")).rows).toEqual([]);
      await expect(db.as(OWNER).query("select * from public.open_shared_photo($1)", [share])).rejects.toThrow(/expired or revoked/);
      const next = await db.as(A).query("insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '48 hours') returning id", [p2, OWNER]);
      expect(next.rows).toHaveLength(1);
    });

    it("an expired share stops counting as active", async () => {
      await db.admin.query("update public.photo_shares set created_at = now() - interval '3 days', expires_at = now() - interval '1 day' where revoked_at is null");
      expect((await db.as(OWNER).query("select * from public.staff_list_photo_shares()")).rows).toEqual([]);
      const again = await db.as(A).query("insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '48 hours') returning id", [p1, OWNER]);
      expect(again.rows).toHaveLength(1);
    });
  });

  describe("exercise overrides", () => {
    it("only the owner writes; the shape is checked in the database", async () => {
      expect(await db.denied(A, "insert into public.exercise_overrides (exercise_id, data) values ('bench', '{\"hidden\":true}')")).toBe(DENIED);
      await db.as(OWNER).query("insert into public.exercise_overrides (exercise_id, data) values ('bench', $1)", [JSON.stringify({ hidden: true, nameAr: "ضغط", youtubeId: "dQw4w9WgXcQ" })]);
      for (const bad of [
        { youtubeId: "short" },
        { youtubeId: "https://evil.example/x" },
        { youtubeId: "dQw4w9WgXcQ<script>" },
        { hidden: "yes" },
        { nameAr: "" },
        { script: "<script>" },
        { nameAr: "x".repeat(121) },
      ]) {
        expect(await db.denied(OWNER, "insert into public.exercise_overrides (exercise_id, data) values ('squat', $1)", [JSON.stringify(bad)]), JSON.stringify(bad)).toBe("23514");
      }
      expect((await db.as(null).query("select data from public.exercise_overrides where exercise_id = 'bench'")).rows).toHaveLength(1);
      expect(await db.denied(null, "update public.exercise_overrides set data = '{}'")).toBe(DENIED);
    });

    it("owner changes to overrides and settings are written to the audit log, which users cannot read", async () => {
      await db.as(OWNER).query("update public.app_settings set signup_open = false");
      await db.as(OWNER).query("update public.app_settings set signup_open = true");
      await db.as(OWNER).query("delete from public.exercise_overrides where exercise_id = 'bench'");
      const { rows } = await db.admin.query("select action, actor_id from public.audit_log order by id");
      const actions = rows.map((r) => r.action);
      expect(actions).toContain("settings.update");
      expect(actions.filter((a) => String(a).startsWith("exercise."))).toHaveLength(2);
      expect(rows.filter((r) => r.action === "settings.update").every((r) => r.actor_id === OWNER)).toBe(true);
      expect((await db.as(A).query("select 1 from public.audit_log")).rows).toEqual([]);
      expect(await db.denied(A, "insert into public.audit_log (action) values ('x')")).toBe(DENIED);
      expect(await db.denied(OWNER, "delete from public.audit_log")).toBe(DENIED);
      expect(await db.denied(OWNER, "update public.audit_log set action = 'x'")).toBe(DENIED);
    });
  });

  describe("ad slots and plans", () => {
    it("all placements exist and are disabled; visitors and users see none", async () => {
      expect((await db.admin.query("select placement, enabled from public.ad_slots order by 1")).rows).toEqual([
        { placement: "library-end", enabled: false },
        { placement: "progress-end", enabled: false },
        { placement: "weekly-report-end", enabled: false },
      ]);
      expect((await db.as(null).query("select 1 from public.ad_slots")).rows).toEqual([]);
      expect((await db.as(A).query("select 1 from public.ad_slots")).rows).toEqual([]);
      expect((await db.as(OWNER).query("select 1 from public.ad_slots")).rows).toHaveLength(3);
    });

    it("only the owner can enable one; nobody can add a workout placement", async () => {
      expect((await db.as(A).query("update public.ad_slots set enabled = true")).rowCount).toBe(0);
      expect(await db.denied(null, "update public.ad_slots set enabled = true")).toBe(DENIED);
      expect(await db.denied(OWNER, "insert into public.ad_slots (placement) values ('workout-rest')")).toBe(DENIED);
      await expect(db.admin.query("insert into public.ad_slots (placement) values ('workout-rest')")).rejects.toMatchObject({ code: "23514" });
      expect((await db.as(OWNER).query("update public.ad_slots set enabled = true where placement = 'library-end'")).rowCount).toBe(1);
      expect((await db.as(null).query("select placement from public.ad_slots")).rows).toEqual([{ placement: "library-end" }]);
      await db.as(OWNER).query("update public.ad_slots set enabled = false");
    });

    it("users read their own entitlement only and cannot grant themselves a plan", async () => {
      expect(await db.denied(A, "insert into public.entitlements (user_id, plan_id) values ($1, 'free')", [A])).toBe(DENIED);
      expect(await db.denied(A, "update public.entitlements set plan_id = 'plus'")).toBe(DENIED);
      expect((await db.as(A).query("select 1 from public.entitlements where user_id <> $1", [A])).rows).toEqual([]);
    });
  });

  describe("service role (what the server uses)", () => {
    it("can do exactly what the account routes need", async () => {
      expect((await asService("select id from public.profiles where id = $1", [A])).length).toBe(1);
      await asService("insert into public.audit_log (actor_id, action, target_user_id) values ($1, 'account.delete', $2)", [OWNER, B]);
      expect((await asService("select 1 from public.app_settings")).length).toBe(1);
    });

    it("deleting the auth user removes every row that belongs to them", async () => {
      const victim = await db.createUser("victim@example.com", { meta: { full_name: "محذوف", phone: "+966544444444" } });
      await db.admin.query(
        `insert into public.workout_sessions (id, user_id, device_id, client_rev, created_at, updated_at, title, started_at, status)
         values ($1, $2, 'dev-1', 1, now(), now(), 't', now(), 'done')`,
        [uuid(30), victim],
      );
      await db.admin.query(
        `insert into public.body_metrics (id, user_id, device_id, client_rev, created_at, updated_at, measured_on, measured_at, enc)
         values ($1, $2, 'dev-1', 1, now(), now(), date '1970-01-01', timestamptz '1970-01-01 00:00:00+00', 'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAA')`,
        [uuid(31), victim],
      );
      await db.admin.query("insert into public.progress_photos (id, user_id, storage_path) values ($1, $2, $3)", [uuid(32), victim, `${victim}/${uuid(32)}.jpg`]);
      await db.admin.query("delete from auth.users where id = $1", [victim]);

      const { rows } = await db.admin.query<{ t: string }>(
        `select c.table_schema || '.' || c.table_name as t from information_schema.columns c
         join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
         where c.table_schema = 'public' and c.column_name = 'user_id'`,
      );
      expect(rows.length).toBeGreaterThanOrEqual(10);
      for (const { t } of rows) {
        expect((await db.admin.query(`select 1 from ${t} where user_id = $1`, [victim])).rows, t).toEqual([]);
      }
      expect((await db.admin.query("select 1 from public.profiles where id = $1", [victim])).rows).toEqual([]);
      // الرقم صار متاحًا من جديد
      const reuse = await db.createUser("reuse@example.com", { meta: { phone: "+966544444444" } });
      expect((await db.admin.query("select phone from public.profiles where id = $1", [reuse])).rows[0].phone).toBe("+966544444444");
    });
  });
});
