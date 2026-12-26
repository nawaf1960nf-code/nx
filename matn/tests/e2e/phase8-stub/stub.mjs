// خادم وهمي للمرحلة 8: واجهة GoTrue + PostgREST مصغّرة مثل tests/e2e/auth-stub، لكن دوال الشريك والمدرب
// (partner_* / trainer_*) تُنفَّذ فعليًا على PostgreSQL محلي مؤقت طُبّقت عليه ترحيلات supabase/migrations كما هي،
// بدور authenticated وهوية المستخدم في request.jwt.claims (مثل PostgREST). فاختبارات المتصفح تمر بالدوال الحقيقية.
// **ليس سوبابيس**: لا تحقق توقيع JWT، والمزامنة هنا تُقبل ولا تُخزَّن؛ بيانات التمرين على السيرفر تُزرع مباشرة (/__reset).
//
//   bash tests/e2e/phase8-stub/run.sh        (يشغّل PostgreSQL مؤقتًا ثم هذا الخادم)
import { createServer } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const port = Number(process.argv[2] ?? 54398);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const DB = "matn_p8_e2e";

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const tokenFor = (sub) => `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}.stub`;
const NOW = "2026-12-01T08:00:00.000Z";
const uid = (n) => `0b000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const USERS = {
  sara: { id: uid(1), email: "sara@matn.test", password: "Tamreen-Sabah-47", role: "user", full_name: "سارة القحطاني", sex: "female" },
  noura: { id: uid(2), email: "noura@matn.test", password: "Shareeka-Sabah-47", role: "user", full_name: "نورة العتيبي", sex: "female" },
  coach: { id: uid(3), email: "coach@matn.test", password: "Mudarrib-Sabah-47", role: "user", full_name: "خالد المدرب", sex: "male" },
  other: { id: uid(4), email: "other@matn.test", password: "Ghareeb-Sabah-47", role: "user", full_name: "غريب الدار", sex: "male" },
};
const byId = Object.fromEntries(Object.values(USERS).map((u) => [u.id, u]));
const userKeys = {};

/* ---------- PostgreSQL ---------- */

const boot = new pg.Client({ database: "postgres" });
await boot.connect();
await boot.query(`drop database if exists ${DB}`);
await boot.query(`create database ${DB}`);
await boot.end();
const db = new pg.Client({ database: DB });
await db.connect();
await db.query(readFileSync(path.join(ROOT, "tests/rls/supabase-stub.sql"), "utf8"));
const migrations = path.join(ROOT, "supabase/migrations");
for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) await db.query(readFileSync(path.join(migrations, file), "utf8"));
for (const u of Object.values(USERS)) {
  await db.query("insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)", [u.id, u.email, JSON.stringify({ full_name: u.full_name })]);
}

const P8_TABLES = ["partner_invites", "partner_links", "partner_shares", "partner_events", "trainer_profiles", "trainer_invites", "trainer_links", "trainer_shared_weights", "trainer_comments", "trainer_proposals", "trainer_events"];
const meta = "device_id, client_rev, server_rev, created_at, updated_at, server_updated_at";

/** يمسح حالة الشريك/المدرب ويزرع بيانات سارة على «السيرفر» كما لو رفعها جهازها: جلسات ومجموعات وبرنامج، ومعها بيانات خاصة لا يجوز أن تظهر لأحد. */
async function reset() {
  await db.query(`truncate ${P8_TABLES.map((t) => `public.${t}`).join(", ")}, private.invite_attempts cascade`);
  await db.query("delete from public.set_logs; delete from public.workout_sessions; delete from public.user_records; delete from public.body_metrics; delete from public.cycle_logs");
  // «تمرّن اليوم» يُحسب بتوقيت صاحب البيانات كما أرسله جهازه (ترحيل 000800). متصفح الاختبار بتوقيت UTC: نثبّته لكل الحسابات
  // حتى لا تتغير النتيجة حسب ساعة التشغيل. حدود اليوم (سقوف المرحلة 8) تُصفَّر مع كل إعادة.
  await db.query("delete from private.p8_quota");
  for (const u of Object.values(USERS)) await db.query("insert into private.user_tz (user_id, offset_min) values ($1, 0) on conflict (user_id) do update set offset_min = 0", [u.id]);
  const sara = USERS.sara.id;
  // اليوم (قبل 25 دقيقة)، أمس ظهرًا، وقبل ثلاثة أيام ظهرًا (بتوقيت UTC، وهو توقيت متصفح الاختبار): سلسلة = يومان.
  const midnight = new Date();
  midnight.setUTCHours(0, 0, 0, 0);
  const sessions = [
    { n: 11, at: new Date(Date.now() - 25 * 60_000), title: "يوم الدفع", note: "SECRET-NOTE ركبتي تؤلمني" },
    { n: 12, at: new Date(midnight.getTime() - 12 * 3600_000), title: "يوم السحب", note: "SECRET-NOTE نوم سيئ" },
    { n: 13, at: new Date(midnight.getTime() - 60 * 3600_000), title: "يوم الأرجل", note: null },
  ];
  for (const s of sessions) {
    const at = s.at;
    const end = new Date(at.getTime() + 20 * 60_000);
    await db.query(
      `insert into public.workout_sessions (id, user_id, ${meta}, title, started_at, ended_at, status, readiness, note, program_id, day_id, week_index)
       values ($1, $2, 'dev', 1, 0, $3, $3, now(), $4, $3, $5, 'done', $6, $7, 'e2e-prog', 'day-a', 1)`,
      [uid(s.n), sara, at.toISOString(), s.title, end.toISOString(), JSON.stringify({ sleep: 2, soreness: 4 }), s.note],
    );
    for (let i = 0; i < 3; i++) {
      await db.query(
        `insert into public.set_logs (id, user_id, ${meta}, session_id, exercise_id, set_index, kind, load_type, weight_g, reps, rir, machine_label, performed_at, is_pr)
         values ($1, $2, 'dev', 1, 0, $3, $3, now(), $4, $5, $6, 'work', 'barbell_total', $7, 5, 2, 'SECRET-MACHINE', $3, $8)`,
        [uid(s.n * 100 + i), sara, at.toISOString(), uid(s.n), i < 2 ? "barbell-bench-press-medium-grip" : "barbell-squat", i, 60000 + i * 2500, s.n === 11 && i === 1],
      );
    }
  }
  const program = {
    id: "e2e-prog", daysPerWeek: 3, title: { ar: "برنامج سارة", en: "Sara's program" },
    // حقول نصية ومفاتيح زائدة كما قد يرفعها الجهاز: لا يجوز أن تصل للمدرب (P8-01).
    summary: { ar: "SECRET-SUMMARY ملخص خاص", en: "" }, tips: [{ title: { ar: "SECRET-TIP", en: "" }, body: { ar: "SECRET-TIP", en: "" } }], extraFromDevice: { injuries: "SECRET-EXTRA-KEY" },
    days: [
      { id: "day-a", name: { ar: "اليوم أ", en: "Day A" }, coachNote: { ar: "SECRET-DAY-NOTE", en: "" }, blocks: [{ items: [
        { id: "it-bench", exerciseId: "barbell-bench-press-medium-grip", sets: 3, target: { kind: "reps", min: 6, max: 8 }, restSec: 120, alternativeIds: [], note: { ar: "SECRET-ITEM-NOTE كتفي يؤلمني", en: "" } },
        { id: "it-squat", exerciseId: "barbell-squat", sets: 3, target: { kind: "reps", min: 5, max: 5 } },
      ] }] },
    ],
  };
  await db.query(
    `insert into public.user_records (id, user_id, ${meta}, kind, data) values
       ($1, $2, 'dev', 1, 0, now(), now(), now(), 'userPrograms', $3),
       ($4, $2, 'dev', 1, 0, now(), now(), now(), 'settings', $5),
       ($6, $2, 'dev', 1, 0, now(), now(), now(), 'nutritionLogs', $7)`,
    [uid(21), sara, JSON.stringify({ active: true, startedOn: "2026-12-01", weekOrder: null, program }), uid(22), JSON.stringify({ onboarding: { injuries: "SECRET-ONBOARDING" } }), uid(23), JSON.stringify({ note: "SECRET-NUTRITION" })],
  );
  const ENC = "v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAA";
  await db.query(`insert into public.body_metrics (id, user_id, ${meta}, measured_on, measured_at, enc) values ($1, $2, 'dev', 1, 0, now(), now(), now(), '1970-01-01', '1970-01-01T00:00:00Z', $3)`, [uid(24), sara, ENC]);
  await db.query(`insert into public.cycle_logs (id, user_id, ${meta}, logged_on, kind, enc) values ($1, $2, 'dev', 1, 0, now(), now(), now(), '1970-01-01', 'note', $3)`, [uid(25), sara, ENC]);
}
await reset();

/** نداء دالة كما يفعل PostgREST: معاملة، دور authenticated، والهوية في request.jwt.claims. */
let chain = Promise.resolve();
function rpc(fn, args, userId) {
  const run = async () => {
    const names = Object.keys(args);
    if (!/^(partner|trainer)_[a-z_]+$/.test(fn) || names.some((n) => !/^p_[a-z_]+$/.test(n))) throw Object.assign(new Error("bad call"), { code: "PGRST202" });
    const values = names.map((n) => (args[n] !== null && typeof args[n] === "object" ? JSON.stringify(args[n]) : args[n]));
    const list = names.map((n, i) => `${n} => $${i + 1}${args[n] !== null && typeof args[n] === "object" ? "::jsonb" : ""}`).join(", ");
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
      const res = await db.query(`select public.${fn}(${list}) as r`, values);
      await db.query("commit");
      return res.rows[0].r;
    } catch (err) {
      await db.query("rollback");
      throw err;
    }
  };
  // اتصال واحد: النداءات تُنفَّذ واحدًا بعد واحد.
  const next = chain.then(run, run);
  chain = next.catch(() => undefined);
  return next;
}

/* ---------- HTTP ---------- */

const authUser = (u) => ({
  id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: NOW, phone: "", confirmed_at: NOW, last_sign_in_at: NOW,
  app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { full_name: u.full_name }, identities: [], created_at: NOW, updated_at: NOW,
});
const profile = (u) => ({ id: u.id, full_name: u.full_name, phone: null, birth_date: null, sex: u.sex, locale: "ar", role: u.role, disabled_at: null, created_at: NOW });
const session = (u) => ({ access_token: tokenFor(u.id), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `refresh-${u.id}`, user: authUser(u) });

function who(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
  if (!m) return null;
  try {
    return byId[JSON.parse(Buffer.from(m[1].split(".")[1] ?? "", "base64url").toString("utf8")).sub] ?? null;
  } catch {
    return null;
  }
}
const isService = (req) => (req.headers.apikey ?? "") === "stub-service-role-key";

function send(req, res, status, body) {
  const origin = req.headers.origin;
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" } : {}) });
  res.end(body === undefined ? "" : JSON.stringify(body));
}
async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    return {};
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const p = url.pathname;
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": req.headers.origin ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
      "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
    });
    return res.end();
  }
  const body = req.method === "GET" || req.method === "HEAD" ? {} : await readBody(req);
  const me = who(req);
  const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");
  const rows = (list) => (single ? (list.length ? send(req, res, 200, list[0]) : send(req, res, 406, { code: "PGRST116", message: "0 rows" })) : send(req, res, 200, list));

  try {
    if (p === "/__reset") {
      await (chain = chain.then(reset, reset));
      return send(req, res, 200, { ok: true });
    }
    // للاختبار فقط: محتوى جداول المرحلة 8 كما هي في القاعدة (للتأكد مما خُزّن فعلًا).
    if (p === "/__table") {
      const t = url.searchParams.get("name") ?? "";
      if (!P8_TABLES.includes(t)) return send(req, res, 404, {});
      return send(req, res, 200, (await db.query(`select * from public.${t}`)).rows);
    }

    if (p === "/auth/v1/user" && req.method === "GET") return me ? send(req, res, 200, authUser(me)) : send(req, res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
    if (p === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      const u = Object.values(USERS).find((x) => x.email === body.email && x.password === body.password);
      return u ? send(req, res, 200, session(u)) : send(req, res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
    }
    if (p === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
      const u = Object.values(USERS).find((x) => `refresh-${x.id}` === body.refresh_token);
      return u ? send(req, res, 200, session(u)) : send(req, res, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
    }
    if (p === "/auth/v1/logout") return send(req, res, 204);
    if (p.startsWith("/auth/v1/")) return send(req, res, 404, { code: 404, msg: "stub: not supported" });

    if (p.startsWith("/rest/v1/rpc/")) {
      const fn = p.slice("/rest/v1/rpc/".length);
      if (fn === "public_app_flags") return send(req, res, 200, [{ signup_open: false, indexing_allowed: false }]);
      if (fn === "rate_limit_peek" || fn === "rate_limit_hit") return isService(req) ? send(req, res, 200, [{ allowed: true, remaining: 99, retry_after_seconds: 0 }]) : send(req, res, 403, { code: "42501", message: "permission denied" });
      if (fn.startsWith("partner_") || fn.startsWith("trainer_")) {
        if (!me) return send(req, res, 401, { code: "PGRST301", message: "JWT required" });
        try {
          return send(req, res, 200, await rpc(fn, body, me.id));
        } catch (err) {
          const code = err.code ?? "XX000";
          return send(req, res, code === "42501" ? 403 : code === "PGRST202" ? 404 : 400, { code, message: "stub: database error" });
        }
      }
      if (fn === "sync_push" && me) return send(req, res, 200, (body.p_changes ?? []).map((c, i) => ({ tbl: c.tbl, id: c.row?.id, status: "ok", server_rev: Date.now() + i })));
      if (fn === "sync_pull") return me ? send(req, res, 200, []) : send(req, res, 401, { code: "PGRST301", message: "JWT required" });
      if (fn === "support_recipient") return send(req, res, 200, null);
      if (fn === "expired_photo_shares" || fn === "staff_list_photo_shares") return send(req, res, 200, []);
      return send(req, res, 404, { code: "PGRST202", message: `no function ${fn}` });
    }

    if (p.startsWith("/rest/v1/")) {
      const table = p.slice("/rest/v1/".length);
      if (table === "profiles") {
        const id = (url.searchParams.get("id") ?? "").replace(/^eq\./, "");
        return rows((isService(req) || me?.id === id) && byId[id] ? [profile(byId[id])] : []);
      }
      if (table === "user_keys") {
        if (!me) return rows([]);
        if (req.method === "POST") {
          if (userKeys[me.id]) return send(req, res, 409, { code: "23505", message: "duplicate key" });
          userKeys[me.id] = { user_id: me.id, version: 1, ...body };
          return send(req, res, 201, [userKeys[me.id]]);
        }
        if (req.method === "PATCH" && userKeys[me.id]) Object.assign(userKeys[me.id], body);
        return rows(userKeys[me.id] ? [userKeys[me.id]] : []);
      }
      // جداول المرحلة 8 بلا أي صلاحية مباشرة للعميل (تثبتها tests/rls)؛ هنا ترجع فارغة مثل أي جدول آخر.
      return rows([]);
    }
    return send(req, res, 404, { message: "stub: unknown path" });
  } catch {
    return send(req, res, 500, { message: "stub: internal error" });
  }
}).listen(port, "127.0.0.1", () => console.log(`phase8 stub on http://localhost:${port}`));
