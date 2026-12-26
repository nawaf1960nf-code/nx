// خادم وهمي صغير يقلّد ما يكفي من واجهتي سوبابيس (GoTrue + PostgREST) لتجربة مسارات الحساب والإدارة
// على بناء الإنتاج بلا مشروع حقيقي. **ليس سوبابيس**: لا RLS ولا تحقق توقيع؛ يثبت فقط أن شيفرتنا
// (proxy.ts، مسارات /api، الواجهة) تتصرف صحيحًا مع ردود بالشكل المتوقع. RLS الحقيقية تُختبر في tests/rls.
//
//   node tests/e2e/auth-stub/supabase-stub.mjs 54399
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 54399);

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export const tokenFor = (sub) => `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}.stub`;

const NOW = "2026-12-01T08:00:00.000Z";
const USERS = {
  owner: { id: "0a000000-0000-4000-8000-000000000001", email: "owner@matn.test", password: "Owner-Sabah-47", role: "owner", full_name: "صاحب الموقع", phone: "+966500000001", birth_date: "1990-05-01", sex: "male" },
  sara: { id: "0a000000-0000-4000-8000-000000000002", email: "sara@matn.test", password: "Tamreen-Sabah-47", role: "user", full_name: "سارة القحطاني", phone: "+966512345678", birth_date: "1996-03-14", sex: "female" },
  blocked: { id: "0a000000-0000-4000-8000-000000000003", email: "blocked@matn.test", password: "Blocked-Sabah-47", role: "user", full_name: "حساب معطل", phone: null, birth_date: null, sex: null, disabled_at: NOW },
};
const byId = Object.fromEntries(Object.values(USERS).map((u) => [u.id, u]));
const settings = { id: true, signup_open: true, indexing_allowed: false, updated_at: NOW };
const overrides = [{ exercise_id: "barbell-bench-press", data: { nameAr: "ضغط البار على المقعد", youtubeId: "dQw4w9WgXcQ" }, updated_at: NOW }];
const audit = [
  { id: 3, at: "2026-12-20T10:00:00.000Z", action: "settings.update", target_user_id: null, details: {} },
  { id: 2, at: "2026-12-18T09:30:00.000Z", action: "account.disable", target_user_id: USERS.blocked.id, details: {} },
  { id: 1, at: "2026-12-10T12:00:00.000Z", action: "exercise.upsert", target_user_id: null, details: {} },
];
const calls = [];
// مفاتيح التشفير الملفوفة (public.user_keys) وما رُفع بالمزامنة، لكل مستخدم. في الذاكرة فقط.
const userKeys = {};
const pushed = [];

const authUser = (u) => ({
  id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: NOW, phone: "", confirmed_at: NOW, last_sign_in_at: NOW,
  app_metadata: { provider: "email", providers: ["email"] }, user_metadata: { full_name: u.full_name }, identities: [], created_at: NOW, updated_at: NOW,
});
const profile = (u) => ({ id: u.id, full_name: u.full_name, phone: u.phone, birth_date: u.birth_date, sex: u.sex, locale: "ar", role: u.role, disabled_at: u.disabled_at ?? null, created_at: NOW });
const session = (u) => ({ access_token: tokenFor(u.id), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `refresh-${u.id}`, user: authUser(u) });

function who(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
  if (!m) return null;
  try {
    const payload = JSON.parse(Buffer.from(m[1].split(".")[1] ?? "", "base64url").toString("utf8"));
    return byId[payload.sub] ?? null;
  } catch {
    return null; // المفتاح العام أو مفتاح الخدمة: ليس مستخدمًا
  }
}
const isService = (req) => (req.headers.apikey ?? "") === "stub-service-role-key";

function send(req, res, status, body, extra = {}) {
  const origin = req.headers.origin;
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" } : {}),
    ...extra,
  });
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
  const path = url.pathname;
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
  // سجل النداءات بلا أي قيمة حساسة: المسار ومن نادى فقط (للاختبار).
  calls.push({ method: req.method, path, as: me ? me.role : isService(req) ? "service" : "anon" });
  const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");
  const rows = (list) => (single ? (list.length ? send(req, res, 200, list[0]) : send(req, res, 406, { code: "PGRST116", message: "0 rows", details: "The result contains 0 rows" })) : send(req, res, 200, list));

  if (path === "/__calls") return send(req, res, 200, calls);
  if (path === "/__pushed") return send(req, res, 200, pushed);
  if (path === "/__reset") {
    pushed.length = 0;
    for (const k of Object.keys(userKeys)) delete userKeys[k];
    return send(req, res, 200, { ok: true });
  }

  // ---------- GoTrue ----------
  if (path === "/auth/v1/user" && req.method === "GET") return me ? send(req, res, 200, authUser(me)) : send(req, res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
  if (path === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
    const u = Object.values(USERS).find((x) => x.email === body.email && x.password === body.password);
    return u ? send(req, res, 200, session(u)) : send(req, res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
  }
  if (path === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
    const u = Object.values(USERS).find((x) => `refresh-${x.id}` === body.refresh_token);
    return u ? send(req, res, 200, session(u)) : send(req, res, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
  }
  // التسجيل العام مغلق في المشروع الحقيقي (docs/setup-accounts.md): الحساب يُنشأ بمفتاح الخدمة فقط.
  if (path === "/auth/v1/admin/users" && req.method === "POST") {
    if (!isService(req)) return send(req, res, 403, { code: 403, error_code: "not_admin", msg: "forbidden" });
    if (Object.values(USERS).some((x) => x.email === body.email)) return send(req, res, 422, { code: 422, error_code: "email_exists", msg: "A user with this email address has already been registered" });
    return send(req, res, 200, { id: "0a000000-0000-4000-8000-0000000000ff", aud: "authenticated", role: "authenticated", email: body.email, app_metadata: {}, user_metadata: body.user_metadata ?? {}, identities: [], created_at: NOW, updated_at: NOW });
  }
  // روابط البريد: الرمز "confirm-<اسم>" لتأكيد الإيميل و"recover-<اسم>" للاسترجاع. أي شيء آخر منتهٍ.
  if (path === "/auth/v1/verify" && req.method === "POST") {
    const m = /^(confirm|recover)-([a-z]+)$/.exec(String(body.token_hash ?? ""));
    const u = m ? USERS[m[2]] : null;
    const typeOk = m && (m[1] === "recover" ? body.type === "recovery" : body.type === "signup" || body.type === "email");
    return u && typeOk ? send(req, res, 200, session(u)) : send(req, res, 403, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" });
  }
  if (path === "/auth/v1/signup") return send(req, res, 422, { code: 422, error_code: "signup_disabled", msg: "Signups not allowed for this instance" });
  if (path === "/auth/v1/signup-old") return send(req, res, 200, { id: "0a000000-0000-4000-8000-0000000000ff", aud: "authenticated", role: "authenticated", email: body.email, confirmation_sent_at: NOW, app_metadata: {}, user_metadata: {}, identities: [], created_at: NOW, updated_at: NOW });
  if (path === "/auth/v1/recover" || path === "/auth/v1/resend") return send(req, res, 200, {});
  if (path === "/auth/v1/logout") return send(req, res, 204);
  if (path.startsWith("/auth/v1/admin/users/")) {
    if (!isService(req)) return send(req, res, 403, { code: 403, error_code: "not_admin", msg: "forbidden" });
    const u = byId[path.split("/").pop()];
    return u ? send(req, res, 200, authUser(u)) : send(req, res, 404, { code: 404, error_code: "user_not_found", msg: "User not found" });
  }

  // ---------- PostgREST: دوال ----------
  if (path.startsWith("/rest/v1/rpc/")) {
    const fn = path.slice("/rest/v1/rpc/".length);
    const ownerOnly = () => (me?.role === "owner" ? null : send(req, res, 403, { code: "42501", message: "forbidden" }));
    if (fn === "public_app_flags") return send(req, res, 200, [{ signup_open: settings.signup_open, indexing_allowed: settings.indexing_allowed }]);
    if (fn === "rate_limit_peek") return isService(req) ? send(req, res, 200, [{ allowed: true, remaining: 99, retry_after_seconds: 0 }]) : send(req, res, 403, { code: "42501", message: "permission denied" });
    if (fn === "rate_limit_hit") return isService(req) ? send(req, res, 200, [{ allowed: true, remaining: 99, retry_after_seconds: 0 }]) : send(req, res, 403, { code: "42501", message: "permission denied" });
    if (fn === "set_my_phone") {
      if (!me) return send(req, res, 401, { code: "PGRST301", message: "JWT required" });
      me.phone = body.p_phone ?? null;
      return send(req, res, 200, "ok");
    }
    if (fn === "sync_push" && me) {
      const changes = body.p_changes ?? [];
      pushed.push({ as: me.id, changes });
      return send(req, res, 200, changes.map((c, i) => ({ tbl: c.tbl, id: c.row?.id, status: "ok", server_rev: pushed.length * 1000 + i })));
    }
    if (fn === "expired_photo_shares") return send(req, res, 200, []);
    if (fn === "sync_pull" || fn === "sync_push") return me ? send(req, res, 200, []) : send(req, res, 401, { code: "PGRST301", message: "JWT required" });
    if (fn === "support_recipient") return send(req, res, 200, me ? USERS.owner.id : null);
    if (fn === "admin_stats") return ownerOnly() ?? send(req, res, 200, { accounts: 3, confirmed: 3, disabled: 1, new_7d: 1, new_30d: 3, active_7d: 2, workouts: 41, workouts_7d: 9, sets: 612, active_photo_shares: 0 });
    if (fn === "admin_list_accounts")
      return ownerOnly() ?? send(req, res, 200, Object.values(USERS).map((u) => ({ id: u.id, email: u.email, full_name: u.full_name, phone: u.phone, birth_date: u.birth_date, sex: u.sex, role: u.role, disabled_at: u.disabled_at ?? null, created_at: NOW, last_sign_in_at: u.disabled_at ? null : NOW, email_confirmed: true })));
    if (fn === "admin_set_account_disabled") return ownerOnly() ?? send(req, res, 200, null);
    if (fn === "staff_list_photo_shares") return send(req, res, 200, []);
    return send(req, res, 404, { code: "PGRST202", message: `no function ${fn}` });
  }

  // ---------- PostgREST: جداول (ما تحتاجه الصفحات فقط) ----------
  if (path.startsWith("/rest/v1/")) {
    const table = path.slice("/rest/v1/".length);
    if (!me && !isService(req)) return rows([]);
    if (table === "profiles") {
      if (req.method === "PATCH" && me) {
        for (const k of ["full_name", "phone", "birth_date", "sex"]) if (k in body) me[k] = body[k];
        return rows([profile(me)]);
      }
      const id = (url.searchParams.get("id") ?? "").replace(/^eq\./, "");
      const target = isService(req) || me?.role === "owner" || me?.id === id ? byId[id] : null;
      return rows(target ? [profile(target)] : []);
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
    if (table === "app_settings") {
      if (req.method === "PATCH" && me?.role === "owner") Object.assign(settings, body);
      return rows(me?.role === "owner" || req.method === "GET" ? [settings] : []);
    }
    if (table === "exercise_overrides") return rows(overrides);
    if (table === "audit_log") return req.method === "POST" ? send(req, res, 201, []) : rows(me?.role === "owner" ? audit : []);
    if (table === "entitlements" || table === "photo_shares" || table === "photo_share_events" || table === "progress_photos" || table === "support_messages") return rows([]);
    // جداول بيانات المستخدم: الخادم الوهمي لا يحمل أي بيانات تمرين.
    return rows([]);
  }
  return send(req, res, 404, { message: "stub: unknown path" });
}).listen(port, "127.0.0.1", () => console.log(`supabase stub on http://localhost:${port}`));
