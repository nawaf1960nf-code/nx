import { expect, request as pwRequest, test, type APIRequestContext } from "@playwright/test";
import { collectProblems, cspViolations, P8_SECRETS, P8_STUB, P8_USERS, signIn } from "../phase8-stub/helpers";

/**
 * Second independent audit — phase 8 HTTP surface (/api/partner/**, /api/trainer/**) on the accounts build wired to
 * tests/e2e/phase8-stub (real migration functions on local PostgreSQL; NOT Supabase: no JWT signature check).
 * How to run: tests/e2e/security-audit2/README.md. All tests assert the secure behaviour and pass today,
 * except the ones titled "[OPEN …]" which pin a finding's current behaviour.
 */

const enabled = process.env.MATN_AUDIT2_P8 === "1";
const PORT = process.env.PORT ?? "3271";
const ORIGIN = `http://localhost:${PORT}`;
const UUID0 = "00000000-0000-4000-8000-000000000000";
let ipSeq = 0;

async function ctx(who?: { email: string; password: string }): Promise<APIRequestContext> {
  const c = await pwRequest.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN, "x-real-ip": `198.51.100.${(ipSeq++ % 200) + 1}` } });
  if (who) {
    const res = await c.post("/api/auth/login", { data: { email: who.email, password: who.password } });
    expect(res.status(), `login ${who.email}`).toBe(200);
  }
  return c;
}

const ROUTES: [string, string, unknown][] = [
  ["GET", "/api/partner", undefined],
  ["POST", "/api/partner/invite", { shares: { today: true, streak: true, summary: true, prs: true } }],
  ["DELETE", "/api/partner/invite", { inviteId: UUID0 }],
  ["POST", "/api/partner/accept", { code: "ABCDEFGHJKLM", shares: { today: false, streak: false, summary: false, prs: false } }],
  ["PATCH", "/api/partner/link", { linkId: UUID0, shares: { today: true, streak: true, summary: true, prs: true } }],
  ["DELETE", "/api/partner/link", { linkId: UUID0 }],
  ["GET", "/api/trainer", undefined],
  ["POST", "/api/trainer", { name: "Coach" }],
  ["POST", "/api/trainer/invite", {}],
  ["DELETE", "/api/trainer/invite", { inviteId: UUID0 }],
  ["PUT", "/api/trainer/accept", { code: "ABCDEFGHJKLM" }],
  ["POST", "/api/trainer/accept", { code: "ABCDEFGHJKLM", consent: true, shareBodyWeight: false }],
  ["GET", `/api/trainer/client?link=${UUID0}`, undefined],
  ["POST", "/api/trainer/comment", { linkId: UUID0, sessionId: UUID0, body: "x" }],
  ["DELETE", "/api/trainer/comment", { commentId: UUID0 }],
  ["POST", "/api/trainer/proposal", { linkId: UUID0, base: "current", title: "t", note: null, adjustments: [] }],
  ["DELETE", "/api/trainer/proposal", { proposalId: UUID0 }],
  ["PATCH", "/api/trainer/proposal", { proposalId: UUID0, accept: true }],
  ["GET", "/api/trainer/mine", undefined],
  ["PATCH", "/api/trainer/mine", { linkId: UUID0, shareBodyWeight: true }],
  ["PUT", "/api/trainer/mine", { linkId: UUID0, rows: [] }],
  ["DELETE", "/api/trainer/mine", { linkId: UUID0 }],
];

const call = (c: APIRequestContext, method: string, url: string, data?: unknown, headers: Record<string, string> = {}) =>
  c.fetch(url, { method, data: data === undefined ? undefined : data, headers: data === undefined ? headers : { "content-type": "application/json", ...headers } });

test.describe("audit2: phase 8 routes", () => {
  test.skip(!enabled, "needs the phase-8 stub build (README.md)");
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ playwright }) => {
    const c = await playwright.request.newContext();
    await c.get(`${P8_STUB}/__reset`);
    await c.dispose();
  });

  test("every partner/trainer route and method refuses a visitor with 401 and no data, with no-store", async () => {
    const anon = await ctx();
    for (const [method, url, body] of ROUTES) {
      const res = await call(anon, method, url, body);
      expect(res.status(), `${method} ${url}`).toBe(401);
      expect(await res.json(), `${method} ${url}`).toEqual({ ok: false, error: "unauthenticated" });
      expect(res.headers()["cache-control"], `${method} ${url}`).toContain("no-store");
    }
    // a forged, unsigned cookie-less bearer header is not a session
    const res = await anon.get("/api/trainer", { headers: { authorization: "Bearer x.y.z" } });
    expect(res.status()).toBe(401);
    await anon.dispose();
  });

  test("a signed-in session is refused from another origin, from Origin: null, cross-site fetch metadata, and (for writes) with no Origin at all; non-JSON bodies are refused", async () => {
    const sara = await ctx(P8_USERS.sara);
    const cookies = (await sara.storageState()).cookies;
    const bare = await pwRequest.newContext({ baseURL: ORIGIN, storageState: { cookies, origins: [] } });
    for (const [method, url, body] of ROUTES) {
      const evil = await call(bare, method, url, body, { origin: "https://evil.example" });
      expect(evil.status(), `evil origin ${method} ${url}`).toBe(403);
      expect(evil.headers()["access-control-allow-origin"], `${method} ${url}`).toBeUndefined();
      expect((await call(bare, method, url, body, { origin: "null" })).status(), `null origin ${method} ${url}`).toBe(403);
      expect((await call(bare, method, url, body, { origin: ORIGIN, "sec-fetch-site": "cross-site" })).status(), `cross-site ${method} ${url}`).toBe(403);
      if (method !== "GET") {
        expect((await call(bare, method, url, body)).status(), `no origin ${method} ${url}`).toBe(403);
      }
    }
    // An HTML form can only send these content types cross-site. Routes that read a body refuse them (415).
    // (POST /api/trainer/invite reads no body, so it has only the Origin check: noted in AUDIT2.md, P8-08.)
    for (const [method, url, body] of ROUTES.filter(([m, u]) => (m === "POST" && u === "/api/partner/invite") || (m === "POST" && u === "/api/trainer/comment") || (m === "PATCH" && u === "/api/trainer/proposal"))) {
      for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
        const r = await bare.fetch(url, { method, headers: { origin: ORIGIN, "content-type": type }, data: JSON.stringify(body) });
        expect(r.status(), `${type} ${method} ${url}`).toBe(415);
      }
    }
    // preflight from another origin gets no permission
    const pre = await bare.fetch("/api/partner/accept", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
    expect(pre.status()).toBe(403);
    await bare.dispose();
    await sara.dispose();
  });

  test("input validation: unknown keys, wrong types, oversized bodies, too many adjustments, and __proto__ are rejected before the database", async () => {
    const coach = await ctx(P8_USERS.coach);
    const bad: [string, string, string][] = [
      ["POST", "/api/partner/invite", '{"shares":{"today":true,"streak":true,"summary":true,"prs":true},"extra":1}'],
      ["POST", "/api/partner/invite", '{"shares":{"today":"yes","streak":true,"summary":true,"prs":true}}'],
      ["POST", "/api/partner/invite", '{"shares":{"today":true,"streak":true,"summary":true,"prs":true,"notes":true}}'],
      ["POST", "/api/partner/accept", '{"code":"ABCDEFGHJKL","shares":{"today":false,"streak":false,"summary":false,"prs":false}}'],
      ["POST", "/api/partner/accept", '{"code":{"$ne":""},"shares":{"today":false,"streak":false,"summary":false,"prs":false}}'],
      ["PATCH", "/api/partner/link", '{"linkId":"1 or 1=1","shares":{"today":true,"streak":true,"summary":true,"prs":true}}'],
      ["POST", "/api/trainer", '{"name":"x"}'],
      ["POST", "/api/trainer", '{"name":"Coach","__proto__":{"isOwner":true}}'],
      ["POST", "/api/trainer", '{"name":"Coach","role":"owner"}'],
      ["POST", "/api/trainer/accept", '{"code":"ABCDEFGHJKLM","consent":false,"shareBodyWeight":false}'],
      ["POST", "/api/trainer/accept", '{"code":"ABCDEFGHJKLM","shareBodyWeight":false}'],
      ["POST", "/api/trainer/comment", `{"linkId":"${UUID0}","sessionId":"${UUID0}","body":"${"x".repeat(1001)}"}`],
      ["POST", "/api/trainer/proposal", `{"linkId":"${UUID0}","base":"builtin:../../etc","title":"t","note":null,"adjustments":[]}`],
      ["POST", "/api/trainer/proposal", `{"linkId":"${UUID0}","base":"current","title":"t","note":null,"adjustments":[{"dayId":"d","itemId":"i","sets":21}]}`],
      ["POST", "/api/trainer/proposal", `{"linkId":"${UUID0}","base":"current","title":"t","note":null,"adjustments":[{"dayId":"d","itemId":"i","sets":3,"exerciseId":"swap"}]}`],
      ["POST", "/api/trainer/proposal", `{"linkId":"${UUID0}","base":"current","title":"t","note":null,"adjustments":[{"dayId":"d","itemId":"i","sets":3,"repsMin":9,"repsMax":3}]}`],
      ["POST", "/api/trainer/proposal", `{"linkId":"${UUID0}","base":"current","title":"t","note":null,"adjustments":${JSON.stringify(Array.from({ length: 301 }, (_, i) => ({ dayId: "d", itemId: `i${i}`, sets: 3 })))}}`],
      ["PUT", "/api/trainer/mine", `{"linkId":"${UUID0}","rows":[{"date":"2026-12-01","weightG":19999}]}`],
      ["PUT", "/api/trainer/mine", `{"linkId":"${UUID0}","rows":[{"date":"2026-12-01","weightG":70000,"note":"x"}]}`],
      ["PUT", "/api/trainer/mine", `{"linkId":"${UUID0}","rows":${JSON.stringify(Array.from({ length: 31 }, (_, i) => ({ date: `2026-11-${String((i % 28) + 1).padStart(2, "0")}`, weightG: 70000 })))}}`],
    ];
    for (const [method, url, body] of bad) {
      const res = await coach.fetch(url, { method, headers: { "content-type": "application/json" }, data: body });
      expect(res.status(), `${method} ${url} ${body.slice(0, 80)}`).toBe(422);
    }
    const huge = await coach.fetch("/api/trainer/comment", { method: "POST", headers: { "content-type": "application/json" }, data: JSON.stringify({ linkId: UUID0, sessionId: UUID0, body: "x".repeat(40_000) }) });
    expect(huge.status()).toBe(413);
    expect((await coach.get("/api/trainer/client?link=not-a-uuid")).status()).toBe(422);
    expect((await coach.get("/api/trainer/client")).status()).toBe(422);
    // nothing above created a trainer profile with a polluted role
    const state = await (await coach.get("/api/trainer")).json();
    expect(state.is_trainer).toBe(false);
    await coach.dispose();
  });

  test("end to end over HTTP: an outsider and the partner cannot use the trainer's link; revocation is immediate; no private marker ever appears in any response", async ({ browser }) => {
    const [sara, noura, coach, other] = await Promise.all([ctx(P8_USERS.sara), ctx(P8_USERS.noura), ctx(P8_USERS.coach), ctx(P8_USERS.other)]);
    const seen: string[] = [];
    const j = async (c: APIRequestContext, method: string, url: string, data?: unknown) => {
      const res = await call(c, method, url, data);
      const text = await res.text();
      seen.push(text);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- lint only; the proof itself is unchanged
      return { status: res.status(), body: JSON.parse(text) as Record<string, any> };
    };
    // XSS payloads in every free-text field a trainer controls
    const XSS = `<img src=x onerror="window.__xss=(window.__xss||0)+1"><script>window.__xss=99</script>`;
    expect((await j(coach, "POST", "/api/trainer", { name: `K ${XSS}`.slice(0, 60) })).status).toBe(200);
    const inv = await j(coach, "POST", "/api/trainer/invite", {});
    expect(inv.body.code).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
    // the code is not stored: the stub's table shows only a hash
    const stored = JSON.stringify(await (await sara.get(`${P8_STUB}/__table?name=trainer_invites`)).json());
    expect(stored).not.toContain(inv.body.code);

    // peek shows only the display name; accept needs consent:true
    const peek = await j(sara, "PUT", "/api/trainer/accept", { code: inv.body.code });
    expect(Object.keys(peek.body).sort()).toEqual(["ok", "status", "trainer_name"]);
    const acc = await j(sara, "POST", "/api/trainer/accept", { code: inv.body.code, consent: true, shareBodyWeight: false });
    expect(acc.body.status).toBe("ok");
    const link = acc.body.link_id as string;
    // replay of the same code by someone else
    expect((await j(other, "POST", "/api/trainer/accept", { code: inv.body.code, consent: true, shareBodyWeight: false })).body.status).toBe("invalid");

    const view = await j(coach, "GET", `/api/trainer/client?link=${link}`);
    expect(view.status).toBe(200);
    expect(view.body.body_weights).toBeUndefined();
    const sessionId = view.body.sessions[0].id as string;
    for (const s of view.body.sessions) {
      expect(Object.keys(s).sort()).toEqual(["day_id", "ended_at", "id", "program_id", "sets", "started_at", "status", "title", "week_index"]);
      for (const set of s.sets) expect(Object.keys(set).sort()).toEqual(["distance_m", "duration_sec", "exercise_id", "is_pr", "kind", "load_type", "reps", "rir", "set_index", "weight_g"]);
    }

    // outsider (also a trainer), the client's partner, and the client herself cannot act through the link
    await j(other, "POST", "/api/trainer", { name: "Other coach" });
    for (const c of [other, noura, sara]) {
      expect((await j(c, "GET", `/api/trainer/client?link=${link}`)).status).toBe(404);
      expect((await j(c, "POST", "/api/trainer/comment", { linkId: link, sessionId, body: "hi" })).status).toBe(404);
      expect((await j(c, "POST", "/api/trainer/proposal", { linkId: link, base: "current", title: "t", note: null, adjustments: [] })).status).toBe(404);
    }
    // outsider cannot switch on the client's body-weight sharing, push weights, or end the link
    for (const c of [other, noura, coach]) {
      expect((await j(c, "PATCH", "/api/trainer/mine", { linkId: link, shareBodyWeight: true })).status).toBe(404);
      expect((await j(c, "PUT", "/api/trainer/mine", { linkId: link, rows: [{ date: "2026-12-01", weightG: 70000 }] })).status).toBe(404);
    }
    expect((await j(other, "DELETE", "/api/trainer/mine", { linkId: link })).status).toBe(404);

    // trainer writes hostile text; proposal cannot be accepted by the trainer or an outsider
    const comment = await j(coach, "POST", "/api/trainer/comment", { linkId: link, sessionId, body: XSS });
    expect(comment.body.status).toBe("ok");
    const prop = await j(coach, "POST", "/api/trainer/proposal", { linkId: link, base: "current", title: XSS.slice(0, 80), note: XSS, adjustments: [{ dayId: "day-a", itemId: "it-bench", sets: 5, repsMin: 3, repsMax: 5 }] });
    expect(prop.body.status).toBe("ok");
    for (const c of [coach, other, noura]) expect((await j(c, "PATCH", "/api/trainer/proposal", { proposalId: prop.body.id, accept: true })).status).toBe(404);
    expect((await j(other, "DELETE", "/api/trainer/proposal", { proposalId: prop.body.id })).status).toBe(404);
    expect((await j(other, "DELETE", "/api/trainer/comment", { commentId: comment.body.id })).status).toBe(404);

    // the client's browser renders the hostile strings as text: no script runs, CSP reports nothing
    const context = await browser.newContext();
    const page = await signIn(context, P8_USERS.sara, { ip: "198.51.100.250" });
    const problems = collectProblems(page);
    await page.goto("/trainer/mine");
    await expect(page.getByTestId("my-trainer")).toBeVisible();
    await expect(page.getByTestId("my-comment").first()).toContainText("<img src=x onerror=");
    await expect(page.getByTestId("my-proposal").first()).toContainText("<script>");
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss ?? 0)).toBe(0);
    expect(await page.locator('img[src="x"]').count()).toBe(0);
    expect(await cspViolations(page)).toEqual([]);
    expect(problems).toEqual([]);
    await context.close();

    // partner side: noura links with sara sharing nothing → she gets no field at all
    const pinv = await j(sara, "POST", "/api/partner/invite", { shares: { today: false, streak: false, summary: false, prs: false } });
    const pacc = await j(noura, "POST", "/api/partner/accept", { code: pinv.body.code, shares: { today: false, streak: false, summary: false, prs: false } });
    expect(pacc.body.status).toBe("ok");
    const over = await j(noura, "GET", "/api/partner?offset=180");
    expect(Object.keys(over.body.links[0].theirs)).toEqual(["shares"]);
    // noura cannot turn on SARA's shares, only her own
    await j(noura, "PATCH", "/api/partner/link", { linkId: pacc.body.link_id, shares: { today: true, streak: true, summary: true, prs: true } });
    expect(Object.keys((await j(noura, "GET", "/api/partner")).body.links[0].theirs)).toEqual(["shares"]);
    // outsider cannot touch the partner link
    expect((await j(other, "PATCH", "/api/partner/link", { linkId: pacc.body.link_id, shares: { today: true, streak: true, summary: true, prs: true } })).status).toBe(404);
    expect((await j(other, "DELETE", "/api/partner/link", { linkId: pacc.body.link_id })).status).toBe(404);
    expect((await j(other, "DELETE", "/api/partner/invite", { inviteId: pinv.body.invite_id })).status).toBe(404);

    // revocation: immediate for the trainer, including objects created before
    expect((await j(sara, "DELETE", "/api/trainer/mine", { linkId: link })).body.status ?? "ok").toBe("ok");
    expect((await j(coach, "GET", `/api/trainer/client?link=${link}`)).status).toBe(404);
    expect((await j(coach, "POST", "/api/trainer/comment", { linkId: link, sessionId, body: "after" })).status).toBe(404);
    expect((await j(coach, "DELETE", "/api/trainer/comment", { commentId: comment.body.id })).status).toBe(404);
    expect(JSON.stringify((await j(coach, "GET", "/api/trainer")).body.clients)).toBe("[]");

    const all = seen.join("\n");
    for (const s of [...P8_SECRETS, "@matn.test", "القحطاني", "العتيبي"]) expect(all.includes(s), `leak of ${s}`).toBe(false);
    await Promise.all([sara, noura, coach, other].map((c) => c.dispose()));
  });

  test("code guessing through the site is cut off (route limit 10/hour per account, then 429; the database has its own 10/hour)", async () => {
    const other = await ctx(P8_USERS.other);
    const out: string[] = [];
    for (let i = 0; i < 14; i++) {
      const res = await call(other, "POST", "/api/partner/accept", { code: `ABCDEFGHJK${"MNPQRSTUVWXYZ2"[i]}${"23456789ABCDEF"[i]}`, shares: { today: false, streak: false, summary: false, prs: false } });
      out.push(res.status() === 200 ? ((await res.json()).status as string) : String(res.status()));
    }
    expect(out.slice(0, 10).every((s) => s === "invalid")).toBe(true);
    expect(out.slice(10).every((s) => s === "429" || s === "throttled"), out.join(",")).toBe(true);
    await other.dispose();
  });

  test("the pages need a session: /partner, /trainer, /trainer/mine redirect a visitor to /login and are never cached", async ({ request }) => {
    for (const p of ["/partner", "/trainer", "/trainer/mine"]) {
      const res = await request.get(p, { maxRedirects: 0 });
      expect(res.status(), p).toBe(307);
      expect(res.headers().location, p).toContain("/login");
    }
  });
});
