import { expect, test } from "@playwright/test";
import { dbReady, putRows, quiet, readRow, setRecord } from "./helpers";

test("التنقل: العناصر الجاهزة فقط، وكل رابط يفتح صفحة حقيقية", async ({ page }) => {
  await quiet(page);
  await page.goto("/body");
  const nav = page.getByRole("navigation").filter({ visible: true }).first();
  await expect(nav.getByRole("link", { name: "الجسم" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "المكتبة" })).toBeVisible();
  const hrefs = await nav.getByRole("link").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  for (const href of hrefs) {
    const response = await page.request.get(href ?? "/");
    expect(response.status(), href ?? "").toBe(200);
  }
  await nav.getByRole("link", { name: "المكتبة" }).click();
  await expect(page).toHaveURL(/\/library$/);
  await page.getByRole("link", { name: "الإعدادات" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("منع الفهرسة: robots.txt ووسم noindex", async ({ page }) => {
  const robots = await page.request.get("/robots.txt");
  expect(await robots.text()).toMatch(/Disallow: \/\s*$/m);
  // منع الفهرسة صار ترويسة من proxy.ts (X-Robots-Tag) بدل وسم داخل الصفحة، لتبقى الصفحات ثابتة وتعمل بدون نت.
  const response = await page.goto("/library");
  expect(response?.headers()["x-robots-tag"]).toMatch(/noindex/);
});

test("الإعدادات: صيغة المؤنث تغيّر النصوص وتثبت بعد إعادة التحميل", async ({ page }) => {
  await quiet(page);
  await page.goto("/body");
  await expect(page.getByText("اضغط على عضلة أو أكثر في المجسم، واسحب لتدويره.")).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByTestId("settings-screen")).toBeVisible();
  await page.getByRole("radio", { name: "عربي (مؤنث)" }).dispatchEvent("click");
  await expect(page.getByRole("radio", { name: "امرأة" })).toBeChecked();
  await page.goto("/body");
  await expect(page.getByText("اضغطي على عضلة أو أكثر في المجسم، واسحبي لتدويره.")).toBeVisible();
  // المجسم يتبع الصيغة: لا يُعرض مجسم الرجل لامرأة.
  await expect(page.locator("[data-body-viewer]").first()).toHaveAttribute("data-body-ready", "true");
  const models = await page.evaluate(() => performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => name.includes("/models/")));
  expect(models.some((name) => name.includes("body-male"))).toBe(false);
  await page.goto("/settings");

  await page.getByRole("radio", { name: "English" }).dispatchEvent("click");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
});

test("الإعدادات: تبديل المظهر والوحدة", async ({ page }) => {
  await quiet(page);
  await page.goto("/settings");
  const html = page.locator("html");
  const section = page.locator('[data-section="appearance"]');
  await section.getByRole("radio", { name: "فاتح" }).dispatchEvent("click");
  await expect(html).toHaveAttribute("data-theme", "light");
  await section.getByRole("radio", { name: "داكن" }).dispatchEvent("click");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");

  await page.getByRole("radio", { name: /رطل/ }).dispatchEvent("click");
  await expect(page.getByRole("radio", { name: /رطل/ })).toBeChecked();
  await page.reload();
  await expect(page.getByRole("radio", { name: /رطل/ })).toBeChecked();
});

test("دليل التثبيت: يفتح من الإعدادات بخطوات مصوّرة ويُغلق", async ({ page }) => {
  await quiet(page);
  await page.goto("/settings");
  await page.getByTestId("open-install-guide").click();
  const guide = page.getByTestId("install-guide");
  await expect(guide).toBeVisible();
  expect(await guide.locator("svg").count()).toBeGreaterThanOrEqual(2);
});

test("دليل التثبيت: يظهر تلقائيًا في سفاري آيفون أول زيارة فقط", async ({ page, isMobile }) => {
  test.skip(!isMobile, "الظهور التلقائي خاص بآيفون");
  await page.goto("/library");
  const guide = page.getByTestId("install-guide");
  await expect(guide).toBeVisible();
  await expect(guide).toHaveAttribute("data-platform", "ios");
  await expect(guide).toContainText("إضافة إلى الشاشة الرئيسية");
  await page.keyboard.press("Escape");
  await expect(guide).toBeHidden();
  await page.reload();
  await page.waitForTimeout(2000);
  await expect(page.getByTestId("install-guide")).toBeHidden();
});

test("حالة الحفظ: الضيف «محفوظ على الجوال»، والتعارض يعرض النسختين ويُحل باختيار المستخدم", async ({ page }) => {
  await quiet(page);
  await page.goto("/library");
  const indicator = page.getByTestId("sync-indicator").filter({ visible: true }).first();
  await expect(indicator).toHaveAttribute("data-sync-state", "local");
  await expect(indicator).toContainText("محفوظ على الجوال");

  await dbReady(page);
  const at = new Date().toISOString();
  const local = setRecord("e2e-conflict-set", "chest-press-machine", 60_000, 8, at);
  const server = { ...local, weightG: 62_500, enteredValue: 62.5, reps: 6, deviceId: "other-device", rev: 3, sync: "synced" };
  await putRows(page, "sets", [local]);
  await putRows(page, "conflicts", [
    { id: "e2e-conflict", table: "sets", recordId: local.id, userId: "guest", detectedAt: at, local, server, serverRev: 3, resolvedAt: null, resolution: null },
  ]);
  // الكتابة المباشرة في IndexedDB لا تُشعر الاستعلام الحي: نعيد التحميل كما يحدث بعد مزامنة في جلسة سابقة.
  await page.reload();

  await expect(indicator).toHaveAttribute("data-sync-state", "problem");
  await expect(indicator).toContainText("فيه مشكلة");
  await indicator.getByRole("button").click();

  const card = page.getByTestId("conflict-card");
  await expect(card).toHaveCount(1);
  await expect(page.getByTestId("sync-stat-conflicts")).toHaveText("1");
  await expect(card.getByTestId("conflict-local")).toContainText("60");
  await expect(card.getByTestId("conflict-local")).toContainText("8");
  await expect(card.getByTestId("conflict-server")).toContainText("62.5");
  await expect(card.getByTestId("conflict-server")).toContainText("6");

  await card.getByRole("button", { name: "اعتمد نسخة الحساب" }).click();
  await expect(page.getByTestId("conflict-card")).toHaveCount(0);
  await expect.poll(async () => (await readRow(page, "sets", local.id))?.weightG).toBe(62_500);
  const conflict = await readRow(page, "conflicts", "e2e-conflict");
  expect(conflict?.resolution).toBe("server");
  await expect(indicator).not.toHaveAttribute("data-sync-state", "problem");
});

test("صفحة الحقوق: نسبة المجسم وحالة الصور بصدق", async ({ page }) => {
  await quiet(page);
  await page.goto("/credits");
  await expect(page.getByTestId("credits-bodyparts3d")).toContainText("BodyParts3D");
  await expect(page.getByTestId("credits-bodyparts3d")).toContainText("Share Alike 2.1 Japan");
  await expect(page.getByTestId("credits-images-status")).toContainText("غير مؤكدة");
  await expect(page.getByText("free-exercise-db").first()).toBeVisible();
});
