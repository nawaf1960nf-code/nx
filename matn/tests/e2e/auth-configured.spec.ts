import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { linkIntentValue } from "../../lib/auth/link-intent";
import { dbReady, putRows, quiet, setRecord, syncMeta } from "./helpers";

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
 *   TRUSTED_IP_HEADER=x-real-ip   (الاختبارات تعطي كل اختبار عنوانًا؛ بدونها كل الطلبات عنوان واحد ويُستنفد حد العنوان)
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
    // (تُقرأ فقط لأن بناء الاختبار يضبط TRUSTED_IP_HEADER=x-real-ip؛ بلا هذا الضبط تُتجاهل: AUD-07.)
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

  const SARA_ID = "0a000000-0000-4000-8000-000000000002";
  type Pushed = { as: string; changes: { tbl: string; row: Record<string, unknown> }[] }[];
  const pushedRows = async (page: Page) => ((await (await page.request.get(`${STUB}/__pushed`)).json()) as Pushed).filter((p) => p.as === SARA_ID).flatMap((p) => p.changes);
  const owners = (page: Page, table: string) =>
    page.evaluate(async (table) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open("matn");
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const all = await new Promise<{ id: string; userId: string }[]>((resolve, reject) => {
        const r = db.transaction(table).objectStore(table).getAll();
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      db.close();
      return all.map((s) => `${s.id}|${s.userId}`).sort();
    }, table);

  async function seedGuest(page: Page, setId: string, cycleId: string) {
    await page.goto("/");
    await dbReady(page);
    await putRows(page, "sets", [setRecord(setId, "barbell-bench-press", 62500, 8, "2026-12-20T17:00:00.000Z")]);
    await putRows(page, "cycleLogs", [{ ...syncMeta(cycleId), date: "2026-12-18", kind: "period_start", flow: 2, note: "private note" }]);
  }

  // AUD-01 + التشفير: لا شيء من بيانات الضيف ينتقل أو يُرفع قبل اختيار صريح؛ الاختيار يُحفظ؛ سجل الدورة لا يُرفع إلا مشفَّرًا.
  test("guest data: explicit choice after login, remembered; private records upload only encrypted", async ({ page, context }, info) => {
    test.setTimeout(120_000);
    const n = info.project.name === "mobile" ? 1 : 2;
    const setId = `11111111-aaaa-4aaa-8aaa-00000000000${n}`;
    const cycleId = `22222222-aaaa-4aaa-8aaa-00000000000${n}`;
    await page.request.get(`${STUB}/__reset`);
    await seedGuest(page, setId, cycleId);

    await login(page, SARA);
    await expect(page.getByTestId("account-screen")).toBeVisible();
    const dialog = page.getByRole("dialog").filter({ has: page.getByTestId("guest-data-dialog") });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(SARA.email);
    expect((await sessionCookies(context)).length).toBeGreaterThan(0);
    // القرار لازم: Esc لا يغلقه، وما دام معلّقًا لا يتغير مالك أي سجل ولا يُرفع شيء.
    await page.keyboard.press("Escape");
    await page.waitForTimeout(2500);
    await expect(dialog).toBeVisible();
    expect(await owners(page, "sets")).toEqual([`${setId}|guest`]);
    expect(await pushedRows(page)).toEqual([]);

    // «أبقها على الجهاز فقط»: تبقى للضيف ولا تُرفع.
    await page.getByTestId("guest-keep").click();
    await expect(dialog).toBeHidden();
    await page.waitForTimeout(1500);
    expect(await owners(page, "sets")).toEqual([`${setId}|guest`]);
    expect(await pushedRows(page)).toEqual([]);

    // الاختيار محفوظ لهذا الحساب على هذا الجهاز: دخول ثانٍ لا يسأل ولا ينقل.
    await page.getByTestId("logout").click();
    await expect(page).toHaveURL(/\/login\?notice=out/);
    await login(page, SARA);
    await expect(page.getByTestId("profile-form")).toBeVisible();
    await expect(page.getByTestId("guest-move-later")).toBeVisible();
    await expect(page.getByTestId("guest-data-dialog")).toBeHidden();
    expect(await owners(page, "sets")).toEqual([`${setId}|guest`]);

    // النقل لاحقًا من صفحة الحساب، بتأكيد.
    await page.getByTestId("guest-move-later").click();
    await page.getByTestId("guest-move-later-confirm").click();
    await expect.poll(() => owners(page, "sets"), { timeout: 15_000 }).toEqual([`${setId}|${SARA_ID}`]);
    expect(await owners(page, "cycleLogs")).toEqual([`${cycleId}|${SARA_ID}`]);
    await expect.poll(async () => (await pushedRows(page)).filter((c) => c.row.id === setId).map((c) => `${c.tbl}:${String(c.row.weight_g)}`), { timeout: 20_000 }).toContain("set_logs:62500");
    // سجل الدورة محجوز: لا عبارة سر بعد، فلا يُرفع بأي شكل.
    await page.waitForTimeout(1500);
    expect((await pushedRows(page)).filter((c) => c.tbl === "cycle_logs")).toEqual([]);
    const vault = page.locator('[data-section="vault"]');
    await expect(vault).toHaveAttribute("data-vault-status", "none");

    // ضبط عبارة السر: الآن يُرفع، مشفَّرًا فقط.
    await vault.locator('input[name="vault-new"]').fill("قصير");
    await vault.locator('input[name="vault-repeat"]').fill("قصير");
    await page.getByTestId("vault-submit").click();
    await expect(vault.getByRole("alert")).toBeVisible();
    await expect(vault).toHaveAttribute("data-vault-status", "none");
    await vault.locator('input[name="vault-new"]').fill("جملة سر طويلة للاختبار 47");
    await vault.locator('input[name="vault-repeat"]').fill("جملة سر طويلة للاختبار 47");
    await page.getByTestId("vault-submit").click();
    await expect(vault).toHaveAttribute("data-vault-status", "unlocked", { timeout: 30_000 });
    await expect.poll(async () => (await pushedRows(page)).filter((c) => c.row.id === cycleId).length, { timeout: 20_000 }).toBeGreaterThan(0);
    const cycleWire = (await pushedRows(page)).filter((c) => c.tbl === "cycle_logs");
    for (const c of cycleWire) {
      expect(String(c.row.enc)).toMatch(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
      expect(c.row).toMatchObject({ logged_on: "1970-01-01", kind: "note", flow: null, note: null });
    }
    expect(JSON.stringify(cycleWire)).not.toMatch(/private note|period_start|2026-12-18/);
    // النسخة المحلية تبقى مقروءة كما هي.
    expect(await page.evaluate(async (id) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const r = indexedDB.open("matn");
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      const row = await new Promise<{ note: string; kind: string }>((resolve, reject) => {
        const r = db.transaction("cycleLogs").objectStore("cycleLogs").get(id);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      db.close();
      return `${row.kind}|${row.note}`;
    }, cycleId)).toBe("period_start|private note");

    // المفتاح يبقى على الجهاز بين الزيارات، ويُمسح عند الخروج؛ بعدها تُطلب العبارة، والخاطئة تُرفض.
    await page.reload();
    await expect(page.locator('[data-section="vault"]')).toHaveAttribute("data-vault-status", "unlocked", { timeout: 15_000 });
    await page.getByTestId("logout").click();
    await expect(page).toHaveURL(/\/login\?notice=out/);
    await login(page, SARA);
    const again = page.locator('[data-section="vault"]');
    await expect(again).toHaveAttribute("data-vault-status", "locked", { timeout: 15_000 });
    await again.locator('input[name="vault-current"]').fill("عبارة خاطئة تمامًا 1");
    await page.getByTestId("vault-submit").click();
    await expect(again.getByRole("alert")).toBeVisible({ timeout: 30_000 });
    await expect(again).toHaveAttribute("data-vault-status", "locked");
    await again.locator('input[name="vault-current"]').fill("جملة سر طويلة للاختبار 47");
    await page.getByTestId("vault-submit").click();
    await expect(again).toHaveAttribute("data-vault-status", "unlocked", { timeout: 30_000 });
  });

  test("guest data: «move» reowns and uploads; account page works; /admin stays 404; sign-out keeps the device copy", async ({ page, context }, info) => {
    const n = info.project.name === "mobile" ? 3 : 4;
    const setId = `11111111-aaaa-4aaa-8aaa-00000000000${n}`;
    await page.request.get(`${STUB}/__reset`);
    await seedGuest(page, setId, `22222222-aaaa-4aaa-8aaa-00000000000${n}`);
    await login(page, SARA);
    await expect(page.getByTestId("guest-data-dialog")).toBeVisible();
    await page.getByTestId("guest-move").click();
    await expect(page.getByTestId("guest-data-dialog")).toBeHidden();
    await expect.poll(() => owners(page, "sets"), { timeout: 15_000 }).toEqual([`${setId}|${SARA_ID}`]);
    await expect.poll(async () => (await pushedRows(page)).some((c) => c.row.id === setId), { timeout: 20_000 }).toBe(true);

    await expect(page.getByTestId("profile-form")).toBeVisible();
    await expect(page.locator('input[name="name"]')).toHaveValue("سارة القحطاني");
    await expect(page.locator('input[name="tel"]')).toHaveValue("051 234 5678");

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
    // جسم أكبر من الحد يُرفض قبل قراءته كاملًا (AUD-17)
    const big = await context.request.patch("/api/account/profile", { data: { fullName: "س".repeat(40_000) }, headers: SAME_ORIGIN });
    expect(big.status()).toBe(413);

    // الخروج: الجلسة تُمسح، والبيانات المحلية تبقى تحت معرّف الحساب
    await page.getByTestId("logout").click();
    await expect(page).toHaveURL(/\/login\?notice=out/);
    expect(await sessionCookies(context)).toHaveLength(0);
    expect(await owners(page, "sets")).toEqual([`${setId}|${SARA_ID}`]);
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login/);
  });

  // AUD-01: رابط البريد لا يفعل شيئًا بفتحه، ولا يُدخل متصفحًا لم يطلبه.
  test("email links: interstitial, no session from a confirmation link, recovery only in the requesting browser", async ({ page, context }) => {
    const calls = async () => (await (await page.request.get(`${STUB}/__calls`)).json()) as { path: string }[];
    const verifies = async () => (await calls()).filter((c) => c.path === "/auth/v1/verify").length;

    // نوع غير مستخدم (magiclink): لا زر، لا طلب.
    const before = await verifies();
    await page.goto("/auth/confirm?token_hash=confirm-sara&type=magiclink");
    await expect(page.getByTestId("confirm-link-screen")).toBeVisible();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByTestId("confirm-link-continue")).toHaveCount(0);

    // تأكيد الإيميل: فتح الرابط وحده لا يستهلك الرمز ولا يتصل بمزوّد الحسابات، والرمز يختفي من العنوان.
    await page.goto("/auth/confirm?token_hash=confirm-sara&type=signup");
    await expect(page.getByTestId("confirm-link-continue")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(page.url()).not.toContain("token_hash");
    expect(await verifies()).toBe(before);
    await page.getByTestId("confirm-link-continue").click();
    await expect(page).toHaveURL(/\/login\?notice=confirmed/);
    await expect(page.getByTestId("login-screen")).toBeVisible();
    expect(await verifies()).toBe(before + 1);
    // التأكيد لا يُدخل المتصفح في أي حساب.
    expect(await sessionCookies(context)).toHaveLength(0);

    // رابط استرجاع لم يُطلب من هذا المتصفح: مرفوض، بلا جلسة.
    await page.goto("/auth/confirm?token_hash=recover-sara&type=recovery");
    await page.getByTestId("confirm-link-continue").click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/auth\/confirm$/);
    expect(await sessionCookies(context)).toHaveLength(0);

    // هذا المتصفح طلب استرجاعًا لحساب آخر (المالك)، والرابط لحساب سارة: مرفوض، والجلسة التي أنشأها التحقق تُمسح.
    const base = `http://localhost:${process.env.PORT ?? "3000"}`;
    const intent = async (email: string) => ({ name: "matn-link-intent", value: await linkIntentValue(email, "stub-service-role-key"), url: `${base}/api/auth`, httpOnly: true, sameSite: "Strict" as const });
    await context.addCookies([await intent(OWNER.email)]);
    await page.goto("/auth/confirm?token_hash=recover-sara&type=recovery");
    await page.getByTestId("confirm-link-continue").click();
    await expect(page.getByRole("alert")).toBeVisible();
    expect(await sessionCookies(context)).toHaveLength(0);

    // الطلب خرج من هذا المتصفح لنفس الحساب: يفتح صفحة تغيير كلمة السر.
    await context.addCookies([await intent(SARA.email)]);
    await page.goto("/auth/confirm?token_hash=recover-sara&type=recovery");
    await page.getByTestId("confirm-link-continue").click();
    await expect(page).toHaveURL(/\/reset\/update/);
    expect((await sessionCookies(context)).length).toBeGreaterThan(0);

    // المسار نفسه: GET لا يوجد، وطلب من موقع آخر مرفوض.
    expect((await page.request.post("/api/auth/confirm", { data: { tokenHash: "confirm-sara", type: "signup" }, headers: { origin: "https://evil.example" } })).status()).toBe(403);
    expect((await page.request.post("/api/auth/confirm", { data: { tokenHash: "confirm-sara", type: "magiclink" }, headers: SAME_ORIGIN })).status()).toBe(422);
  });

  // AUD-06
  test("session cookies are Secure, SameSite=Lax, path /", async ({ page }) => {
    const res = await page.request.post("/api/auth/login", { data: SARA, headers: SAME_ORIGIN });
    expect(res.status()).toBe(200);
    const cookies = res.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie" && h.value.startsWith("sb-"));
    expect(cookies.length).toBeGreaterThan(0);
    for (const c of cookies) {
      const flags = c.value.replace(/^[^;]*/, "");
      expect(flags).toMatch(/;\s*Secure/i);
      expect(flags).toMatch(/;\s*SameSite=Lax/i);
      expect(flags).toMatch(/;\s*Path=\//i);
    }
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
    // AUD-03: الموقع لا ينادي التسجيل العام أبدًا (مغلق في سوبابيس)، والحساب يُنشأ بمفتاح الخدمة فقط بعد الفحص.
    expect(calls.some((c) => c.path === "/auth/v1/signup" || c.path === "/auth/v1/admin/users")).toBe(false);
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

  // AUD-05
  test("login limits: a guesser is stopped from its own address; the owner still signs in from another", async ({ page }) => {
    const from = (ip: string) => ({ ...SAME_ORIGIN, "x-real-ip": ip });
    const p = test.info().project.name === "mobile" ? 1 : 2;
    const attacker = `10.9.${p}.${Date.now() % 250}`;
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await page.request.post("/api/auth/login", { data: { email: BLOCKED.email, password: `wrong-password-${i}` }, headers: from(attacker) });
      statuses.push(res.status());
    }
    // عشر محاولات فاشلة ثم رفض لهذا الزوج (إيميل + عنوان) أيًّا كانت كلمة السر
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(statuses[10]).toBe(429);
    // نفس المهاجم على حساب سارة: 10 محاولات فاشلة، ثم سارة من عنوانها تدخل بكلمتها الصحيحة.
    for (let i = 0; i < 10; i++) await page.request.post("/api/auth/login", { data: { email: SARA.email, password: `wrong-password-${i}` }, headers: from(`10.8.${p}.${(Date.now() + i) % 250}`) });
    const victim = await page.request.post("/api/auth/login", { data: SARA, headers: from(`10.7.${p}.7`) });
    expect(victim.status()).toBe(200);
  });

  test("login limits: many failures on one email from many addresses ask for the human check instead of locking", async ({ page }) => {
    const p = test.info().project.name === "mobile" ? 1 : 2;
    const email = `stepup-${p}-${Date.now()}@matn.test`;
    for (let i = 0; i < 30; i++) {
      const res = await page.request.post("/api/auth/login", { data: { email, password: `wrong-password-${i}` }, headers: { ...SAME_ORIGIN, "x-real-ip": `10.6.${p}.${i + 1}` } });
      expect(res.status(), `attempt ${i}`).toBe(401);
      expect(((await res.json()) as { error: string }).error).toBe("invalid_credentials");
    }
    const next = await page.request.post("/api/auth/login", { data: { email, password: "wrong-password-x" }, headers: { ...SAME_ORIGIN, "x-real-ip": `10.6.${p}.99` } });
    expect(next.status()).toBe(401);
    expect(((await next.json()) as { error: string }).error).toBe("captcha_required");
    // النموذج يعرض الفحص ويبقي كلمة السر في الخانة.
    await login(page, { email, password: "another-wrong-1" });
    await expect(page.locator("[data-stub-turnstile]")).toBeVisible();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(page.locator('input[name="password"]')).toHaveValue("another-wrong-1");
    await expect(page).toHaveURL(/\/login/);
  });

  // AUD-07: الترويسات التي يكتبها العميل (غير الموثوقة) لا تغيّر العنوان المحسوب.
  test("client-chosen X-Forwarded-For does not reset the per-address limit", async ({ page }) => {
    const p = test.info().project.name === "mobile" ? 1 : 2;
    const ip = `10.5.${p}.${Date.now() % 250}`;
    const statuses: number[] = [];
    for (let i = 0; i < 22; i++) {
      const res = await page.request.post("/api/auth/login", { data: { email: `nobody-${i}-${Date.now()}@matn.test`, password: "wrong-guess-1" }, headers: { ...SAME_ORIGIN, "x-real-ip": ip, "x-forwarded-for": `172.16.${p}.${i + 1}` } });
      statuses.push(res.status());
    }
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(401));
    expect(statuses.slice(20)).toEqual([429, 429]);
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
      await page.goto("/auth/confirm?token_hash=confirm-sara&type=signup");
      await expect(page.getByTestId("confirm-link-continue")).toBeVisible();
      await snap("confirm-link");
      await page.request.get(`${STUB}/__reset`);
      await seedGuest(page, `11111111-aaaa-4aaa-8aaa-0000000000a${device === "mobile" ? 1 : 2}`, `22222222-aaaa-4aaa-8aaa-0000000000a${device === "mobile" ? 1 : 2}`);
      // قرار الوضع السابق (الداكن) محفوظ على الجهاز؛ يُمسح حتى يظهر السؤال من جديد للصورة.
      await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("matn-guest-choice:")).forEach((k) => localStorage.removeItem(k)));
      await login(page, SARA);
      await expect(page.getByTestId("guest-data-dialog")).toBeVisible();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(SHOTS, `guest-choice-${device}-${theme}.png`) });
      await page.getByTestId("guest-keep").click();
      await expect(page.getByTestId("profile-form")).toBeVisible();
      await snap("account");
      await page.locator('[data-section="vault"]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(SHOTS, `account-vault-${device}-${theme}.png`) });
      await page.getByTestId("delete-account").click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(SHOTS, `account-delete-${device}-${theme}.png`) });
      await page.keyboard.press("Escape");
      await page.context().clearCookies();
      await login(page, OWNER);
      await expect(page.getByTestId("account-screen")).toBeVisible();
      // جهاز مشترك: بيانات الضيف ما زالت عليه، فيُسأل حساب المالك أيضًا (القرار لكل حساب).
      await expect(page.getByTestId("guest-data-dialog")).toBeVisible();
      await page.getByTestId("guest-keep").click();
      await expect(page.getByTestId("guest-data-dialog")).toBeHidden();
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
