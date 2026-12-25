import { expect, test, type Page } from "@playwright/test";
import { dbReady, putRows, quiet, readRow, setRecord } from "./helpers";

test.beforeEach(async ({ page }) => quiet(page));

async function pickMuscles(page: Page, ids: string[]) {
  await page.getByTestId("open-muscle-list").click();
  const sheet = page.getByRole("dialog");
  for (const id of ids) await sheet.locator(`[data-muscle="${id}"]`).click();
  await sheet.getByRole("button", { name: "تم" }).click();
  await expect(sheet).toBeHidden();
}

test("الجسم: اختيار عضلات ← تمارين مرتبة ← معاينة تمرين ← حفظه", async ({ page }) => {
  await page.goto("/body");
  await expect(page.locator("[data-body-viewer]").first()).toBeVisible();
  await pickMuscles(page, ["chest", "triceps"]);
  await expect(page.getByTestId("selected-muscles")).toHaveAttribute("data-ids", "chest,triceps");

  const count = page.getByTestId("body-results-count");
  await expect.poll(async () => Number(await count.getAttribute("data-total"))).toBeGreaterThan(10);
  const all = Number(await count.getAttribute("data-total"));
  await expect(page.getByTestId("body-results").getByTestId("exercise-row").first()).toBeVisible();

  // «بدون حديد» يضيّق القائمة.
  await page.getByRole("radio", { name: "بدون حديد" }).dispatchEvent("click");
  await expect.poll(async () => Number(await count.getAttribute("data-total"))).toBeLessThan(all);
  await page.getByRole("radio", { name: "الكل" }).dispatchEvent("click");

  await page.getByTestId("build-workout").click();
  const preview = page.getByTestId("workout-preview");
  await expect(preview).toBeVisible();
  const items = preview.getByTestId("preview-item");
  const before = await items.count();
  expect(before).toBeGreaterThanOrEqual(2);
  const minutes = Number((await page.getByTestId("preview-minutes").innerText()).replace(/\D+/g, ""));
  expect(minutes).toBeGreaterThan(5);
  expect(minutes).toBeLessThanOrEqual(60);

  // تبديل تمرين ببديله.
  const firstId = await items.first().getAttribute("data-exercise-id");
  await items.first().locator('[data-action="swap"]').click();
  await page.getByTestId("swap-options").locator("button").first().click();
  await expect(items.first()).not.toHaveAttribute("data-exercise-id", firstId ?? "");
  await expect(items).toHaveCount(before);

  // حذف تمرين يحدّث العدد.
  await items.last().locator('[data-action="remove"]').click();
  await expect(items).toHaveCount(before - 1);
  await expect(page.getByTestId("preview-exercises")).toHaveText(String(before - 1));

  // شاشة التمرين لم تُبنَ بعد: الزر يحفظ في «تماريني المحفوظة» ويقول ذلك، أو يبدأ إن صارت جاهزة.
  const primary = page.getByTestId("preview-primary");
  if ((await primary.getAttribute("data-kind")) === "save") {
    await primary.click();
    const saved = page.getByTestId("saved-workout");
    await expect(saved).toHaveCount(1);
    await expect(saved).toContainText("الصدر");
    await page.reload();
    await expect(page.getByTestId("saved-workout")).toHaveCount(1);
    // فتح المحفوظ يعرض نفس التمارين.
    await page.getByTestId("saved-workout").locator("button").first().click();
    await expect(page.getByTestId("preview-item")).toHaveCount(before - 1);
  } else {
    await primary.click();
    await expect(page).toHaveURL(/\/workout\/start\?adhoc=1/);
    expect(await readRow(page, "meta", "adhoc:pendingDay")).toBeTruthy();
  }
});

test("خريطة الأسبوع: فارغة بصدق، ثم تعدّ المجموعات المسجلة فعلًا", async ({ page }) => {
  await page.goto("/body");
  await expect(page.locator("[data-body-viewer]").first()).toBeVisible();
  await page.getByRole("radio", { name: "خريطة الأسبوع" }).dispatchEvent("click");
  const map = page.getByTestId("week-map");
  await expect(map).toHaveAttribute("data-total-sets", "0");
  await expect(map).toContainText("10");
  await expect(map).toContainText("20");
  await expect(page.getByTestId("week-muscle")).toHaveCount(0);

  await dbReady(page);
  const now = new Date().toISOString();
  await putRows(
    page,
    "sets",
    Array.from({ length: 4 }, (_, i) => setRecord(`e2e-week-${i}`, "chest-press-machine", 40_000, 8, now, { setIndex: i })),
  );
  // الكتابة المباشرة في IndexedDB لا تُشعر الاستعلام الحي، فنعيد التحميل كما لو رجع المستخدم بعد تمرين.
  await page.reload();
  await expect(page.locator("[data-body-viewer]").first()).toBeVisible();
  await page.getByRole("radio", { name: "خريطة الأسبوع" }).dispatchEvent("click");
  await expect(map).toHaveAttribute("data-total-sets", "4");
  const chest = page.locator('[data-testid="week-muscle"][data-muscle="chest"]');
  await expect(chest).toHaveAttribute("data-sets", "4");
  await expect(chest).toHaveAttribute("data-status", "low");
  // العضلات المساعدة تأخذ نصف مجموعة.
  await expect(page.locator('[data-testid="week-muscle"][data-muscle="triceps"]')).toHaveAttribute("data-sets", "2");
});
