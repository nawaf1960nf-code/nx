import { expect, test } from "@playwright/test";
import { chooseProgram, collectErrors, fieldValue, openFresh, readAll, startSkippingReadiness, typeField, workSets } from "./workout-helpers";

test("أدوات التمرين: مجموعات الإحماء، حاسبة الصفائح، الوحدة والأصوات من القائمة، وصفحة البرنامج", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);

  // مجموعات الإحماء لتمرين عليه علامة الإحماء: تُحسب من وزن العمل وتُسجل كإحماء.
  await typeField(page, 0, "80");
  await page.getByTestId("warmup-open").click();
  await expect(page.getByTestId("warmup-sets").locator("li")).toHaveCount(3);
  await page.getByTestId("warmup-log").first().click();
  await page.keyboard.press("Escape");
  // الكتابة تمر بقفل المجموعات (غير متزامن): ننتظر ظهورها في القاعدة.
  await expect.poll(async () => (await readAll(page, "sets")).length).toBe(1);
  const warm = await readAll(page, "sets");
  expect(warm[0].kind).toBe("warmup");
  expect(Number(warm[0].weightG)).toBeLessThan(80000);
  // الإحماء لا يُحسب من مجموعات العمل.
  await expect(page.getByTestId("set-label")).toContainText("1");

  // السميث: الوزن الكلي مع البار، وحاسبة الصفائح.
  await page.getByTestId("steps-open").click();
  await page.getByTestId("step-pick-2").click();
  await expect(page.getByTestId("exercise-name")).toContainText("ضغط مائل بالسميث");
  await typeField(page, 0, "62.5");
  await page.getByTestId("plates-open").click();
  // 62.5 مع بار 20: كل جهة 21.25 = 20 + 1.25.
  await expect(page.getByTestId("plates-result")).toContainText("20");
  await expect(page.getByTestId("plates-result")).toContainText("1.25");
  await page.keyboard.press("Escape");

  // القائمة: إطفاء الأصوات ينحفظ في الإعدادات، والتحويل للرطل يغيّر الخانة.
  await page.getByTestId("menu-open").click();
  await page.getByTestId("menu-sheet").getByRole("switch").first().click();
  await page.getByTestId("menu-sheet").getByText("رطل", { exact: true }).click();
  await page.keyboard.press("Escape");
  await expect.poll(async () => ((await readAll(page, "settings"))[0]?.unit as string | undefined) ?? "").toBe("lb");
  const settings = (await readAll(page, "settings"))[0] as { extra?: { workout?: { sound?: boolean } } };
  expect(settings.extra?.workout?.sound).toBe(false);
  await typeField(page, 0, "135");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  const lb = (await workSets(page)).find((s) => s.kind === "work")!;
  expect(lb.enteredUnit).toBe("lb");
  expect(lb.enteredValue).toBe(135);
  expect(lb.weightG).toBe(61235);
  expect(await fieldValue(page, 0)).toBe("135");

  // صفحة البرنامج: الأيام الستة وكل تمرين بأرقامه، والمراحل والتفسيرات.
  await page.goto("/program");
  await expect(page.getByTestId("program-days").locator('[data-testid^="program-day-"]')).toHaveCount(6);
  await page.getByTestId("program-days").locator('[data-testid^="program-day-"]').first().locator("summary, button").first().click();
  await expect(page.getByTestId("program-item-dose").first()).toContainText("4");
  await page.getByRole("tab").nth(1).click();
  await expect(page.getByTestId("program-phases")).toContainText("التأسيس");
  await expect(page.getByTestId("program-phases")).toContainText("التنشيف");
  await page.getByRole("tab").nth(3).click();
  await expect(page.getByTestId("program-interpretations")).toBeVisible();
  await expect(page.locator("button:disabled, [aria-disabled='true']").filter({ visible: true })).toHaveCount(0);

  expect(errors).toEqual([]);
});
