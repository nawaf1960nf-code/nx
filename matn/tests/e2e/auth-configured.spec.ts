import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { quiet } from "./helpers";

/**
 * الحسابات «مفعّلة» مقابل خادم سوبابيس وهمي محلي (tests/e2e/auth-stub/supabase-stub.mjs).
 * يثبت أن شيفرتنا (proxy.ts، مسارات /api، النماذج، لوحة المالك) تعمل مع ردود بالشكل المتوقع.
 * **لا يثبت** أن سوبابيس الحقيقي يرد بهذا الشكل، ولا يختبر RLS (ذلك في tests/rls). انظر SECURITY.md.
 *
 * يحتاج بناءً خاصًا، فيُتخطى في التشغيل العادي:
 *   node tests/e2e/auth-stub/supabase-stub.mjs 54399 &
 *   <متغيرات STUB_ENV أدناه> NEXT_DIST_DIR=.next-stub npm run build
 *   <نفس المتغيرات> NEXT_DIST_DIR=.next-stub npx next start -p 3225
 *   MATN_E2E_AUTH_STUB=1 PORT=3225 npx playwright test tests/e2e/auth-configured.spec.ts
 *
 * STUB_ENV:
 *   NEXT_PUBLIC_SUPABASE_URL=http://localhost:54399 NEXT_PUBLIC_SUPABASE_ANON_KEY=stub-anon-key
 *   NEXT_PUBLIC_TURNSTILE_SITE_KEY=stub-site-key NEXT_PUBLIC_SITE_URL=http://localhost:3225
 *   SUPABASE_SERVICE_ROLE_KEY=stub-service-role-key TURNSTILE_SECRET_KEY=stub-turnstile-secret OWNER_EMAILS=owner@matn.test
 */

const enabled = process.env.MATN_E2E_AUTH_STUB === "1";
const STUB = "http://localhost:54399";
const SHOTS = path.resolve(__dirname, "../../docs/screens/phase4");
const shoot = process.env.MATN_E2E_SHOTS === "1";

// مسارات الكتابة ترفض أي طلب بلا ترويسة Origin مطابقة للموقع (المتصفح يرسلها دائمًا؛ عميل الاختبار لا).
const SAME_ORIGIN = { origin: `http://localhost:${process.env.PORT ?? "3000"}` };

const OWNER = { email: "owner@matn.test", password: "Owner-Sabah-47" };
const SARA = { email: "sara@matn.test", password: "Tamreen-Sabah-47" };
const BLOCKED = { email: "blocked@matn.test", password: "Blocked-Sabah-47" };

test.describe("accounts against a local Supabase stub", () => {
  test.skip(!enabled, "needs the stub build (see the header of this file)");

  test.beforeEach(async ({ page, context }, info) => {
    await quiet(page);
    // حد المحاولات لكل عنوان: كل اختبار يأخذ عنوانًا خاصًا حتى لا تستهلك الاختبارات حصة بعضها.
    // (خارج فيرسل هذه الترويسة يكتبها العميل نفسه؛ انظر KNOWN_ISSUES 69.)
    const ip = `10.${info.project.name === "mobile" ? 1 : 2}.${info.workerIndex % 250}.${(info.testId.length * 7 + info.title.length + info.repeatEachIndex) % 250}`;
    await context.setExtraHTTPHeaders({ "x-real-ip": ip });
    // سكربت Turnstile من كلاودفلير غير متاح في بيئة الاختبار: بديل يرسم مربعًا ويعطي رمزًا وهميًا.
    await page.route("https://challenges.cloudflare.com/**", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `window.turnstile={render(el,o){el.innerHTML='<div data-stub-turnstile style="height:4.0625rem;width:18.75rem;max-width:100%;border:1px solid currentColor;border-radius:0.25rem;display:flex;align-items:center;padding:0 1rem;font:0.875rem sans-serif;opacity:.7">Turnstile (test stub)</div>';setTimeout(()=>o.callback('stub-token'),50);return 'w1'},remove(){},reset(){}};`,
      }),
    );
  });

  async function login(page: Page, who: { email: string; password: string }) {
    await page.goto("/login");
    await page.locator('input[name="email"]').fill(who.email);
    await page.locator('input[name="password"]').fill(who.password);
    await page.getByTestId("login-form").locator('button[type="submit"]').click();
  }

  async function sessionCookies(context: BrowserContext) {
    return (await context.cookies()).filter((c) => c.name.startsWith("sb-"));
  }

  test("anonymous: /account redirects to login with a safe next; /admin is 404", async ({ page, request }) => {
    const res = await request.get("/account", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers()["location"]).toMatch(/\/login\?next=%2Faccount$/);
    expect((await request.get("/admin", { maxRedirects: 0 })).status()).toBe(404);
    for (const p of ["/api/account/me", "/api/account/export"]) expect((await request.get(p)).status(), p).toBe(401);
    for (const p of ["/api/admin/overview", "/api/admin/accounts", "/api/admin/audit"]) expect((await request.get(p)).status(), p).toBe(404);
    await page.goto("/account");
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });

  test("forged session cookie is not trusted (the server asks the auth server)", async ({ context, request, page }) => {
    const forged = Buffer.from(JSON.stringify({ access_token: "aaa.eyJzdWIiOiJub2JvZHkifQ.zzz", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "nope", user: { id: "0a000000-0000-4000-8000-000000000001", email: OWNER.email, role: "authenticated" } })).toString("base64url");
    await context.addCookies([{ name: "sb-localhost-auth-token", value: `base64-${forged}`, url: `http://localhost:${process.env.PORT ?? "3000"}` }]);
    expect((await context.request.get("/admin", { maxRedirects: 0 })).status()).toBe(404);
    expect((await context.request.get("/api/admin/accounts")).status()).toBe(404);
    expect((await context.request.get("/api/account/me")).status()).toBe(401);
    void request;
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login/);
  });

  test("wrong password: one generic message, no session cookie", async ({ page, context }) => {
    await login(page, { email: SARA.email, password: "wrong-password-1" });
    await expect(page.getByRole("alert")).toBeVisible();
    const generic = (await page.getByRole("alert").first().textContent()) ?? "";
    expect(await sessionCookies(context)).toHaveLength(0);
    // إيميل غير مسجل يعطي نفس الرسالة بالحرف (لا نكشف وجود الحساب)
    await login(page, { email: "nobody@matn.test", password: "wrong-password-1" });
    await expect(page.getByRole("alert").first()).toHaveText(generic);
    // كلمة السر لا تبقى في الخانة بعد الفشل
    await expect(page.locator('input[name="password"]')).toHaveValue("");
  });

  test("disabled account cannot sign in", async ({ page, context }) => {
    await login(page, BLOCKED);
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    expect(await sessionCookies(context)).toHaveLength(0);
  });

  test("user: guest data moves to the account on first login; account page works; /admin stays 404", async ({ page, context }) => {
    // ضيف يسجّل شيئًا أولًا
    await page.goto("/");
    await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).some((d) => d.name === "matn")), { timeout: 15_000 }).toBe(true);
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open("matn");
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const now = new Date().toISOString();
      const meta = { userId: "guest", createdAt: now, updatedAt: now, deviceId: "e2e", rev: 1, baseServerRev: null, deletedAt: null, sync: "local" };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(["sessions", "sets"], "readwrite");
        tx.objectStore("sessions").put({ ...meta, id: "11111111-aaaa-4aaa-8aaa-000000000001", programId: null, dayId: null, weekIndex: null, title: "صدر", startedAt: now, endedAt: now, status: "done", gymId: null, readiness: null });
        tx.objectStore("sets").put({ ...meta, id: "11111111-aaaa-4aaa-8aaa-000000000002", sessionId: "11111111-aaaa-4aaa-8aaa-000000000001", exerciseId: "barbell-bench-press", itemId: null, blockId: null, setIndex: 0, kind: "work", loadType: "barbell_total", weightG: 62500, enteredValue: 62.5, enteredUnit: "kg", reps: 8, rir: 2, durationSec: null, distanceM: null, machineLabel: null, gymId: null, performedAt: now });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    });

    await login(page, SARA);
    await expect(page).toHaveURL(/\/account/);
    await expect(page.getByTestId("account-screen")).toBeVisible();
    await expect(page.getByTestId("profile-form")).toBeVisible();
    await expect(page.locator('input[name="name"]')).toHaveValue("سارة القحطاني");
    await expect(page.locator('input[name="tel"]')).toHaveValue("051 234 5678");
    expect((await sessionCookies(context)).length).toBeGreaterThan(0);

    // سجلات الضيف صارت للحساب: نفس المعرّف، نفس الوزن، ولا شيء بقي للضيف
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const r = indexedDB.open("matn");
              r.onsuccess = () => resolve(r.result);
              r.onerror = () => reject(r.error);
            });
            const all = await new Promise<{ id: string; userId: string; weightG: number }[]>((resolve, reject) => {
              const r = db.transaction("sets").objectStore("sets").getAll();
              r.onsuccess = () => resolve(r.result);
              r.onerror = () => reject(r.error);
            });
            db.close();
            return all.map((s) => `${s.id}|${s.userId}|${s.weightG}`);
          }),
        { timeout: 15_000 },
      )
      .toEqual(["11111111-aaaa-4aaa-8aaa-000000000002|0a000000-0000-4000-8000-000000000002|62500"]);

    // لا رابط للوحة المالك، واللوحة نفسها غير موجودة لهذا الحساب
    await expect(page.getByTestId("open-admin")).toHaveCount(0);
    expect((await context.request.get("/admin", { maxRedirects: 0 })).status()).toBe(404);
    for (const p of ["/api/admin/overview", "/api/admin/accounts", "/api/admin/exercises", "/api/admin/photo-shares", "/api/admin/audit"]) {
      expect((await context.request.get(p)).status(), p).toBe(404);
    }
    expect((await context.request.post("/api/admin/settings", { data: { signupOpen: false }, headers: SAME_ORIGIN })).status()).toBe(404);

    // كتابة بلا ترويسة Origin (أو من موقع آخر) تُرفض قبل أي شيء
    expect((await context.request.patch("/api/account/profile", { data: { fullName: "سارة" } })).status()).toBe(403);
    expect((await context.request.patch("/api/account/profile", { data: { fullName: "سارة" }, headers: { origin: "https://evil.example" } })).status()).toBe(403);
    // تعديل الملف: حقل غير مسموح يرفض الطلب كله
    const evil = await context.request.patch("/api/account/profile", { data: { fullName: "سارة", role: "owner" }, headers: SAME_ORIGIN });
    expect(evil.status()).toBe(422);

    // الخروج: الجلسة تُمسح، والبيانات المحلية تبقى تحت معرّف الحساب
    await page.getByTestId("logout").click();
    await expect(page).toHaveURL(/\/login\?notice=out/);
    expect(await sessionCookies(context)).toHaveLength(0);
    const kept = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open("matn");
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const n = await new Promise<number>((resolve, reject) => {
        const r = db.transaction("sets").objectStore("sets").count();
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      db.close();
      return n;
    });
    expect(kept).toBe(1);
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login/);
  });

  test("owner: admin dashboard loads through the server-checked routes", async ({ page, context }) => {
    await login(page, OWNER);
    await expect(page.getByTestId("account-screen")).toBeVisible();
    await page.getByTestId("open-admin").click();
    await expect(page.getByTestId("admin-screen")).toBeVisible();
    await expect(page.getByRole("switch").first()).toBeVisible();
    const res = await context.request.get("/api/admin/accounts");
    expect(res.status()).toBe(200);
    const json = (await res.json()) as { accounts: Record<string, unknown>[] };
    expect(json.accounts).toHaveLength(3);
    // هوية فقط: لا حقل تمرين أو قياس أو صورة في رد قائمة الحسابات
    for (const a of json.accounts) expect(Object.keys(a).sort()).toEqual(["createdAt", "disabledAt", "email", "emailConfirmed", "fullName", "id", "lastSeenAt", "phone", "role"]);
    // المالك لا يحذف ولا يعطّل نفسه
    const self = json.accounts.find((a) => a.email === OWNER.email)!;
    expect((await context.request.delete(`/api/admin/accounts/${self.id as string}`, { data: { confirmEmail: OWNER.email }, headers: SAME_ORIGIN })).status()).toBeGreaterThanOrEqual(400);
    // معرّف يوتيوب باطل يُرفض في السيرفر
    const bad = await context.request.put("/api/admin/exercises", { data: { exerciseId: "barbell-bench-press", youtube: "https://evil.example/watch?v=dQw4w9WgXcQ" }, headers: SAME_ORIGIN });
    expect(bad.status()).toBe(422);
  });

  test("signup: client validation, then the server refuses without a verified human check (fail closed)", async ({ page }) => {
    await page.goto("/signup");
    await expect(page.getByTestId("signup-form")).toBeVisible();
    await page.getByTestId("signup-form").locator('button[type="submit"]').click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
    await page.locator('input[name="name"]').fill("نورة العتيبي");
    await page.locator('input[name="email"]').fill("noura@matn.test");
    await page.locator('input[name="tel"]').fill("٠٥٥ ١٢٣ ٤٥٦٧");
    await page.locator('input[name="bday"]').fill("1998-07-21");
    await page.locator('input[name="new-password"]').fill("Tamreen-Masa-58");
    await page.locator('input[name="confirm-password"]').fill("Tamreen-Masa-58");
    await page.locator('input[name="privacy"]').check();
    await expect(page.locator("[data-stub-turnstile]")).toBeVisible();
    const [response] = await Promise.all([page.waitForResponse((r) => r.url().endsWith("/api/auth/signup")), page.getByTestId("signup-form").locator('button[type="submit"]').click()]);
    // الرمز الوهمي لا يمر: السيرفر يسأل كلاودفلير (غير متاح هنا) فيرفض. لا حساب يُنشأ.
    expect(response.status()).toBe(400);
    expect(await response.json()).toMatchObject({ ok: false, error: "captcha" });
    await expect(page.getByTestId("signup-done")).toHaveCount(0);
    const calls = (await (await page.request.get(`${STUB}/__calls`)).json()) as { path: string }[];
    expect(calls.some((c) => c.path === "/auth/v1/signup")).toBe(false);
  });

  test("no CSP violation on the account pages with the configured policy", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __csp: string[] };
      w.__csp = [];
      document.addEventListener("securitypolicyviolation", (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    for (const p of ["/login", "/signup", "/reset", "/privacy"]) {
      await page.goto(p);
      await page.waitForLoadState("networkidle");
    }
    await login(page, OWNER);
    await expect(page.getByTestId("account-screen")).toBeVisible();
    await page.goto("/admin");
    await expect(page.getByTestId("admin-screen")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
  });

  test("rate limit: the ninth sign-in attempt for one email is refused, whatever the password", async ({ page }) => {
    const email = `limit-${test.info().project.name}@matn.test`;
    const statuses: number[] = [];
    for (let i = 0; i < 9; i++) {
      const res = await page.request.post("/api/auth/login", { data: { email, password: `wrong-password-${i}` }, headers: SAME_ORIGIN });
      statuses.push(res.status());
    }
    expect(statuses.slice(0, 8)).toEqual(Array(8).fill(401));
    expect(statuses[8]).toBe(429);
    await login(page, { email, password: "another-wrong-1" });
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("screenshots", async ({ page }, info) => {
    test.skip(!shoot, "MATN_E2E_SHOTS=1 to write docs/screens/phase4");
    test.setTimeout(180_000);
    mkdirSync(SHOTS, { recursive: true });
    const device = info.project.name;
    for (const theme of ["dark", "light"] as const) {
      await page.context().clearCookies();
      await page.emulateMedia({ colorScheme: theme });
      await page.addInitScript((t) => window.localStorage.setItem("matn-theme", t), theme);
      const snap = async (name: string) => {
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(SHOTS, `${name}-${device}-${theme}.png`), fullPage: true });
      };
      await page.goto("/signup");
      await expect(page.locator("[data-stub-turnstile]")).toBeVisible();
      await snap("signup");
      await page.getByTestId("signup-form").locator('button[type="submit"]').click();
      await snap("signup-errors");
      await page.goto("/login");
      await snap("login");
      await page.goto("/privacy");
      await snap("privacy");
      await login(page, SARA);
      await expect(page.getByTestId("profile-form")).toBeVisible();
      await snap("account");
      await page.getByTestId("delete-account").click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(SHOTS, `account-delete-${device}-${theme}.png`) });
      await page.keyboard.press("Escape");
      await page.context().clearCookies();
      await login(page, OWNER);
      await expect(page.getByTestId("account-screen")).toBeVisible();
      await page.goto("/admin");
      await expect(page.getByTestId("admin-screen")).toBeVisible();
      await snap("admin-overview");
      await page.getByRole("tab").nth(1).click();
      await expect(page.getByTestId("admin-accounts")).toBeVisible();
      await snap("admin-accounts");
      await page.getByRole("tab").nth(2).click();
      await snap("admin-exercises");
    }
  });
});
