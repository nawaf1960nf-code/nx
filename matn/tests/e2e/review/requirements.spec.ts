/** مراجعة مستقلة (المرحلة 2): متطلبات مكسورة. تفشل الآن وتنجح بعد الإصلاح. */
import { expect, test } from "@playwright/test";
import { chooseProgram, openFresh, startSkippingReadiness } from "../workout-helpers";

test("Q1 مهم: بدون نت، صفحة الجسم وصفحة تمرين لم تُفتح من قبل تعملان", async ({ page, context }) => {
  test.setTimeout(120_000);
  await openFresh(page);
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker?.getRegistration())?.active));
  await chooseProgram(page);
  // مهلة سخية للتخزين في الخلفية (الإعدادات تقول: الصفحات والمجسم تنحفظ تلقائيًا بعد أول زيارة).
  await page.waitForTimeout(25_000);
  await context.setOffline(true);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // الهيكل يظهر لحظة ثم ينهار عند تحميل جزء جافاسكربت غير مخزّن، فننتظر قبل الفحص.
  await page.goto("/body");
  await page.waitForTimeout(3000);
  await expect(page.getByTestId("body-screen")).toBeVisible();
  await page.goto("/library/chest-press-machine");
  await page.waitForTimeout(3000);
  await expect(page.getByTestId("exercise-detail")).toBeVisible();
  // الآن: صفحة خطأ نكست الإنجليزية «This page couldn’t load» و Failed to load chunk.
  expect(errors).toEqual([]);
  await context.setOffline(false);
});

test("Q2 مهم: تكبير الخط 200% لا يكسر رأس شاشة التمرين ولا يسبب تمريرًا أفقيًا", async ({ page }) => {
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  await page.waitForTimeout(500);
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  // الآن: 624 مقابل 390، وزر الإغلاق خارج الشاشة وعنوان «ألم / دوخة» حرف تحت حرف.
  expect(size.scroll).toBeLessThanOrEqual(size.client + 1);
  const leave = (await page.getByTestId("workout-leave").boundingBox())!;
  expect(leave.x + leave.width).toBeLessThanOrEqual(size.client);
});

test("Q3 مهم: صيغة المؤنث لا تترك أوامر مذكرة في شاشة التمرين", async ({ page }) => {
  await openFresh(page);
  await chooseProgram(page);
  await page.goto("/settings");
  await page.getByText("عربي (مؤنث)", { exact: true }).click();
  await page.waitForTimeout(500);
  await page.goto("/");
  await startSkippingReadiness(page);
  const text = await page.getByTestId("workout").innerText();
  // مفاتيح بلا صيغة مؤنث في lib/i18n/messages/workout.ts: rirTarget, rirRange, last.none, video.open, swap.title, finish.title, finish.body, interval.ready, interval.keepOpen, broken.body.
  expect(text).not.toContain("خلّ بالخزان");
  expect(text).not.toContain("صوّر أداءك");
  expect(text).not.toContain("أول مرة تسجل هذا التمرين");
});
