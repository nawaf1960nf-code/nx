import { expect, test, type Page } from "@playwright/test";
import { DAY_MS, DAY_ONE, chooseProgram, collectErrors, fieldValue, openFresh, readAll, restRemaining, startSkippingReadiness, typeField, workSets } from "./workout-helpers";

async function logChestSet(page: Page, weight: string, reps: string): Promise<void> {
  await typeField(page, 0, weight);
  await typeField(page, 1, reps);
  await page.getByTestId("log-set").click();
}

test("إغلاق التطبيق وسط التمرين: يرجع لنفس المكان بكل المجموعات والمؤقت والخانات", async ({ page, context }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);

  await logChestSet(page, "80", "8");
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  await page.getByTestId("rest-skip").click();
  await logChestSet(page, "82.5", "7");
  await expect(page.getByTestId("logged-set")).toHaveCount(2);
  const remaining = await restRemaining(page);
  // قيمة مكتوبة ولم تُحفظ بعد.
  await typeField(page, 0, "77.5");
  await page.waitForTimeout(700);

  // قتل الصفحة ثم فتح جديد في نفس المتصفح.
  await page.close();
  const reopened = await context.newPage();
  const errors = collectErrors(reopened);
  await reopened.clock.fastForward(30_000);
  await reopened.goto("/");
  // الزر الأساسي يصير «كمّل التمرين».
  await expect(reopened.getByTestId("start-workout")).toContainText("كمّل التمرين");
  await reopened.getByTestId("start-workout").click();

  await expect(reopened.getByTestId("workout")).toHaveAttribute("data-phase", "work");
  await expect(reopened.getByTestId("exercise-name")).toContainText("جهاز ضغط الصدر");
  await expect(reopened.getByTestId("logged-set")).toHaveCount(2);
  await expect(reopened.getByTestId("set-label")).toContainText("3");
  expect(await fieldValue(reopened, 0)).toBe("77.5");
  await expect(reopened.getByTestId("rest-timer")).toBeVisible();
  const after = await restRemaining(reopened);
  expect(after).toBeLessThanOrEqual(remaining - 29);
  expect(after).toBeGreaterThanOrEqual(remaining - 60);

  const sets = await workSets(reopened);
  expect(sets.map((s) => [s.weightG, s.reps])).toEqual([
    [80000, 8],
    [82500, 7],
  ]);
  expect((await readAll(reopened, "sessions")).map((s) => s.status)).toEqual(["active"]);
  expect(errors).toEqual([]);
});

test("بدون نت وسط التمرين: التسجيل وإعادة التحميل والإنهاء والسجل كلها تعمل", async ({ page, context }) => {
  test.setTimeout(180_000);
  await openFresh(page);
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker?.getRegistration())?.active));
  await chooseProgram(page);
  // شاشة اليوم تجهّز صفحات التمرين في الخلفية.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const names = (await caches.keys()).filter((n) => n.startsWith("matn-pages"));
          const hits = await Promise.all(names.map(async (n) => Boolean(await (await caches.open(n)).match("/workout/summary"))));
          return hits.some(Boolean);
        }),
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.waitForTimeout(3000);

  await context.setOffline(true);

  // بداية التمرين نفسها بدون نت.
  await startSkippingReadiness(page);
  await logChestSet(page, "80", "8");
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  await page.getByTestId("rest-skip").click();

  await page.reload();
  await expect(page.getByTestId("exercise-name")).toContainText("جهاز ضغط الصدر");
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("logged-set")).toHaveCount(2);

  await page.getByTestId("menu-open").click();
  await page.getByTestId("menu-finish").click();
  await page.getByTestId("confirm-finish").click();
  await expect(page.getByTestId("summary")).toBeVisible();
  await expect(page.getByTestId("summary-sets")).toContainText("2");

  await page.goto("/history");
  await expect(page.getByTestId("history-session")).toHaveCount(1);
  await page.getByTestId("history-session").click();
  await expect(page.getByTestId("history-set")).toHaveCount(2);

  const sets = await workSets(page);
  expect(sets.map((s) => s.weightG)).toEqual([80000, 80000]);
  // لا شيء انحذف محليًا بانتظار السيرفر.
  expect((await readAll(page, "sessions")).map((s) => s.status)).toEqual(["done"]);
  await context.setOffline(false);
});

test("رقم قياسي، تعديل مجموعة مع سجل التعديلات، حذف وتراجع واسترجاع من المحذوفات", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);

  // الجلسة الأولى: خط الأساس.
  await startSkippingReadiness(page);
  await logChestSet(page, "80", "8");
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  await page.getByTestId("menu-open").click();
  await page.getByTestId("menu-finish").click();
  await page.getByTestId("confirm-finish").click();
  await expect(page.getByTestId("summary")).toBeVisible();
  // أول جلسة: لا أرقام قياسية وهمية.
  await expect(page.getByTestId("pr-celebration")).toHaveCount(0);

  // الأسبوع الجاي: وزن أعلى = رقم قياسي حقيقي.
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 7 * DAY_MS));
  await page.goto("/");
  await startSkippingReadiness(page);
  await logChestSet(page, "85", "8");
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  await page.getByTestId("rest-skip").click();
  await logChestSet(page, "85", "7");
  await expect(page.getByTestId("logged-set")).toHaveCount(2);

  // حاسبة الصفائح من قائمة الأدوات لا تظهر لجهاز؛ نفتح تعديل المجموعة من شاشة التمرين.
  await page.getByTestId("logged-set").first().click();
  await expect(page.getByTestId("edit-history-empty")).toBeVisible();
  await page.getByRole("dialog").locator("input").first().fill("87.5");
  await page.getByRole("dialog").locator("input").first().blur();
  await page.getByTestId("edit-save").click();
  await expect(page.getByTestId("logged-set").first()).toContainText("87.5");

  await page.getByTestId("menu-open").click();
  await page.getByTestId("menu-finish").click();
  await page.getByTestId("confirm-finish").click();
  await expect(page.getByTestId("summary")).toBeVisible();
  await expect(page.getByTestId("pr-celebration")).toBeVisible();
  await expect(page.getByTestId("pr-list")).toContainText("جهاز ضغط الصدر");

  // تفاصيل الجلسة: سجل التعديلات يعرض القيمة قبل وبعد.
  await page.getByTestId("summary-history").click();
  await expect(page.getByTestId("history-set")).toHaveCount(2);
  await page.getByTestId("history-set").first().click();
  await expect(page.getByTestId("edit-history-list").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("edit-history-list")).toContainText("85");
  await expect(page.getByTestId("edit-history-list")).toContainText("87.5");
  const revisions = await readAll(page, "setRevisions");
  expect(revisions).toHaveLength(1);

  // حذف مع تراجع من التنبيه.
  await page.getByTestId("edit-delete").click();
  await expect(page.getByTestId("history-set")).toHaveCount(1);
  await page.getByRole("button", { name: "تراجع" }).click();
  await expect(page.getByTestId("history-set")).toHaveCount(2);

  // حذف نهائي من الواجهة ثم استرجاع من المحذوفات (30 يوم).
  await page.getByTestId("history-set").nth(1).click();
  await page.getByTestId("edit-delete").click();
  await expect(page.getByTestId("history-set")).toHaveCount(1);
  const all = await readAll(page, "sets");
  expect(all).toHaveLength(3);
  expect(all.filter((s) => s.deletedAt !== null)).toHaveLength(1);

  await page.goto("/history");
  await expect(page.getByTestId("history-session")).toHaveCount(2);
  await page.getByRole("tab").nth(1).click();
  await expect(page.getByTestId("deleted-set")).toHaveCount(1);
  await page.getByTestId("deleted-set").getByTestId("restore").click();
  await expect(page.getByTestId("deleted-set")).toHaveCount(0);
  expect((await readAll(page, "sets")).filter((s) => s.deletedAt !== null)).toHaveLength(0);

  expect(errors).toEqual([]);
});

test("ألم أو دوخة: نصيحة توقف بدون تشخيص، والتمرين ينحفظ", async ({ page }) => {
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);
  await logChestSet(page, "80", "8");
  await expect(page.getByTestId("logged-set")).toHaveCount(1);

  await page.getByTestId("safety-open").click();
  await page.getByTestId("symptom-chest_pain").click();
  await expect(page.getByTestId("safety-advice")).toHaveAttribute("data-action", "stop_see_doctor");
  await page.getByTestId("symptom-dizziness").click();
  await expect(page.getByTestId("safety-advice")).toHaveAttribute("data-action", "emergency");
  await expect(page.getByTestId("safety-call")).toHaveAttribute("href", "tel:997");
  await page.getByTestId("safety-stop").click();
  await expect(page.getByTestId("summary")).toBeVisible();
  expect((await workSets(page)).length).toBe(1);
});
