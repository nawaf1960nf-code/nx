// Audit helper (not part of the product): a thin front for tests/e2e/auth-stub/supabase-stub.mjs.
// Adds only what the audit needs and the original stub lacks:
//   POST /auth/v1/verify       -> behaves like GoTrue's token_hash verification: returns a session for
//                                 whoever the token belongs to (here: token_hash "attacker-otp" -> user "sara",
//                                 who plays the attacker's own account).
//   POST /rest/v1/rpc/sync_push -> records the pushed rows per caller, readable at GET /__pushed (GET /__reset clears)
// Everything else is forwarded unchanged to the original stub.
//
//   node tests/e2e/auth-stub/supabase-stub.mjs 54397 &
//   node tests/e2e/security-audit/audit-stub.mjs 54398 54397 &
import { createServer, request as httpRequest } from "node:http";

const port = Number(process.argv[2] ?? 54398);
const upstream = Number(process.argv[3] ?? 54397);
const ATTACKER_ID = "0a000000-0000-4000-8000-000000000002"; // "sara" in the original stub
const NOW = "2026-12-01T08:00:00.000Z";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const tokenFor = (sub) => `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}.stub`;
const pushed = [];

function cors(req) {
  const origin = req.headers.origin;
  return origin ? { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" } : {};
}
function json(req, res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", ...cors(req) });
  res.end(JSON.stringify(body));
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks);

  if (url.pathname === "/__pushed") return json(req, res, 200, pushed);
  if (url.pathname === "/__reset") {
    pushed.length = 0;
    return json(req, res, 200, { ok: true });
  }

  if (req.method === "POST" && url.pathname === "/auth/v1/verify") {
    let body = {};
    try { body = JSON.parse(raw.toString("utf8") || "{}"); } catch { /* ignore */ }
    if (body.token_hash !== "attacker-otp") return json(req, res, 403, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" });
    const user = {
      id: ATTACKER_ID, aud: "authenticated", role: "authenticated", email: "sara@matn.test", email_confirmed_at: NOW, phone: "", confirmed_at: NOW,
      last_sign_in_at: NOW, app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: NOW, updated_at: NOW,
    };
    return json(req, res, 200, { access_token: tokenFor(ATTACKER_ID), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `refresh-${ATTACKER_ID}`, user });
  }

  if (req.method === "POST" && url.pathname === "/rest/v1/rpc/sync_push") {
    let sub = null;
    try { sub = JSON.parse(Buffer.from((req.headers.authorization ?? "").split(".")[1] ?? "", "base64url").toString("utf8")).sub; } catch { /* anon */ }
    let changes = [];
    try { changes = JSON.parse(raw.toString("utf8")).p_changes ?? []; } catch { /* ignore */ }
    if (!sub) return json(req, res, 401, { code: "PGRST301", message: "JWT required" });
    pushed.push({ as: sub, changes });
    // Accept everything, like a server whose RLS sees rows owned by the caller.
    return json(req, res, 200, changes.map((c, i) => ({ tbl: c.tbl, id: c.row?.id, status: "ok", server_rev: pushed.length * 1000 + i })));
  }

  const fwd = httpRequest({ host: "127.0.0.1", port: upstream, method: req.method, path: req.url, headers: { ...req.headers, host: `localhost:${upstream}` } }, (up) => {
    res.writeHead(up.statusCode ?? 502, up.headers);
    up.pipe(res);
  });
  fwd.on("error", () => json(req, res, 502, { message: "audit stub: upstream down" }));
  fwd.end(raw);
}).listen(port, "127.0.0.1", () => console.log(`audit stub on http://localhost:${port} -> ${upstream}`));
