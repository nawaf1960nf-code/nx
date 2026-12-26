import { expect, test } from "@playwright/test";
import { putRows, quiet, setRecord, syncMeta } from "../helpers";

/**
 * Account-layer findings, proven on the production build wired to the local fake Supabase
 * (tests/e2e/security-audit/audit-stub.mjs in front of the owner's stub). See README.md in this folder.
 * Each test states the secure expectation and fails while the finding is open.
 */

const enabled = process.env.MATN_AUDIT_STUB === "1";
const PORT = process.env.PORT ?? "3236";
const ORIGIN = `http://localhost:${PORT}`;
const STUB = "http://localhost:54398";
const ATTACKER_ID = "0a000000-0000-4000-8000-000000000002";
const JSON_HEADERS = { origin: ORIGIN, "content-type": "application/json" };

test.describe("security audit: accounts", () => {
  test.skip(!enabled, "needs the stub build (README.md)");

  // AUD-06
  test("session cookies carry Secure (and the site URL is https in production)", async ({ request }) => {
    const res = await request.post("/api/auth/login", { headers: { ...JSON_HEADERS, "x-real-ip": "198.18.77.77" }, data: { email: "owner@matn.test", password: "Owner-Sabah-47" } });
    test.skip(res.status() === 429, "this e-mail is still locked by the AUD-05 test of an earlier run; restart the server on PORT");
    const setCookie = res.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie" && h.value.startsWith("sb-"));
    expect(setCookie.length).toBeGreaterThan(0);
    for (const c of setCookie) expect(c.value.replace(/^(sb-[^=]+)=[^;]*/, "$1=<redacted>"), "no code passes cookieOptions.secure; @supabase/ssr default has none").toMatch(/;\s*Secure/i);
  });

  // AUD-01
  test("opening a confirmation link made for someone else's account does not sign this browser in and upload its guest data there", async ({ page, request }) => {
    await quiet(page);
    await request.get(`${STUB}/__reset`);
    // A visitor who has only ever used the site as a guest, with private data on the device.
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await putRows(page, "sets", [setRecord("11111111-1111-4111-8111-111111111111", "barbell-bench-press", 82500, 5, "2026-12-20T17:00:00.000Z")]);
    await putRows(page, "cycleLogs", [{ ...syncMeta("22222222-2222-4222-8222-222222222222"), date: "2026-12-18", kind: "period_start", flow: 2, note: "private note" }]);

    // The attacker requests a normal e-mail link for THEIR OWN account and sends the victim the URL
    // (a real link to the real site). One click, no password, no confirmation screen:
    await page.goto("/auth/confirm?token_hash=attacker-otp&type=magiclink");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3000);

    const cookies = (await page.context().cookies()).filter((c) => c.name.startsWith("sb-"));
    const pushed = (await (await request.get(`${STUB}/__pushed`)).json()) as { as: string; changes: { tbl: string; row: { id: string } }[] }[];
    const leaked = pushed.filter((p) => p.as === ATTACKER_ID).flatMap((p) => p.changes.map((c) => `${c.tbl}:${c.row.id}`));
    expect.soft(cookies.length, "browser is now signed in to the attacker's account").toBe(0);
    expect(leaked, "guest records uploaded into the attacker's account").toEqual([]);
  });

  // AUD-05
  test("a third party cannot lock a user out of signing in by failing logins against their e-mail", async ({ request }) => {
    for (let i = 0; i < 9; i++) {
      await request.post("/api/auth/login", { headers: { ...JSON_HEADERS, "x-real-ip": `198.18.0.${i + 1}` }, data: { email: "owner@matn.test", password: `wrong-guess-${i}` } });
    }
    const victim = await request.post("/api/auth/login", { headers: { ...JSON_HEADERS, "x-real-ip": "198.18.200.200" }, data: { email: "owner@matn.test", password: "Owner-Sabah-47" } });
    expect(victim.status(), "the real owner, correct password, different network: refused for 15 minutes (and it can be repeated forever)").toBe(200);
  });

  // AUD-07
  test("the per-address limit cannot be reset by the client choosing its own X-Forwarded-For", async ({ request }) => {
    const statuses: number[] = [];
    const net = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`; // fresh range per run
    for (let i = 0; i < 25; i++) {
      const res = await request.post("/api/auth/login", { headers: { ...JSON_HEADERS, "x-forwarded-for": `${net}.${i + 1}` }, data: { email: `nobody-${i}-${Date.now()}@matn.test`, password: "wrong-guess-1" } });
      statuses.push(res.status());
    }
    expect(statuses.filter((s) => s === 429).length, "25 attempts from one client, limit is 20 per address").toBeGreaterThan(0);
  });
});
