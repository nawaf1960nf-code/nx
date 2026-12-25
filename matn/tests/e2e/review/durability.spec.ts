/**
 * مراجعة مستقلة (المرحلة 2): اختبارات تفشل الآن وتثبت أخطاء حقيقية في حفظ الأوزان.
 * كل اختبار يجب أن ينجح بعد الإصلاح. التشغيل: PORT=3207 npx playwright test tests/e2e/review --project=mobile
 */
import { expect, test, type Page } from "@playwright/test";
import { DAY_ONE, chooseProgram, fieldValue, openFresh, restRemaining, startSkippingReadiness, typeField, workSets } from "../workout-helpers";

async function boot(page: Page): Promise<void> {
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);
}
const weightInput = (page: Page) => page.locator('[data-testid^="entry-"]').filter({ visible: true }).first().locator("input").first();

test("R1 حرج: تعديل التكرارات فقط بعد تبديل الوحدة لا يغيّر الجرامات المخزنة", async ({ page }) => {
  await boot(page);
  await typeField(page, 0, "82.5");
  await typeField(page, 1, "8");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  expect((await workSets(page))[0].weightG).toBe(82500);

  await page.goto("/settings");
  await page.getByText("رطل (lb)").click();
  await page.waitForTimeout(500);
  await page.goto("/workout");
  await page.getByTestId("logged-set").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input").nth(1).fill("9");
  await dialog.locator("input").nth(1).blur();
  await page.getByTestId("edit-save").click();
  await expect.poll(async () => (await workSets(page))[0].reps).toBe(9);

  const set = (await workSets(page))[0];
  // الآن: 82554 جم و182 رطل. المستخدم لم يلمس خانة الوزن.
  expect(set.weightG).toBe(82500);
  expect(set.enteredValue).toBe(82.5);
  expect(set.enteredUnit).toBe("kg");
});

test("R2 مهم: ضغطتان على «تم» بفاصل 300 مللي ثانية تسجلان مجموعة واحدة", async ({ page, hasTouch }) => {
  test.skip(!hasTouch, "اختبار لمس: مشروع الجوال فقط");
  await boot(page);
  await typeField(page, 0, "80");
  await typeField(page, 1, "8");
  const box = (await page.getByTestId("log-set").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(300);
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(800);
  // الآن: مجموعتان 80×8 (الزر يبقى في مكانه ويتسلح فورًا بنفس القيم).
  expect((await workSets(page)).length).toBe(1);
});

test("R3 مهم: كتابة وزن ثم ضغط «+» يزيد على الوزن المكتوب، لا على القديم", async ({ page }) => {
  await boot(page);
  await typeField(page, 0, "60");
  await weightInput(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("90");
  // زر الزيادة هو آخر زر في صف خانة الوزن (dir=ltr: ناقص، خانة، زائد).
  await weightInput(page).locator("xpath=ancestor::div[@dir='ltr'][1]").locator("button").last().click();
  // الآن: 65 (الـ90 المكتوبة تضيع بصمت). المتوقع 95.
  expect(Number(await fieldValue(page, 0))).toBe(95);
});

test("R4 مهم: «٢٢،٥» بالفاصلة العربية تُقرأ 22.5 لا 225", async ({ page }) => {
  await boot(page);
  await typeField(page, 0, "40");
  await typeField(page, 0, "٢٢،٥");
  // الآن: 225. lib/units/digits.ts parseDecimal يعالجها صح، لكن NumberStepper له قارئ خاص لا يعرف «،».
  expect(await fieldValue(page, 0)).toBe("22.5");
});

test("R5 بسيط: نص غير رقمي في خانة الوزن لا يرجع بصمت للقيمة القديمة", async ({ page }) => {
  await boot(page);
  await typeField(page, 0, "40");
  await typeField(page, 0, "1,234.5");
  // الآن: الخانة ترجع 40 بلا أي تنبيه، وضغطة «تم» تحفظ 40.
  expect(await fieldValue(page, 0)).not.toBe("40");
});

test("R6 بسيط: رجوع ساعة الجهاز للخلف لا يجعل الراحة أطول من مدتها", async ({ page }) => {
  await boot(page);
  await typeField(page, 0, "80");
  await typeField(page, 1, "8");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  const before = await restRemaining(page);
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() - 3_600_000));
  await page.reload();
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  // الآن: 3721 ثانية.
  expect(await restRemaining(page)).toBeLessThanOrEqual(before);
});

test("R7 مهم: إنهاء تمرين بصفر مجموعات لا يعلّم اليوم «تم»", async ({ page }) => {
  await boot(page);
  await page.getByTestId("menu-open").click();
  await page.getByTestId("menu-finish").click();
  await page.getByTestId("confirm-finish").click();
  await page.goto("/");
  await expect(page.getByTestId("today")).toBeVisible();
  await page.waitForTimeout(1500);
  // الآن: اليوم معلّم منجزًا والزر «سجّل تمرين ثاني لهذا اليوم»، وجلسة فارغة في السجل.
  await expect(page.getByTestId("day-done")).toHaveCount(0);
});
