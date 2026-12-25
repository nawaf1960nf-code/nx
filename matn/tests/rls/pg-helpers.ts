import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

const ROOT = path.resolve(__dirname, "../..");

export const hasPg = process.env.MATN_RLS_PG === "1";

export interface TestDb {
  admin: Client;
  name: string;
  /** ينفّذ استعلامًا كمستخدم مسجل (authenticated + auth.uid() = uid)، أو كزائر إذا uid = null. */
  as: (uid: string | null) => {
    query: <R extends Record<string, unknown> = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: R[]; rowCount: number }>;
  };
  /** ينتظر أن يفشل الاستعلام، ويرجع رمز الخطأ. */
  denied: (uid: string | null, sql: string, params?: unknown[]) => Promise<string>;
  createUser: (email: string, opts?: { confirmed?: boolean; meta?: Record<string, unknown> }) => Promise<string>;
  close: () => Promise<void>;
}

/** قاعدة جديدة لكل ملف اختبار: محاكاة سوبابيس + كل الترحيلات بترتيبها كما ستُطبق على المشروع الحقيقي. */
export async function createTestDb(label: string): Promise<TestDb> {
  const name = `matn_${label}_${process.pid}_${Date.now()}`;
  const boot = new Client();
  await boot.connect();
  await boot.query(`create database ${name}`);
  await boot.end();

  const admin = new Client({ database: name });
  await admin.connect();
  await admin.query(readFileSync(path.join(ROOT, "tests/rls/supabase-stub.sql"), "utf8"));
  const dir = path.join(ROOT, "supabase/migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    try {
      await admin.query(readFileSync(path.join(dir, file), "utf8"));
    } catch (err) {
      throw new Error(`migration ${file} failed: ${(err as Error).message}`);
    }
  }

  const as: TestDb["as"] = (uid) => ({
    query: async (sql, params = []) => {
      // اتصال واحد، معاملة لكل استعلام: الدور والهوية محليان للمعاملة مثل PostgREST.
      await admin.query("begin");
      try {
        await admin.query(`set local role ${uid ? "authenticated" : "anon"}`);
        await admin.query("select set_config('request.jwt.claims', $1, true)", [
          uid ? JSON.stringify({ sub: uid, role: "authenticated" }) : JSON.stringify({ role: "anon" }),
        ]);
        const res = await admin.query(sql, params);
        await admin.query("commit");
        return { rows: res.rows, rowCount: res.rowCount ?? 0 };
      } catch (err) {
        await admin.query("rollback");
        throw err;
      }
    },
  });

  const denied: TestDb["denied"] = async (uid, sql, params) => {
    try {
      await as(uid).query(sql, params);
    } catch (err) {
      return (err as { code?: string }).code ?? "error";
    }
    throw new Error(`expected to be denied but succeeded: ${sql}`);
  };

  const createUser: TestDb["createUser"] = async (email, opts = {}) => {
    const res = await admin.query(
      "insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3) returning id",
      [email, opts.confirmed === false ? null : new Date().toISOString(), JSON.stringify(opts.meta ?? {})],
    );
    return res.rows[0].id as string;
  };

  return {
    admin,
    name,
    as,
    denied,
    createUser,
    close: async () => {
      await admin.end();
      const drop = new Client();
      await drop.connect();
      await drop.query(`drop database if exists ${name} with (force)`);
      await drop.end();
    },
  };
}

/** رموز بوستجرس: 42501 = لا صلاحية (جدول/عمود/سياسة)، 23505 = معرّف مكرر. */
export const DENIED = "42501";
