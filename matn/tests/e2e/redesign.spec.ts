import { expect, test, type Page } from "@playwright/test";
import { checkNarrow, collectProblems, cspViolations } from "./phase8-stub/helpers";
import { chooseProgram, openFresh, readAll, startSkippingReadiness, typeField } from "./workout-helpers";

/**
 * التصميم الثاني والحركة (DESIGN.md §15): الحركة ردّ فعل فقط.
 * ما نختبره هنا: الحفظ لا ينتظر أي حركة، «تقليل الحركة» يوقف كل شيء والمحتوى حاضر،
 * لا تجاوز أفقي عند 320 ومع خط 200%، ولا أخطاء ولا مخالفات CSP.
 */

/** الحركات التي ما زالت تجري (حركات CSS وانتقالاتها و WAAPI). */
async function runningAnimations(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? "waapi"),
  );
}

test("تسجيل المجموعة يحفظ في IndexedDB فورًا والحركة تجري بعده", async ({ page }) => {
  const problems = collectProblems(page);
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);
  await typeField(page, 0, "80");
  await typeField(page, 1, "7");
  await page.getByTestId("log-set").filter({ visible: true }).click();

  // الحفظ أولًا: السجل موجود في القاعدة المحلية قبل انتهاء مدة القفل (1200ms) التي تجري فيها الحركة.
  await expect.poll(async () => (await readAll(page, "sets")).length, { timeout: 1000, intervals: [50] }).toBe(1);
  const [saved] = await readAll(page, "sets");
  expect(saved).toMatchObject({ weightG: 80_000, reps: 7 });

  // الحركة ردّ فعل: الزر مقفول بعلامته، حلقة النبض ظاهرة، والشريحة في صف المجموعات.
  await expect(page.getByTestId("log-pulse").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId("log-set").filter({ visible: true })).toBeDisabled();
  await expect(page.getByTestId("logged-set").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  await expect(page.getByTestId("rest-ring")).toBeVisible();

  // القفل ينفك بعد مدته، والمجموعة الثانية تُسجل طبيعيًا.
  await page.clock.runFor(1300);
  await expect(page.getByTestId("log-set").filter({ visible: true })).toBeEnabled();
  await expect(page.getByTestId("log-pulse")).toHaveCount(0);
  await page.getByTestId("log-set").filter({ visible: true }).click();
  await expect.poll(async () => (await readAll(page, "sets")).length).toBe(2);

  expect(await cspViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test("تقليل الحركة: لا حركة جارية والمحتوى كله حاضر", async ({ page }) => {
  const problems = collectProblems(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openFresh(page);
  await chooseProgram(page);

  await expect(page.getByTestId("day-name")).toBeVisible();
  await expect(page.getByTestId("body-stage")).toBeVisible();
  await expect(page.getByTestId("week-strip")).toBeVisible();
  await expect(page.getByTestId("stat-sets")).toHaveText(/\d/);
  await expect(page.getByTestId("start-workout")).toBeVisible();
  await page.waitForTimeout(400);
  expect(await runningAnimations(page), "اليوم").toEqual([]);
  // نبض العضلات متوقف، والعناصر الداخلة ظاهرة بكامل شفافيتها.
  expect(await page.locator(".body-pulse").first().evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  expect(await page.getByTestId("start-workout").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");

  await startSkippingReadiness(page);
  await typeField(page, 0, "80");
  await typeField(page, 1, "7");
  await page.getByTestId("log-set").filter({ visible: true }).click();
  await expect.poll(async () => (await readAll(page, "sets")).length).toBe(1);
  await expect(page.getByTestId("logged-set").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  // لا لوحة رسم للاحتفال مع تقليل الحركة.
  await expect(page.getByTestId("chalk-burst")).toHaveCount(0);
  await page.waitForTimeout(400);
  expect(await runningAnimations(page), "التمرين").toEqual([]);

  for (const path of ["/progress", "/library", "/program"]) {
    await page.goto(path);
    await expect(page.locator("#main h1").first()).toBeVisible();
    await page.waitForTimeout(400);
    expect(await runningAnimations(page), path).toEqual([]);
  }
  expect(await cspViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test("الشاشات المعاد تصميمها: لا تجاوز أفقي عند 320 ومع خط 200%، وبلا أخطاء أو مخالفات CSP", async ({ page }) => {
  test.setTimeout(180_000);
  const problems = collectProblems(page);
  await openFresh(page);
  await chooseProgram(page);
  await checkNarrow(page, "/ اليوم");

  for (const path of ["/program", "/library", "/body", "/progress", "/history", "/coach", "/calendar", "/nutrition", "/run", "/settings", "/settings/data", "/privacy"]) {
    await page.goto(path);
    await expect(page.locator("#main")).toBeVisible();
    await page.waitForTimeout(300);
    await checkNarrow(page, path);
    expect(await cspViolations(page), path).toEqual([]);
  }

  await page.goto("/");
  await startSkippingReadiness(page);
  await checkNarrow(page, "/workout مجموعة");
  await typeField(page, 0, "80");
  await typeField(page, 1, "7");
  await page.getByTestId("log-set").filter({ visible: true }).click();
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  // ننتظر استقرار شريحة المجموعة (طيرانها محسوب على مقاس الشاشة قبل تغييره هنا).
  await expect.poll(async () => page.getByTestId("logged-set").filter({ visible: true }).first().evaluate((el) => el.getAnimations().filter((a) => a.playState === "running").length)).toBe(0);
  await checkNarrow(page, "/workout راحة");
  expect(await cspViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test("الملخص: الاحتفال مرة واحدة ويتوقف بأي لمسة، والأرقام الحقيقية في النص", async ({ page }) => {
  const problems = collectProblems(page);
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);
  await typeField(page, 0, "80");
  await typeField(page, 1, "7");
  await page.getByTestId("log-set").filter({ visible: true }).click();
  await expect.poll(async () => (await readAll(page, "sets")).length).toBe(1);
  await page.getByTestId("menu-open").click();
  await page.getByTestId("menu-finish").click();
  await page.getByTestId("confirm-finish").click();
  await expect(page.getByTestId("summary")).toBeVisible();

  // العدّ التصاعدي للعين فقط: نص العنصر هو الرقم الحقيقي من أول لحظة.
  await expect(page.getByTestId("summary-sets")).toHaveText("1");
  const burst = page.getByTestId("chalk-burst");
  await expect(burst).toHaveCount(1);
  // لا يلتقط اللمس، وأي لمسة توقفه.
  expect(await burst.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
  await page.getByTestId("summary").click({ position: { x: 5, y: 5 } });
  await expect(burst).toHaveCount(0);

  // مرة واحدة لكل جلسة: إعادة فتح الملخص لا تعيده.
  await page.reload();
  await expect(page.getByTestId("summary")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("chalk-burst")).toHaveCount(0);
  expect(await cspViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test("شريط التنقل: مؤشر واحد ينزلق، والانتقال لا يكسر التنقل", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "الشريط السفلي للجوال فقط");
  const problems = collectProblems(page);
  await openFresh(page);
  await chooseProgram(page);
  const indicator = page.getByTestId("nav-indicator").filter({ visible: true });
  await expect(indicator).toHaveCount(1);
  const before = await indicator.evaluate((el) => el.getBoundingClientRect().x);
  await page.locator('nav a[href="/library"]').filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/library$/);
  await expect(page.getByTestId("library-list")).toBeVisible();
  await expect.poll(async () => indicator.evaluate((el) => el.getBoundingClientRect().x)).not.toBe(before);
  await page.getByTestId("exercise-row").first().click();
  await expect(page).toHaveURL(/\/library\/.+/);
  await expect(page.locator("#main h1").first()).toBeVisible();
  expect(await cspViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
});
