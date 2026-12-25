import { expect, test, type Page } from "@playwright/test";
import { quiet } from "./helpers";

/** يتطلب بناء إنتاج (الـ Service Worker لا يُسجَّل في وضع التطوير). */
async function swControlled(page: Page) {
  await page.waitForFunction(async () => {
    if (!("serviceWorker" in navigator)) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    return Boolean(reg?.active);
  });
}

test("بدون نت: الصفحات المزارة تعمل من المخزن، والبحث وصفحة التمرين كذلك", async ({ page, context }) => {
  test.setTimeout(120_000);
  await quiet(page);

  await page.goto("/");
  await swControlled(page);
  // الصفحة الأولى تجهّز الصفحات والحزم في الخلفية؛ نزور الباقي متصلين كما يفعل المستخدم.
  await page.goto("/library");
  await expect(page.getByTestId("library-count")).toHaveAttribute("data-total", "964");
  await page.goto("/body");
  await expect(page.locator("[data-body-viewer]").first()).toBeVisible();
  await page.goto("/library/chest-press-machine");
  await expect(page.getByTestId("exercise-steps")).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByTestId("settings-screen")).toBeVisible();
  await page.waitForTimeout(6000);

  await context.setOffline(true);

  await page.goto("/");
  await expect(page.getByRole("navigation").filter({ visible: true }).first()).toBeVisible();

  await page.goto("/library");
  await expect(page.getByTestId("library-count")).toHaveAttribute("data-total", "964");
  await page.getByRole("searchbox").fill("سحب أمامي");
  await expect(page.getByTestId("exercise-row").first()).toHaveAttribute("data-exercise-id", "lat-pulldown");
  await page.getByRole("searchbox").fill("squat");
  await expect(page.getByTestId("exercise-row").first()).toBeVisible();

  await page.goto("/body");
  await expect(page.locator("[data-body-viewer]").first()).toBeVisible();
  await page.getByTestId("open-muscle-list").click();
  await page.getByRole("dialog").locator('[data-muscle="quads"]').click();
  await page.getByRole("dialog").getByRole("button", { name: "تم" }).click();
  await expect(page.getByTestId("body-results").getByTestId("exercise-row").first()).toBeVisible();

  // تمرين زرناه: الشرح كاملًا من المخزن.
  await page.goto("/library/chest-press-machine");
  await expect(page.getByTestId("exercise-detail")).toHaveAttribute("data-exercise-id", "chest-press-machine");
  await expect(page.getByTestId("exercise-steps").locator("li").first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("exercise-steps").locator("li").first()).toBeVisible();

  // تمرين من نفس مجموعة العضلات لم نزره: هيكل الصفحة العام + حزمة الشرح المخزنة.
  await page.goto("/library/smith-machine-bench-press");
  await expect(page.getByTestId("exercise-detail")).toHaveAttribute("data-exercise-id", "smith-machine-bench-press");

  await page.goto("/settings");
  await expect(page.getByTestId("settings-screen")).toBeVisible();
  await page.goto("/credits");
  await expect(page.getByTestId("credits-screen")).toBeVisible();

  await context.setOffline(false);
});

test("حمّل المكتبة للعمل بدون نت: تقدم حقيقي ثم كل الشروح والصور متاحة", async ({ page, context }) => {
  test.setTimeout(240_000);
  await quiet(page);
  await page.goto("/settings");
  await swControlled(page);
  await page.reload();
  const box = page.getByTestId("offline-library");
  await expect(box).toHaveAttribute("data-status", "idle");
  await page.getByTestId("offline-download").click();
  await expect(box).toHaveAttribute("data-status", "running");
  await expect(page.getByTestId("offline-progress")).toBeVisible();
  await expect(box).toHaveAttribute("data-status", "done", { timeout: 200_000 });
  await expect(page.getByTestId("offline-done")).toContainText("ميجابايت");

  await context.setOffline(true);
  // تمرين لم يُفتح قط، من مجموعة عضلات أخرى، بصوره.
  await page.goto("/library/lat-pulldown");
  await expect(page.getByTestId("exercise-steps").locator("li").first()).toBeVisible();
  const image = page.getByTestId("exercise-images").locator("img").first();
  await expect(image).toBeVisible();
  await expect.poll(async () => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await context.setOffline(false);
});
