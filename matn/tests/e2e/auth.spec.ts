import { expect, test } from "@playwright/test";
import { quiet } from "./helpers";

/**
 * بناء الإنتاج بلا مفاتيح: الموقع يعمل كضيف، وصفحات الحساب تقول بصراحة إن الحسابات غير مفعّلة،
 * ولا يوجد نموذج دخول وهمي ولا زر لا يعمل. لوحة المالك غير موجودة.
 * (النماذج نفسها مع سوبابيس حقيقي: لم تُفحص هنا؛ انظر SECURITY.md و docs/setup-accounts.md.)
 */

test.beforeEach(async ({ page }) => {
  await quiet(page);
});

test("guest mode still works: home renders and the local database is used", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#main")).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).some((d) => d.name === "matn")), { timeout: 15_000 }).toBe(true);
});

for (const path of ["/login", "/signup", "/reset", "/confirm"]) {
  test(`${path} explains honestly that accounts are not enabled (no form)`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByTestId("accounts-not-configured")).toBeVisible();
    await expect(page.locator("form")).toHaveCount(0);
    await expect(page.locator('input[type="email"], input[type="password"], input[type="tel"], input[type="date"], input[type="text"]')).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
    // زر المتابعة كضيف يعمل فعلًا
    await page.getByRole("link", { name: /بدون حساب/ }).click();
    await expect(page).toHaveURL(/\/$|\/onboarding/);
  });
}

test("/account redirects to the honest notice; /reset/update too", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId("accounts-not-configured")).toBeVisible();
  await page.goto("/reset/update");
  await expect(page).toHaveURL(/\/login$/);
});

test("/admin does not exist without accounts (404, no admin UI)", async ({ page, request }) => {
  for (const path of ["/admin", "/admin/anything"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(404);
    expect(await res.text()).not.toContain("admin-screen");
  }
  const nav = await page.goto("/admin");
  expect(nav?.status()).toBe(404);
  await expect(page.getByTestId("admin-screen")).toHaveCount(0);
});

test("settings shows an honest account section with no sign-in buttons", async ({ page }) => {
  await page.goto("/settings");
  const section = page.getByTestId("account-settings");
  await expect(section).toBeVisible();
  await expect(section).toHaveAttribute("data-account-status", "disabled");
  await expect(section.locator('a[href="/login"], a[href="/signup"], a[href="/account"]')).toHaveCount(0);
  await section.locator('a[href="/privacy"]').click();
  await expect(page.getByTestId("privacy-screen")).toBeVisible();
});

test("no link to login, signup, account or admin anywhere in the guest shell", async ({ page }) => {
  for (const path of ["/", "/library", "/progress", "/settings", "/program"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.locator('a[href^="/login"], a[href^="/signup"], a[href^="/account"], a[href^="/admin"]'), path).toHaveCount(0);
  }
});

test("privacy page renders in Arabic RTL and is reachable without an account", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByTestId("privacy-screen")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.locator("section h2").count()).toBeGreaterThanOrEqual(8);
});

test.describe("API without accounts", () => {
  test("auth routes answer not_configured (503), never a fake success", async ({ request }) => {
    const calls: [string, unknown][] = [
      ["/api/auth/login", { email: "a@example.com", password: "whatever-123" }],
      ["/api/auth/signup", { fullName: "اختبار", email: "a@example.com", phone: "0512345678", birthDate: "1995-01-01", password: "Tamreen-Sabah-47", passwordConfirm: "Tamreen-Sabah-47", privacyAck: true }],
      ["/api/auth/reset-request", { email: "a@example.com" }],
      ["/api/auth/resend", { email: "a@example.com" }],
      ["/api/auth/update-password", { password: "Tamreen-Sabah-47", passwordConfirm: "Tamreen-Sabah-47" }],
      ["/api/auth/logout", { scope: "local" }],
    ];
    for (const [path, data] of calls) {
      const res = await request.post(path, { data });
      expect(res.status(), path).toBe(503);
      expect(await res.json(), path).toMatchObject({ ok: false, error: "not_configured" });
      expect(res.headers()["set-cookie"], path).toBeUndefined();
    }
  });

  test("account and admin data routes give nothing", async ({ request }) => {
    for (const path of ["/api/account/me", "/api/account/export", "/api/account/photo-share"]) {
      const res = await request.get(path);
      expect([401, 503], path).toContain(res.status());
      expect((await res.json()).ok, path).toBe(false);
    }
    for (const path of ["/api/admin/overview", "/api/admin/accounts", "/api/admin/exercises", "/api/admin/photo-shares", "/api/admin/audit"]) {
      const res = await request.get(path);
      expect([404, 503], path).toContain(res.status());
      const body = await res.text();
      expect(body, path).not.toMatch(/"accounts":\s*\[|"stats"/);
    }
    const del = await request.post("/api/account/delete", { data: { confirmEmail: "a@example.com" } });
    expect([401, 503]).toContain(del.status());
    const adminWrite = await request.post("/api/admin/settings", { data: { signupOpen: false } });
    expect([404, 503]).toContain(adminWrite.status());
  });

  test("public flags route says not_configured (no invented settings)", async ({ request }) => {
    const res = await request.get("/api/public/flags");
    expect(res.status()).toBe(503);
    expect(await res.json()).toMatchObject({ ok: false, error: "not_configured" });
  });

  test("oversized and malformed bodies are rejected before any work", async ({ request }) => {
    const big = await request.post("/api/auth/login", { data: { email: "a@example.com", password: "x".repeat(100_000) } });
    expect([400, 413, 422, 503]).toContain(big.status());
    expect((await big.json()).ok).toBe(false);
    const wrongType = await request.post("/api/auth/login", { data: "email=a", headers: { "content-type": "text/plain" } });
    expect([400, 415, 503]).toContain(wrongType.status());
  });

  test("auth callbacks with garbage never redirect off-site; the e-mail link page does nothing on GET", async ({ request, page }) => {
    const res = await request.get("/auth/callback?code=x&next=//evil.example", { maxRedirects: 0 });
    expect([302, 303, 307, 308, 404, 503]).toContain(res.status());
    const location = res.headers()["location"];
    if (location) expect(new URL(location, "http://localhost").hostname).toBe("localhost");
    // /auth/confirm صفحة ثابتة (AUD-01): لا تحويل ولا تنفيذ عند الفتح، ولا تُخزَّن ولا تسرّب العنوان.
    for (const path of ["/auth/confirm?token_hash=x&type=signup&next=https://evil.example", "/auth/confirm"]) {
      const r = await request.get(path, { maxRedirects: 0 });
      expect(r.status(), path).toBe(200);
      expect(r.headers()["location"]).toBeUndefined();
      expect(r.headers()["cache-control"]).toContain("no-store");
      expect(r.headers()["referrer-policy"]).toBe("no-referrer");
    }
    // بلا حسابات: الصفحة تقول إن الحسابات غير مفعّلة، والمسار نفسه لا يعمل.
    await page.goto("/auth/confirm?token_hash=x&type=signup");
    await expect(page.getByTestId("confirm-link-continue")).toHaveCount(0);
    const post = await request.post("/api/auth/confirm", { data: { tokenHash: "x", type: "signup" }, headers: { origin: new URL(page.url()).origin } });
    expect(post.status()).toBe(503);
    expect((await request.get("/api/auth/confirm")).status()).toBe(405);
  });
});
