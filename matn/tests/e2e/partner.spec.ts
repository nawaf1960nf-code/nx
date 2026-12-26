import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { quiet } from "./helpers";
import { checkNarrow, collectProblems, cspViolations, expectNoSecrets, MASCULINE, P8_ENABLED, P8_USERS, p8Reset, p8Table, shots, signIn } from "./phase8-stub/helpers";

/**
 * شريك التمرين بين متصفحين، على بناء الحسابات مقابل tests/e2e/phase8-stub (الدوال الحقيقية على PostgreSQL محلي).
 *   bash tests/e2e/phase8-stub/run.sh &
 *   <STUB_ENV كما في auth-configured.spec.ts لكن NEXT_PUBLIC_SUPABASE_URL=http://localhost:54398 و NEXT_PUBLIC_SITE_URL=http://localhost:3246>
 *   NEXT_DIST_DIR=.next-p8s npm run build && NEXT_DIST_DIR=.next-p8s npx next start -p 3246
 *   MATN_E2E_P8_STUB=1 PORT=3246 npx playwright test tests/e2e/partner.spec.ts tests/e2e/trainer.spec.ts
 * حدود المحاولات الحقيقية تعمل هنا: بعد نحو 3 تشغيلات متتالية على نفس خادم الموقع يُرفض إدخال الرمز لساعة؛ أعد تشغيل الخادم.
 * لا يثبت سلوك سوبابيس الحقيقي (JWT، PostgREST)؛ صلاحيات الجداول نفسها في tests/rls.
 */

const SHOTS = path.resolve(__dirname, "../../docs/screens/phase8");
mkdirSync(SHOTS, { recursive: true });

const share = (page: Page, group: string, key: string) => page.getByTestId(group).locator(`[data-share="${key}"]`).getByRole("switch");
const apiText = async (page: Page, url: string) => JSON.stringify(await (await page.request.get(url)).json());

test.describe("accounts not configured", () => {
  test.skip(P8_ENABLED, "runs on the default (no keys) build");

  test("بلا مفاتيح: لا مدخل للشريك ولا المدرب، والمسارات غير موجودة", async ({ page, request }) => {
    await quiet(page);
    await page.goto("/settings");
    await expect(page.getByTestId("settings-data")).toBeVisible();
    for (const id of ["settings-partner", "settings-trainer", "settings-my-trainer"]) await expect(page.getByTestId(id)).toHaveCount(0);
    await expect(page.locator('[data-section="people"]')).toHaveCount(0);
    await expect(page.locator('a[href^="/partner"], a[href^="/trainer"]')).toHaveCount(0);
    for (const p of ["/partner", "/trainer", "/trainer/mine"]) expect((await request.get(p, { maxRedirects: 0 })).status(), p).toBe(404);
    for (const p of ["/api/partner", "/api/trainer", "/api/trainer/mine"]) expect((await request.get(p)).status(), p).toBe(503);
    await page.goto("/partner");
    await expect(page.getByTestId("partner-screen")).toHaveCount(0);
  });
});

test.describe("partner between two browsers", () => {
  test.skip(!P8_ENABLED, "needs the phase 8 stub build (see the header of this file)");

  test("دعوة ← قبول ← ما يظهر هو المختار فقط ← تغيير المشاركة ← رمز لمرة واحدة ← إنهاء فوري", async ({ browser, request }, info) => {
    test.setTimeout(240_000);
    const use = { ...info.project.use, baseURL: info.project.use.baseURL };
    const net = info.project.name === "mobile" ? 11 : 12;

    // بلا جلسة: الصفحة تحوّل للدخول، والواجهة البرمجية ترفض.
    const anon = await request.get("/partner", { maxRedirects: 0 });
    expect(anon.status()).toBe(307);
    expect(anon.headers()["location"]).toMatch(/\/login\?next=%2Fpartner$/);
    expect((await request.get("/api/partner")).status()).toBe(401);

    const saraCtx = await browser.newContext(use);
    const nouraCtx = await browser.newContext(use);
    const otherCtx = await browser.newContext(use);
    const sara = await signIn(saraCtx, P8_USERS.sara, { voice: "ar-f", ip: `10.${net}.0.1` });
    await p8Reset(sara);
    const problems = collectProblems(sara);
    const noura = await signIn(nouraCtx, P8_USERS.noura, { voice: "ar-f", ip: `10.${net}.0.2` });
    const problemsN = collectProblems(noura);

    /* سارة تدعو: تشارك «اليوم» (الافتراضي) + «السلسلة» فقط. */
    await sara.goto("/settings");
    await sara.getByTestId("settings-partner").click();
    await expect(sara.getByTestId("partner-screen")).toBeVisible();
    await expect(sara.getByTestId("partner-never")).toBeVisible();
    await share(sara, "partner-invite-shares", "streak").click();
    await sara.getByTestId("partner-invite-create").click();
    const code = await sara.getByTestId("invite-code").getAttribute("data-code");
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
    await expect(sara.getByTestId("partner-invite-row")).toHaveCount(1);
    // القاعدة لا تحفظ نص الرمز.
    expect(JSON.stringify(await p8Table(sara, "partner_invites"))).not.toContain(code!);
    await shots(sara, SHOTS, "partner-invite", info.project.name);

    /* نورة تقبل بالرمز، ولا تشارك شيئًا من عندها. */
    await noura.goto("/partner");
    await noura.getByTestId("partner-accept-code").fill(code!.toLowerCase().replace(/(.{4})/g, "$1 ").trim());
    // قبل القبول: من صاحبة الدعوة (الاسم الأول فقط) وما ستشاركه. لا رابط بعد، والرمز لم يُستهلك.
    await noura.getByTestId("partner-accept-check").click();
    const peek = noura.getByTestId("partner-accept-peek");
    await expect(peek).toBeVisible();
    await expect(noura.getByTestId("partner-accept-name")).toHaveText("سارة");
    await expect(peek).not.toContainText("القحطاني");
    await expect(noura.getByTestId("partner-accept-their-shares")).toContainText("سلسلة أيام التمرين");
    expect(await p8Table(noura, "partner_links")).toHaveLength(0);
    await expect(peek).not.toContainText(MASCULINE);
    await shots(noura, SHOTS, "partner-accept-peek", info.project.name);
    await checkNarrow(noura, "/partner peek");
    // التراجع لا يربط ولا يستهلك الرمز.
    await noura.getByTestId("partner-accept-cancel").click();
    expect(await p8Table(noura, "partner_links")).toHaveLength(0);
    await noura.getByTestId("partner-accept-check").click();
    await expect(peek).toBeVisible();
    await noura.getByTestId("partner-accept-submit").click();
    const link = noura.getByTestId("partner-link");
    await expect(link).toHaveCount(1);
    await expect(link).toContainText("سارة");
    await expect(link).not.toContainText("القحطاني"); // الاسم الأول فقط
    await expect(link.getByTestId("partner-today")).toHaveAttribute("data-done", "true");
    await expect(link.getByTestId("partner-streak")).toHaveAttribute("data-streak", "2");
    await expect(link.getByTestId("partner-summary")).toHaveCount(0);
    await expect(link.getByTestId("partner-prs")).toHaveCount(0);
    await expect(noura.locator("main")).not.toContainText("يوم الدفع");
    // ما يرجعه السيرفر لنورة: لا ملخص ولا أرقام ولا أي حقل خاص.
    let seen = await apiText(noura, "/api/partner?offset=0");
    expectNoSecrets(seen, "partner overview (today+streak)");
    for (const word of ["يوم الدفع", "weight_g", "62500", '"summary":{', '"prs":[', "sara@matn.test", "القحطاني"]) expect(seen.includes(word), word).toBe(false);
    // سارة لا ترى شيئًا عن نورة (لم تشارك شيئًا).
    await sara.reload();
    await expect(sara.getByTestId("partner-link")).toContainText("نورة");
    await expect(sara.getByTestId("partner-theirs-none")).toBeVisible();
    await expect(sara.getByTestId("partner-invite-row")).toHaveCount(0);

    /* الرمز لمرة واحدة: طرف ثالث لا يدخل به. */
    const other = await signIn(otherCtx, P8_USERS.other, { ip: `10.${net}.0.3` });
    await other.goto("/partner");
    await other.getByTestId("partner-accept-code").fill(code!);
    await other.getByTestId("partner-accept-check").click();
    await expect(other.getByRole("alert").first()).toBeVisible();
    await expect(other.getByTestId("partner-link")).toHaveCount(0);
    expectNoSecrets(await apiText(other, "/api/partner?offset=0"), "third party");
    expect((await apiText(other, "/api/partner?offset=0")).includes("سارة")).toBe(false);

    /* دعوة ملغاة لا تعمل. */
    await sara.getByTestId("partner-invite-create").click();
    const revoked = await sara.getByTestId("invite-code").getAttribute("data-code");
    await sara.getByTestId("partner-invite-revoke").click();
    await expect(sara.getByTestId("partner-invite-row")).toHaveCount(0);
    await other.getByTestId("partner-accept-code").fill(revoked!);
    await other.getByTestId("partner-accept-check").click();
    await expect(other.getByRole("alert").first()).toBeVisible();
    await expect(other.getByTestId("partner-link")).toHaveCount(0);

    /* سارة تضيف الملخص والأرقام القياسية وتوقف «اليوم». */
    await share(sara, "partner-mine", "summary").click();
    await expect(sara.getByTestId("partner-mine").locator('[data-share="summary"]')).toHaveAttribute("data-on", "true");
    await share(sara, "partner-mine", "prs").click();
    await expect(sara.getByTestId("partner-mine").locator('[data-share="prs"]')).toHaveAttribute("data-on", "true");
    await share(sara, "partner-mine", "today").click();
    await expect(sara.getByTestId("partner-mine").locator('[data-share="today"]')).toHaveAttribute("data-on", "false");
    await noura.reload();
    await expect(link.getByTestId("partner-summary")).toContainText("يوم الدفع");
    await expect(link.getByTestId("partner-prs")).toBeVisible();
    await expect(link.getByTestId("partner-today")).toHaveCount(0);
    seen = await apiText(noura, "/api/partner?offset=0");
    expectNoSecrets(seen, "partner overview (summary+prs)");
    expect(seen).toContain("62500"); // الرقم القياسي المشارك (وزن مرفوع، لا وزن جسم)
    for (const word of ["today_done", "note", "machine_label", '"rir"', "body", "sara@matn.test"]) expect(seen.includes(word), word).toBe(false);
    await shots(noura, SHOTS, "partner-linked", info.project.name);
    await checkNarrow(noura, "/partner");
    await expect(noura.locator("main")).not.toContainText(MASCULINE);

    /* سجل سارة: كل ما جرى. */
    await sara.reload();
    await expect(sara.getByTestId("partner-log-row").first()).toBeVisible();
    const events = await sara.getByTestId("partner-log-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-event")));
    for (const e of ["invite_created", "link_started", "shares_changed", "viewed", "invite_revoked"]) expect(events, e).toContain(e);
    await expect(sara.locator("main")).not.toContainText(MASCULINE);
    await shots(sara, SHOTS, "partner-owner", info.project.name);

    /* نورة تنهي الربط: يسري فورًا عند الطرفين. */
    await noura.getByTestId("partner-end").click();
    await noura.getByTestId("partner-end-confirm").click();
    await expect(noura.getByTestId("partner-link")).toHaveCount(0);
    const afterN = await apiText(noura, "/api/partner?offset=0");
    expect(afterN.includes("يوم الدفع") || afterN.includes("62500") || afterN.includes("سارة")).toBe(false);
    const afterS = await apiText(sara, "/api/partner?offset=0");
    expect(afterS.includes("نورة")).toBe(false);
    await sara.reload();
    await expect(sara.getByTestId("partner-link")).toHaveCount(0);
    await expect(sara.locator('[data-testid="partner-log-row"][data-event="link_ended"]')).toHaveCount(1);
    // تغيير مشاركة رابط منتهٍ مرفوض.
    const links = await p8Table(sara, "partner_links");
    const dead = await saraCtx.request.patch("/api/partner/link", { headers: { origin: use.baseURL! }, data: { linkId: links[0].id, shares: { today: true, streak: true, summary: true, prs: true } } });
    expect(dead.status()).toBe(404);

    expect(await cspViolations(sara)).toEqual([]);
    expect(await cspViolations(noura)).toEqual([]);
    expect(problems).toEqual([]);
    expect(problemsN).toEqual([]);
    await Promise.all([saraCtx.close(), nouraCtx.close(), otherCtx.close()]);
  });
});
