import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, DENIED, hasPg, type TestDb } from "./pg-helpers";

/**
 * اختبار الصلاحيات على PostgreSQL حقيقي بنفس ملفات الترحيل.
 * الشخصيات: أ وب مستخدمان عاديان، المالك (إيميله في قائمة المالك ومؤكَّد)، وزائر بلا حساب.
 * التشغيل: bash tests/rls/run.sh
 */

let db: TestDb;
let A: string;
let B: string;
let OWNER: string;

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const META = (userId: string, id: string) =>
  `'${id}', '${userId}', 'dev-1', 1, now(), now()`; // id, user_id, device_id, client_rev, created_at, updated_at
const META_COLS = "id, user_id, device_id, client_rev, created_at, updated_at";

/** كل جدول يملك صفوفه مستخدم: كيف نزرع صفًا لمستخدم، وما العمود الذي نحاول تعديله. */
const OWNED: { table: string; insert: (userId: string, id: string) => string; set: string; privateFromOwner: boolean }[] = [
  {
    table: "workout_sessions",
    insert: (u, id) => `insert into public.workout_sessions (${META_COLS}, title, started_at, status) values (${META(u, id)}, 't', now(), 'done')`,
    set: "title = 'hacked'",
    privateFromOwner: true,
  },
  {
    table: "set_logs",
    insert: (u, id) =>
      `insert into public.set_logs (${META_COLS}, session_id, exercise_id, set_index, kind, load_type, weight_g, reps, performed_at) values (${META(u, id)}, '${uuid(900)}', 'bench', 0, 'work', 'barbell_total', 80000, 8, now())`,
    set: "weight_g = 1",
    privateFromOwner: true,
  },
  {
    table: "set_revisions",
    insert: (u, id) =>
      `insert into public.set_revisions (${META_COLS}, set_id, at, before_values, after_values) values (${META(u, id)}, '${uuid(901)}', now(), '{}', '{}')`,
    set: "after_values = '{\"x\":1}'",
    privateFromOwner: true,
  },
  {
    table: "body_metrics",
    insert: (u, id) => `insert into public.body_metrics (${META_COLS}, measured_on, measured_at, enc) values (${META(u, id)}, date '1970-01-01', timestamptz '1970-01-01 00:00:00+00', 'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAA')`,
    set: "enc = 'v1.BBBBBBBBBBBBBBBB.AAAAAAAAAAAAAAAAAAAAAAAAAAAA'",
    privateFromOwner: true,
  },
  {
    table: "cycle_logs",
    insert: (u, id) => `insert into public.cycle_logs (${META_COLS}, logged_on, kind, enc) values (${META(u, id)}, date '1970-01-01', 'note', 'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAA')`,
    set: "kind = 'note'",
    privateFromOwner: true,
  },
  {
    table: "user_records",
    insert: (u, id) => `insert into public.user_records (${META_COLS}, kind, data) values (${META(u, id)}, 'gyms', '{"name":"x"}')`,
    set: "data = '{}'",
    privateFromOwner: true,
  },
  {
    table: "sync_ops",
    insert: (u, id) => `insert into public.sync_ops (tbl, record_id, device_id, client_rev, user_id, server_rev) values ('set_logs', '${id}', 'dev-1', 1, '${u}', 1)`,
    set: "server_rev = 99",
    privateFromOwner: true,
  },
  {
    table: "progress_photos",
    insert: (u, id) => `insert into public.progress_photos (id, user_id, storage_path) values ('${id}', '${u}', '${u}/${id}.jpg')`,
    set: "note = 'hacked'",
    privateFromOwner: true,
  },
  {
    table: "photo_share_events",
    insert: (u) => `insert into public.photo_share_events (user_id, event) values ('${u}', 'created')`,
    set: "event = 'viewed'",
    privateFromOwner: true,
  },
  {
    table: "support_messages",
    insert: (u, id) => `insert into public.support_messages (id, user_id, sender, sender_id, body) values ('${id}', '${u}', 'user', '${u}', 'مرحبا')`,
    set: "body = 'hacked'",
    privateFromOwner: false, // المالك يقرأ رسائل الدعم: هذا غرضها
  },
  {
    table: "entitlements",
    insert: (u, id) => `insert into public.entitlements (id, user_id, plan_id) values ('${id}', '${u}', 'free')`,
    set: "status = 'cancelled'",
    privateFromOwner: false, // المالك يدير الاشتراكات
  },
];

describe.skipIf(!hasPg)("row level security", () => {
  beforeAll(async () => {
    db = await createTestDb("rls");
    await db.admin.query("insert into private.owner_emails (email) values ('owner@example.com')");
    A = await db.createUser("a@example.com", { meta: { full_name: "أحمد", phone: "+966500000001", sex: "male", birth_date: "1990-05-01" } });
    B = await db.createUser("b@example.com", { meta: { full_name: "بدر", phone: "+966500000002" } });
    OWNER = await db.createUser("owner@example.com", { meta: { full_name: "المالك" } });
    // صف لكل مستخدم في كل جدول (كمدير القاعدة).
    let n = 1;
    for (const t of OWNED) {
      for (const u of [A, B]) await db.admin.query(t.insert(u, uuid(n++)));
    }
  });
  afterAll(async () => {
    await db?.close();
  });

  describe("every table, no exceptions", () => {
    it("RLS is enabled on every table in public (and the storage/private tables we rely on)", async () => {
      const { rows } = await db.admin.query(
        `select n.nspname || '.' || c.relname as t, c.relrowsecurity as rls
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where c.relkind = 'r' and n.nspname in ('public', 'private') order by 1`,
      );
      expect(rows.length).toBeGreaterThanOrEqual(17);
      expect(rows.filter((r) => !r.rls).map((r) => r.t)).toEqual([]);
    });

    it("every policy targets a specific role, never PUBLIC", async () => {
      const { rows } = await db.admin.query(
        "select schemaname, tablename, policyname, roles::text from pg_policies where schemaname in ('public', 'storage')",
      );
      expect(rows.length).toBeGreaterThan(40);
      for (const r of rows) expect(String(r.roles), `${r.tablename}.${r.policyname}`).toMatch(/^\{(anon|authenticated)(,(anon|authenticated))?\}$/);
    });

    it("visitors (anon) can touch nothing except reading plans, exercise overrides and enabled ad slots", async () => {
      const { rows } = await db.admin.query(
        `select table_name, privilege_type from information_schema.role_table_grants
         where grantee = 'anon' and table_schema = 'public' order by 1, 2`,
      );
      expect(rows).toEqual([
        { table_name: "ad_slots", privilege_type: "SELECT" }, // السياسة: المفعَّل فقط (ولا شيء مفعَّل)
        { table_name: "exercise_overrides", privilege_type: "SELECT" },
        { table_name: "plans", privilege_type: "SELECT" },
      ]);
      const cols = await db.admin.query(
        "select table_name from information_schema.column_privileges where grantee = 'anon' and table_schema = 'public' and table_name not in ('plans', 'exercise_overrides', 'ad_slots')",
      );
      expect(cols.rows).toEqual([]);
    });

    it("no client role can DELETE or TRUNCATE synced data (soft delete only)", async () => {
      const { rows } = await db.admin.query(
        `select table_name, privilege_type from information_schema.role_table_grants
         where grantee in ('anon', 'authenticated') and table_schema = 'public'
           and privilege_type in ('DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER') order by 1, 2`,
      );
      expect(rows).toEqual([
        { table_name: "exercise_overrides", privilege_type: "DELETE" }, // المالك فقط بالسياسة
        { table_name: "progress_photos", privilege_type: "DELETE" }, // صاحب الصورة يمسح صورته
      ]);
    });

    it("SECURITY DEFINER functions pin search_path, and only the two safe RPCs are open to visitors", async () => {
      const { rows } = await db.admin.query(
        `select n.nspname || '.' || p.proname as f, p.prosecdef as definer, coalesce(array_to_string(p.proconfig, ','), '') as config,
                has_function_privilege('anon', p.oid, 'execute') as anon_exec
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'private') order by 1`,
      );
      for (const r of rows) {
        expect(String(r.config), `${r.f} search_path`).toContain("search_path=");
      }
      expect(rows.filter((r) => r.anon_exec).map((r) => r.f)).toEqual(["public.public_app_flags"]);
    });
  });

  describe("user A against user B's rows", () => {
    for (const t of OWNED) {
      it(`${t.table}: A cannot select, insert-as, update or delete B's rows`, async () => {
        const mine = await db.as(A).query(`select user_id from public.${t.table}`);
        expect(mine.rows.length, "A sees own rows").toBeGreaterThan(0);
        expect(mine.rows.every((r) => r.user_id === A), "A sees only own rows").toBe(true);
        expect((await db.as(A).query(`select 1 from public.${t.table} where user_id = $1`, [B])).rows).toEqual([]);

        // إدراج صف باسم ب
        expect(await db.denied(A, t.insert(B, uuid(5000 + OWNED.indexOf(t))))).toBe(DENIED);

        // تعديل صف ب: إما لا صلاحية أصلًا، أو صفر صفوف
        try {
          const res = await db.as(A).query(`update public.${t.table} set ${t.set} where user_id = $1`, [B]);
          expect(res.rowCount).toBe(0);
        } catch (err) {
          expect((err as { code: string }).code).toBe(DENIED);
        }
        // تعديل بلا شرط (لا يحتاج سياسة قراءة): صفوف ب يجب ألا تتغير بحرف
        const snap = () => db.admin.query(`select to_jsonb(t) as r from public.${t.table} t where user_id = $1 order by 1`, [B]);
        const beforeRows = (await snap()).rows;
        try {
          await db.as(A).query(`update public.${t.table} set ${t.set}`);
        } catch (err) {
          expect((err as { code: string }).code).toBe(DENIED);
        }
        expect((await snap()).rows, "B's rows after A's blanket update").toEqual(beforeRows);
        // نقل صف أ إلى ب
        try {
          await db.as(A).query(`update public.${t.table} set user_id = $1 where user_id = $2`, [B, A]);
          expect.unreachable("moving a row to another user must fail");
        } catch (err) {
          expect((err as { code: string }).code).toBe(DENIED);
        }
        // حذف صف ب
        try {
          const res = await db.as(A).query(`delete from public.${t.table} where user_id = $1`, [B]);
          expect(res.rowCount).toBe(0);
        } catch (err) {
          expect((err as { code: string }).code).toBe(DENIED);
        }

        const still = await db.admin.query(`select count(*)::int as n from public.${t.table} where user_id = $1`, [B]);
        expect(still.rows[0].n, "B's rows untouched").toBeGreaterThan(0);
      });

      it(`${t.table}: a visitor without an account gets nothing`, async () => {
        expect(await db.denied(null, `select * from public.${t.table}`)).toBe(DENIED);
        expect(await db.denied(null, t.insert(B, uuid(6000 + OWNED.indexOf(t))))).toBe(DENIED);
      });

      if (t.privateFromOwner) {
        it(`${t.table}: the owner (admin) cannot read or change other users' rows`, async () => {
          expect((await db.as(OWNER).query(`select 1 from public.${t.table}`)).rows).toEqual([]);
          try {
            const res = await db.as(OWNER).query(`update public.${t.table} set ${t.set}`);
            expect(res.rowCount).toBe(0);
          } catch (err) {
            expect((err as { code: string }).code).toBe(DENIED);
          }
        });
      }
    }
  });

  describe("profiles and the owner role", () => {
    it("sign-up creates the profile from the user's own data and never trusts a role from the client", async () => {
      const hacker = await db.createUser("hacker@example.com", { meta: { full_name: "x", role: "owner", phone: "not-a-phone", birth_date: "garbage", sex: "other" } });
      const { rows } = await db.admin.query("select * from public.profiles where id = $1", [hacker]);
      expect(rows[0]).toMatchObject({ role: "user", full_name: "x", phone: null, birth_date: null, sex: null });
      const a = await db.as(A).query("select full_name, phone, sex, role, birth_date::text from public.profiles");
      expect(a.rows).toEqual([{ full_name: "أحمد", phone: "+966500000001", sex: "male", role: "user", birth_date: "1990-05-01" }]);
    });

    it("users see and edit only their own profile; role and disabled_at are not writable", async () => {
      expect((await db.as(A).query("select id from public.profiles")).rows).toEqual([{ id: A }]);
      expect((await db.as(A).query("update public.profiles set full_name = 'أحمد علي' where id = $1", [A])).rowCount).toBe(1);
      expect((await db.as(A).query("update public.profiles set full_name = 'x' where id = $1", [B])).rowCount).toBe(0);
      expect(await db.denied(A, "update public.profiles set role = 'owner' where id = $1", [A])).toBe(DENIED);
      expect(await db.denied(A, "update public.profiles set disabled_at = null where id = $1", [A])).toBe(DENIED);
      expect(await db.denied(A, "insert into public.profiles (id, role) values ($1, 'owner')", [uuid(77)])).toBe(DENIED);
      expect(await db.denied(A, "delete from public.profiles where id = $1", [A])).toBe(DENIED);
      expect(await db.denied(null, "select * from public.profiles")).toBe(DENIED);
      const { rows } = await db.admin.query("select role from public.profiles where id = $1", [A]);
      expect(rows[0].role).toBe("user");
    });

    it("phone numbers are unique and must be E.164", async () => {
      // AUD-08: العميل لا يعدّل الجوال مباشرة (الدالة المحدودة مختبرة في accounts.test.ts)؛ القيود نفسها باقية في الجدول.
      expect(await db.denied(A, "update public.profiles set phone = '+966500000002' where id = $1", [A])).toBe(DENIED);
      const admin = async (phone: string) => {
        try {
          await db.admin.query("update public.profiles set phone = $2 where id = $1", [A, phone]);
          return "ok";
        } catch (err) {
          return (err as { code: string }).code;
        }
      };
      expect(await admin("+966500000002")).toBe("23505");
      expect(await admin("0500000001")).toBe("23514");
    });

    it("the owner is decided server-side: listed email AND confirmed", async () => {
      const role = async (id: string) => (await db.admin.query("select role from public.profiles where id = $1", [id])).rows[0].role;
      expect(await role(OWNER)).toBe("owner");
      await db.admin.query("insert into private.owner_emails (email) values ('second@example.com')");
      const second = await db.createUser("second@example.com", { confirmed: false });
      expect(await role(second)).toBe("user"); // لم يؤكد الإيميل بعد
      await db.admin.query("update auth.users set email_confirmed_at = now() where id = $1", [second]);
      expect(await role(second)).toBe("owner");
      await db.admin.query("delete from private.owner_emails where email = 'second@example.com'");
      await db.admin.query("update auth.users set email = 'other@example.com' where id = $1", [second]);
      expect(await role(second)).toBe("user");
      expect(await db.denied(A, "select * from private.owner_emails")).toBe(DENIED);
      expect(await db.denied(A, "insert into private.owner_emails values ('a@example.com')")).toBe(DENIED);
    });

    it("the owner lists accounts through one restricted function; nobody else can", async () => {
      const { rows } = await db.as(OWNER).query("select * from public.admin_list_accounts()");
      expect(rows.length).toBeGreaterThanOrEqual(3);
      expect(Object.keys(rows[0]).sort()).toEqual(
        ["birth_date", "created_at", "disabled_at", "email", "email_confirmed", "full_name", "id", "last_sign_in_at", "phone", "role", "sex"].sort(),
      );
      expect(rows.find((r) => r.id === A)).toMatchObject({ email: "a@example.com", phone: "+966500000001" });
      expect(await db.denied(A, "select * from public.admin_list_accounts()")).toBe(DENIED);
      expect(await db.denied(null, "select * from public.admin_list_accounts()")).toBe(DENIED);
      // المالك نفسه لا يقرأ ملفات الآخرين من الجدول مباشرة.
      expect((await db.as(OWNER).query("select id from public.profiles")).rows).toEqual([{ id: OWNER }]);
    });

    it("disabling an account is owner-only and leaves an audit trail", async () => {
      expect(await db.denied(A, "select public.admin_set_account_disabled($1, true)", [B])).toBe(DENIED);
      await db.as(OWNER).query("select public.admin_set_account_disabled($1, true)", [B]);
      expect((await db.admin.query("select disabled_at from public.profiles where id = $1", [B])).rows[0].disabled_at).not.toBeNull();
      await db.as(OWNER).query("select public.admin_set_account_disabled($1, false)", [B]);
      const audit = await db.as(OWNER).query("select action, target_user_id, actor_id from public.audit_log order by id");
      expect(audit.rows).toEqual([
        { action: "account.disable", target_user_id: B, actor_id: OWNER },
        { action: "account.enable", target_user_id: B, actor_id: OWNER },
      ]);
      expect((await db.as(A).query("select 1 from public.audit_log")).rows).toEqual([]);
      expect(await db.denied(A, "insert into public.audit_log (action) values ('x')")).toBe(DENIED);
      expect(await db.denied(OWNER, "delete from public.audit_log")).toBe(DENIED);
    });
  });

  describe("app settings", () => {
    it("only the owner reads and changes them; visitors get just the two public flags", async () => {
      expect((await db.as(A).query("select * from public.app_settings")).rows).toEqual([]);
      expect((await db.as(A).query("update public.app_settings set signup_open = false")).rowCount).toBe(0);
      expect(await db.denied(null, "select * from public.app_settings")).toBe(DENIED);
      expect((await db.as(null).query("select * from public.public_app_flags()")).rows).toEqual([{ signup_open: true, indexing_allowed: false }]);

      expect((await db.as(OWNER).query("update public.app_settings set signup_open = false, indexing_allowed = true")).rowCount).toBe(1);
      expect((await db.as(null).query("select * from public.public_app_flags()")).rows).toEqual([{ signup_open: false, indexing_allowed: true }]);
      expect((await db.admin.query("select updated_by from public.app_settings")).rows[0].updated_by).toBe(OWNER);
      expect(await db.denied(OWNER, "insert into public.app_settings (id) values (false)")).toBe(DENIED);
    });

    it("closed sign-up blocks new accounts (but not the owner's email)", async () => {
      await expect(db.createUser("late@example.com")).rejects.toThrow(/signup_closed/);
      await db.admin.query("insert into private.owner_emails (email) values ('owner2@example.com')");
      await expect(db.createUser("owner2@example.com")).resolves.toBeTruthy();
      await db.as(OWNER).query("update public.app_settings set signup_open = true, indexing_allowed = false");
      await expect(db.createUser("late@example.com")).resolves.toBeTruthy();
    });
  });

  describe("progress photos and sharing", () => {
    const photoA = uuid(8001);
    const path = () => `${A}/${photoA}.jpg`;
    let share: string;

    beforeAll(async () => {
      await db.as(A).query("insert into public.progress_photos (id, storage_path) values ($1, $2)", [photoA, path()]);
      await db.as(A).query("insert into storage.objects (bucket_id, name, owner) values ('progress-photos', $1, $2)", [path(), A]);
    });

    it("the bucket is private and each user can only use their own folder", async () => {
      expect((await db.admin.query("select public from storage.buckets where id = 'progress-photos'")).rows).toEqual([{ public: false }]);
      expect((await db.as(A).query("select name from storage.objects")).rows).toEqual([{ name: path() }]);
      expect((await db.as(B).query("select name from storage.objects")).rows).toEqual([]);
      expect((await db.as(OWNER).query("select name from storage.objects")).rows).toEqual([]);
      expect((await db.as(null).query("select name from storage.objects")).rows).toEqual([]);
      expect(await db.denied(B, "insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [`${A}/evil.jpg`])).toBe(DENIED);
      expect(await db.denied(B, "insert into storage.objects (bucket_id, name) values ('progress-photos', 'loose.jpg')")).toBe(DENIED);
      expect(await db.denied(null, "insert into storage.objects (bucket_id, name) values ('progress-photos', $1)", [`${A}/anon.jpg`])).toBe(DENIED);
      expect((await db.as(B).query("delete from storage.objects where name = $1", [path()])).rowCount).toBe(0);
      expect((await db.as(B).query("update storage.objects set name = $1 where name = $2", [`${B}/stolen.jpg`, path()])).rowCount).toBe(0);
    });

    it("a photo row must live under its owner's folder", async () => {
      expect(await db.denied(A, "insert into public.progress_photos (storage_path) values ($1)", [`${B}/x.jpg`])).toBe("23514");
      expect(await db.denied(A, "insert into public.progress_photos (user_id, storage_path) values ($1, $2)", [B, `${B}/y.jpg`])).toBe(DENIED);
    });

    it("sharing: only your own photo, only with staff, capped at 48 hours", async () => {
      // صورة ب لا يشاركها أ
      expect(await db.denied(A, "insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '1 hour')", [uuid(16), OWNER])).toBe(DENIED);
      // المشاركة مع مستخدم عادي مرفوضة
      expect(await db.denied(A, "insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '1 hour')", [photoA, B])).toBe(DENIED);
      // طلب 10 أيام → 48 ساعة
      const res = await db.as(A).query<{ id: string; hours: number; revoked_at: unknown }>(
        "insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '10 days') returning id, extract(epoch from (expires_at - created_at)) / 3600 as hours, revoked_at",
        [photoA, OWNER],
      );
      share = res.rows[0].id;
      expect(Number(res.rows[0].hours)).toBe(48);
      expect(res.rows[0].revoked_at).toBeNull();
    });

    it("the recipient sees exactly that one photo while the share is active, and each view is logged", async () => {
      const other = uuid(8002);
      await db.as(A).query("insert into public.progress_photos (id, storage_path) values ($1, $2)", [other, `${A}/${other}.jpg`]);
      await db.as(A).query("insert into storage.objects (bucket_id, name, owner) values ('progress-photos', $1, $2)", [`${A}/${other}.jpg`, A]);

      expect((await db.as(OWNER).query("select public.open_shared_photo($1) as path", [share])).rows).toEqual([{ path: path() }]);
      expect((await db.as(OWNER).query("select name from storage.objects")).rows).toEqual([{ name: path() }]); // الثانية غير مشاركة
      expect((await db.as(OWNER).query("select photo_id from public.photo_shares")).rows).toEqual([{ photo_id: photoA }]);
      // لا يرى صف الصورة ولا يقدر يغيّر شيئًا
      expect((await db.as(OWNER).query("select 1 from public.progress_photos where user_id = $1", [A])).rows).toEqual([]);
      expect((await db.as(OWNER).query("delete from storage.objects where name = $1", [path()])).rowCount).toBe(0);
      expect((await db.as(OWNER).query("update public.photo_shares set revoked_at = now()")).rowCount).toBe(0);
      // غير المستلم لا يفتحها
      expect(await db.denied(B, "select public.open_shared_photo($1)", [share])).toBe(DENIED);
      expect(await db.denied(null, "select public.open_shared_photo($1)", [share])).toBe(DENIED);
      expect((await db.as(B).query("select name from storage.objects")).rows).toEqual([]);

      const log = await db.as(A).query("select event, actor_id from public.photo_share_events where share_id = $1 order by id", [share]);
      expect(log.rows).toEqual([
        { event: "created", actor_id: A },
        { event: "viewed", actor_id: OWNER },
      ]);
      expect((await db.as(OWNER).query("select 1 from public.photo_share_events where share_id = $1", [share])).rows).toEqual([]);
      expect(await db.denied(A, "insert into public.photo_share_events (user_id, event) values ($1, 'viewed')", [A])).toBe(DENIED);
      expect(await db.denied(A, "delete from public.photo_share_events")).toBe(DENIED);
    });

    it("revoking cuts access immediately and cannot be undone", async () => {
      expect((await db.as(B).query("update public.photo_shares set revoked_at = now() where id = $1", [share])).rowCount).toBe(0);
      expect((await db.as(A).query("update public.photo_shares set revoked_at = now() where id = $1", [share])).rowCount).toBe(1);
      expect(await db.denied(OWNER, "select public.open_shared_photo($1)", [share])).toBe(DENIED);
      expect((await db.as(OWNER).query("select name from storage.objects")).rows).toEqual([]);
      expect((await db.as(OWNER).query("select 1 from public.photo_shares")).rows).toEqual([]);
      // محاولة إلغاء الإلغاء أو تمديد المدة
      await db.as(A).query("update public.photo_shares set revoked_at = null where id = $1", [share]);
      expect((await db.admin.query("select revoked_at from public.photo_shares where id = $1", [share])).rows[0].revoked_at).not.toBeNull();
      expect(await db.denied(A, "update public.photo_shares set expires_at = now() + interval '30 days' where id = $1", [share])).toBe(DENIED);
      expect(await db.denied(A, "delete from public.photo_shares where id = $1", [share])).toBe(DENIED);
      const log = await db.as(A).query("select event from public.photo_share_events where share_id = $1 order by id", [share]);
      expect(log.rows.map((r) => r.event)).toEqual(["created", "viewed", "revoked"]);
    });

    it("an expired share gives no access", async () => {
      const res = await db.as(A).query<{ id: string }>(
        "insert into public.photo_shares (photo_id, shared_with, expires_at) values ($1, $2, now() + interval '2 hours') returning id",
        [photoA, OWNER],
      );
      const id = res.rows[0].id;
      expect((await db.as(OWNER).query("select name from storage.objects")).rows).toEqual([{ name: path() }]);
      // الوقت يمر (نرجّع تاريخ المشاركة 3 أيام كمدير القاعدة).
      await db.admin.query("update public.photo_shares set created_at = now() - interval '3 days', expires_at = now() - interval '1 day' where id = $1", [id]);
      expect(await db.denied(OWNER, "select public.open_shared_photo($1)", [id])).toBe(DENIED);
      expect((await db.as(OWNER).query("select name from storage.objects")).rows).toEqual([]);
      expect((await db.as(OWNER).query("select 1 from public.photo_shares")).rows).toEqual([]);
      // صاحبها ما زال يراها في سجله
      expect((await db.as(A).query("select 1 from public.photo_shares where id = $1", [id])).rows).toHaveLength(1);
    });
  });

  describe("support, plans, exercise overrides", () => {
    it("support: users write in their own thread only; the owner reads and replies", async () => {
      await db.as(A).query("insert into public.support_messages (user_id, sender, body) values ($1, 'user', 'عندي مشكلة')", [A]);
      expect(await db.denied(A, "insert into public.support_messages (user_id, sender, body) values ($1, 'user', 'x')", [B])).toBe(DENIED);
      expect(await db.denied(A, "insert into public.support_messages (user_id, sender, body) values ($1, 'owner', 'x')", [A])).toBe(DENIED);
      expect(await db.denied(A, "insert into public.support_messages (user_id, sender, sender_id, body) values ($1, 'user', $2, 'x')", [A, B])).toBe(DENIED);
      const all = await db.as(OWNER).query("select user_id from public.support_messages");
      expect(new Set(all.rows.map((r) => r.user_id))).toEqual(new Set([A, B]));
      await db.as(OWNER).query("insert into public.support_messages (user_id, sender, body) values ($1, 'owner', 'تم')", [A]);
      const thread = await db.as(A).query("select sender, body from public.support_messages where user_id = $1 order by created_at", [A]);
      expect(thread.rows.map((r) => r.sender)).toEqual(["user", "user", "owner"]);
      expect((await db.as(A).query("update public.support_messages set read_at = now() where sender = 'owner'")).rowCount).toBe(1);
      expect(await db.denied(A, "update public.support_messages set body = 'edited'")).toBe(DENIED);
      expect(await db.denied(A, "delete from public.support_messages")).toBe(DENIED);
    });

    it("plans are public to read and owner-only to write; entitlements cannot be self-granted", async () => {
      expect((await db.as(null).query("select id from public.plans")).rows).toEqual([{ id: "free" }]);
      expect(await db.denied(A, "insert into public.plans (id, name) values ('pro', '{}')")).toBe(DENIED);
      expect((await db.as(A).query("update public.plans set price_cents = 0 where id = 'free'")).rowCount).toBe(0);
      await db.as(OWNER).query("insert into public.plans (id, name, price_cents, active) values ('pro', '{\"ar\":\"برو\"}', 2900, false)");
      expect((await db.as(A).query("select id from public.plans order by id")).rows).toEqual([{ id: "free" }]); // غير المفعّلة مخفية
      expect(await db.denied(A, "insert into public.entitlements (user_id, plan_id) values ($1, 'pro')", [A])).toBe(DENIED);
      expect(await db.denied(OWNER, "insert into public.entitlements (user_id, plan_id) values ($1, 'pro')", [A])).toBe(DENIED); // بمفتاح الخدمة فقط
      expect((await db.as(A).query("select plan_id from public.entitlements")).rows).toEqual([{ plan_id: "free" }]);
    });

    it("exercise overrides: everyone reads, only the owner writes", async () => {
      expect(await db.denied(A, "insert into public.exercise_overrides (exercise_id, data) values ('bench', '{}')")).toBe(DENIED);
      await db.as(OWNER).query("insert into public.exercise_overrides (exercise_id, data) values ('bench', '{\"hidden\":true}')");
      expect((await db.as(null).query("select exercise_id from public.exercise_overrides")).rows).toEqual([{ exercise_id: "bench" }]);
      expect((await db.as(A).query("update public.exercise_overrides set data = '{}'")).rowCount).toBe(0);
      expect((await db.as(A).query("delete from public.exercise_overrides")).rowCount).toBe(0);
      expect(await db.denied(null, "delete from public.exercise_overrides")).toBe(DENIED);
    });
  });

  describe("server maintenance", () => {
    it("purge is not callable by clients and removes only rows deleted 30+ days ago", async () => {
      expect(await db.denied(A, "select private.purge_soft_deleted(30)")).toBe(DENIED);
      expect(await db.denied(null, "select private.purge_soft_deleted(30)")).toBe(DENIED);
      const mk = (id: string, deleted: string) =>
        db.admin.query(
          `insert into public.set_logs (${META_COLS}, deleted_at, session_id, exercise_id, set_index, kind, load_type, performed_at)
           values (${META(A, id)}, ${deleted}, '${uuid(900)}', 'x', 0, 'work', 'machine', now())`,
        );
      // AUD-04: المهلة تُحسب من ختم السيرفر، لا من تاريخ يرسله الجهاز.
      await mk(uuid(9101), "now()");
      await mk(uuid(9102), "now()");
      await mk(uuid(9103), "null");
      await mk(uuid(9104), "timestamptz '2001-01-01'"); // جهاز يدّعي حذفًا قديمًا: يبقى 30 يومًا من الآن
      const stamped = await db.admin.query("select id, server_deleted_at, deleted_at from public.set_logs where id = any($1) order by id", [[uuid(9101), uuid(9103), uuid(9104)]]);
      expect(stamped.rows[0].server_deleted_at).not.toBeNull();
      expect(stamped.rows[1].server_deleted_at).toBeNull();
      expect(Date.now() - new Date(stamped.rows[2].server_deleted_at).getTime()).toBeLessThan(60_000);
      // العميل لا يقدر يكتب الختم: تعديل لاحق يبقيه كما هو، والتراجع عن الحذف يمسحه.
      await db.admin.query("update public.set_logs set server_deleted_at = timestamptz '2001-01-01', client_rev = 2 where id = $1", [uuid(9104)]);
      expect(Date.now() - new Date((await db.admin.query("select server_deleted_at from public.set_logs where id = $1", [uuid(9104)])).rows[0].server_deleted_at).getTime()).toBeLessThan(60_000);
      // مرور الوقت يُحاكى بتعطيل المحفِّز (لا طريق آخر لتغيير الختم).
      await db.admin.query("set session_replication_role = replica");
      await db.admin.query("update public.set_logs set server_deleted_at = now() - interval '31 days' where id = $1", [uuid(9101)]);
      await db.admin.query("update public.set_logs set server_deleted_at = now() - interval '29 days' where id = $1", [uuid(9102)]);
      await db.admin.query("set session_replication_role = origin");
      await expect(db.admin.query("select private.purge_soft_deleted(7)")).rejects.toThrow(/at least 30 days/);
      await db.admin.query("set role service_role");
      const res = await db.admin.query("select private.purge_soft_deleted(30) as n");
      await db.admin.query("reset role");
      expect(res.rows[0].n).toBe(1);
      const left = await db.admin.query("select id from public.set_logs where id = any($1) order by id", [[uuid(9101), uuid(9102), uuid(9103)]]);
      expect(left.rows.map((r) => r.id)).toEqual([uuid(9102), uuid(9103)]);
      expect((await db.admin.query("select 1 from public.set_logs where id = $1", [uuid(9104)])).rowCount).toBe(1);
    });

    it("deleting the account removes every row the user owned", async () => {
      const victim = await db.createUser("gone@example.com");
      let n = 9500;
      for (const t of OWNED) await db.admin.query(t.insert(victim, uuid(n++)));
      await db.admin.query("delete from auth.users where id = $1", [victim]);
      for (const t of OWNED) {
        expect((await db.admin.query(`select count(*)::int as n from public.${t.table} where user_id = $1`, [victim])).rows[0].n, t.table).toBe(0);
      }
      expect((await db.admin.query("select count(*)::int as n from public.profiles where id = $1", [victim])).rows[0].n).toBe(0);
    });
  });
});
