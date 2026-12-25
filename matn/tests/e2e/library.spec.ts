import { expect, test } from "@playwright/test";
import { dbReady, putRows, quiet, setRecord } from "./helpers";

test.beforeEach(async ({ page }) => quiet(page));

const total = (page: import("@playwright/test").Page) => page.getByTestId("library-count");

test("المكتبة: بحث عربي وإنجليزي وبأرقام عربية", async ({ page }) => {
  await page.goto("/library");
  await expect(total(page)).toHaveAttribute("data-total", "964");
  // القائمة تُرسم على دفعات لا ألف صف مرة واحدة.
  expect(await page.getByTestId("exercise-row").count()).toBeLessThanOrEqual(80);

  const search = page.getByRole("searchbox");
  await search.fill("سحب أمامي");
  await expect(page.getByTestId("exercise-row").first()).toHaveAttribute("data-exercise-id", "lat-pulldown");

  await search.fill("lat pulldown");
  await expect(page.locator('[data-exercise-id="lat-pulldown"]').first()).toBeVisible();
  const english = Number(await total(page).getAttribute("data-total"));
  expect(english).toBeGreaterThan(0);
  expect(english).toBeLessThan(964);

  await search.fill("zzzzqqq");
  await expect(total(page)).toHaveAttribute("data-total", "0");
  await expect(page.getByTestId("library-list")).toHaveCount(0);
});

test("المكتبة: التصنيف والفلاتر تضيّق النتائج", async ({ page, isMobile }) => {
  await page.goto("/library");
  await expect(total(page)).toHaveAttribute("data-total", "964");

  await page.locator('[data-category="cable"]').click();
  const cable = Number(await total(page).getAttribute("data-total"));
  expect(cable).toBeGreaterThan(0);
  expect(cable).toBeLessThan(964);

  if (isMobile) await page.getByTestId("open-filters").click();
  const panel = isMobile ? page.getByRole("dialog") : page.getByRole("complementary");
  await panel.locator('[data-filter="muscle:lats"]').click();
  await panel.locator('[data-filter="level:beginner"]').click();
  if (isMobile) await page.getByTestId("apply-filters").click();

  await expect.poll(async () => Number(await total(page).getAttribute("data-total"))).toBeLessThan(cable);
  expect(Number(await total(page).getAttribute("data-total"))).toBeGreaterThan(0);
  await expect(page.locator('[data-exercise-id="lat-pulldown"]').first()).toBeVisible();
});

test("صفحة التمرين: شرح مراجَع، عضلات، بدائل، وسجل فارغ بصدق", async ({ page }) => {
  await page.goto("/library");
  await page.getByRole("searchbox").fill("جهاز ضغط الصدر");
  await page.locator('[data-exercise-id="chest-press-machine"]').first().click();
  await expect(page).toHaveURL(/\/library\/chest-press-machine$/);

  const detail = page.getByTestId("exercise-detail");
  await expect(detail).toHaveAttribute("data-reviewed", "true");
  await expect(detail.getByRole("heading", { level: 1 })).toHaveText("جهاز ضغط الصدر");
  await expect(page.getByTestId("exercise-steps").locator("li")).not.toHaveCount(0);
  await expect(page.getByTestId("exercise-mistakes")).toBeVisible();
  await expect(page.getByTestId("exercise-breathing")).toBeVisible();
  await expect(page.getByTestId("exercise-images").locator("img")).toHaveCount(2);
  await expect(page.getByTestId("load-line")).toHaveAttribute("data-load-type", "machine");
  await expect(page.getByTestId("exercise-alternatives").getByTestId("exercise-row").first()).toBeVisible();
  await expect(page.locator("[data-body-viewer]")).toBeVisible();
  // لا مقاطع موثّقة: لا iframe ولا عنصر فيديو.
  await expect(page.locator("iframe, video")).toHaveCount(0);
  // لا سجل: حالة فارغة صريحة بدون أرقام.
  await expect(page.getByTestId("exercise-history")).toContainText("ما سجلت هذا التمرين بعد");
  await expect(page.getByTestId("history-last")).toHaveCount(0);
});

test("صفحة التمرين: الرابط العميق يعمل عند إعادة التحميل، والسجل من القاعدة المحلية", async ({ page }) => {
  await page.goto("/library/chest-press-machine");
  await expect(page.getByTestId("exercise-detail")).toBeVisible();
  await dbReady(page);
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  await putRows(page, "sets", [
    setRecord("e2e-set-1", "chest-press-machine", 40_000, 10, day(9)),
    setRecord("e2e-set-2", "chest-press-machine", 50_000, 8, day(5)),
    setRecord("e2e-set-3", "chest-press-machine", 45_000, 9, day(1)),
  ]);
  await page.reload();
  await expect(page.getByTestId("exercise-detail")).toHaveAttribute("data-exercise-id", "chest-press-machine");
  await expect(page.getByTestId("history-session")).toHaveCount(3);
  await expect(page.getByTestId("history-last")).toContainText("45");
  await expect(page.getByTestId("history-last")).toContainText("9");
  await expect(page.getByTestId("history-best")).toContainText("50");
});

test("تمرين غير مراجَع: الاسم العربي + تنبيه + النص الإنجليزي الأصلي باتجاه LTR", async ({ page }) => {
  await page.goto("/library/3-4-sit-up");
  const detail = page.getByTestId("exercise-detail");
  await expect(detail).toHaveAttribute("data-reviewed", "false");
  await expect(page.getByTestId("exercise-unreviewed")).toBeVisible();
  await expect(page.getByTestId("exercise-steps")).toHaveCount(0);
  const original = page.getByTestId("exercise-steps-original").locator("ol");
  await expect(original).toHaveAttribute("dir", "ltr");
  await expect(original).toHaveAttribute("lang", "en");
});

test("تمرين غير موجود: رسالة واضحة لا صفحة فارغة", async ({ page }) => {
  await page.goto("/library/no-such-exercise-xyz");
  await expect(page.getByText("هذا التمرين غير موجود")).toBeVisible();
});
