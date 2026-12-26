/** التغذية: أهداف من المحرك مع أسبابها وحدودها، وسجل يومي يُضاف ويُعدَّل ويُحذف حذفًا ناعمًا. */
import { expect, test } from "@playwright/test";
import { liveRows, noOverflow, pick, setProfile } from "./coach-helpers";
import { collectErrors, openFresh, readAll } from "./workout-helpers";

test("بلا بيانات: لا أهداف مخترعة، ويسمّي الناقص، والتسجيل متاح", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await page.goto("/nutrition");
  await expect(page.getByTestId("nutrition-screen")).toHaveAttribute("data-ready", "false");
  await expect(page.getByTestId("nutrition-missing")).toBeVisible();
  for (const k of ["protein", "calories", "water"]) await expect(page.getByTestId(`nutrient-${k}`)).toHaveAttribute("data-target", "");
  await expect(page.getByTestId("nutrition-why")).toHaveCount(0);
  await expect(page.getByTestId("entries-empty")).toBeVisible();
  await expect(page.getByTestId("nutrition-disclaimer")).toBeVisible();

  await page.getByTestId("add-water-250").click();
  await expect(page.getByTestId("nutrient-water")).toHaveAttribute("data-total", "250");
  expect(errors).toEqual([]);
});

test("الأهداف من المحرك بأرقام محسوبة يدويًا، والأرضية معروضة", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  // رجل، مواليد 1996 (30 سنة في 2026)، 180 سم، 80 كجم، نزول، 4 أيام: 2319 سعرة، 170 جم بروتين، 2500 مل ماء، الأرضية 1780.
  await page.goto("/nutrition");
  await expect(page.getByTestId("nutrition-screen")).toBeVisible();
  await setProfile(page, { sex: "male", birthYear: 1996, heightCm: 180, weightG: 80_000, goal: "fat_loss", daysPerWeek: 4 });
  await page.reload();
  await expect(page.getByTestId("nutrition-screen")).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("nutrient-calories")).toHaveAttribute("data-target", "2319");
  await expect(page.getByTestId("nutrient-protein")).toHaveAttribute("data-target", "170");
  await expect(page.getByTestId("nutrient-water")).toHaveAttribute("data-target", "2500");

  await page.getByTestId("why-toggle").click();
  await expect(page.getByTestId("why-floor")).toContainText("1780");
  await expect(page.getByTestId("nutrition-why").getByTestId("reason-line").first()).toBeVisible();

  // أسرع نزول مسموح 1%: 0.01 × 80 × 1100 = 880 → 1879، ولا ينزل تحت الأرضية 1780.
  await page.getByTestId("nutrition-settings").click();
  const dialog = page.getByRole("dialog");
  await pick(dialog.getByRole("radiogroup").last().getByRole("radio").last());
  await expect(page.getByTestId("nutrient-calories")).toHaveAttribute("data-target", "1879");
  // نشاط خامل: 1780 × 1.2 = 2136 − 880 = 1256 < 1780 → الأرضية.
  await dialog.getByTestId("activity-sedentary").click();
  await expect(page.getByTestId("nutrient-calories")).toHaveAttribute("data-target", "1780");
  expect(errors).toEqual([]);
});

test("السجل اليومي: إضافة سريعة، كمية مخصصة، تعديل، حذف ناعم، ومتوسط الأسبوع", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await page.goto("/nutrition");
  await expect(page.getByTestId("nutrition-screen")).toBeVisible();

  await page.getByTestId("add-protein-30").click();
  await page.getByTestId("add-protein-20").click();
  await page.getByTestId("add-calories-500").click();
  await expect(page.getByTestId("nutrient-protein")).toHaveAttribute("data-total", "50");
  await expect(page.getByTestId("nutrient-calories")).toHaveAttribute("data-total", "500");
  await expect(page.getByTestId("entries").locator("li")).toHaveCount(3);

  // كمية مخصصة.
  await page.getByTestId("custom-water").click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input").first().fill("750");
  await dialog.locator("input").first().blur();
  await page.getByTestId("amount-submit").click();
  await expect(page.getByTestId("nutrient-water")).toHaveAttribute("data-total", "750");

  let rows = await liveRows(page, "nutritionLogs");
  expect(rows).toHaveLength(4);
  expect(rows.every((r) => r.date === "2026-03-06" && r.userId === "guest")).toBe(true);
  expect(rows.map((r) => `${r.kind}:${r.amount}:${r.unit}`).sort()).toEqual(["calories:500:kcal", "protein:20:g", "protein:30:g", "water:750:ml"]);

  // تعديل 30 → 45.
  await page.getByTestId("entries").locator('li[data-kind="protein"][data-amount="30"]').getByRole("button").first().click();
  await page.getByRole("dialog").locator("input").first().fill("45");
  await page.getByRole("dialog").locator("input").first().blur();
  await page.getByTestId("amount-submit").click();
  await expect(page.getByTestId("nutrient-protein")).toHaveAttribute("data-total", "65");
  rows = await liveRows(page, "nutritionLogs");
  expect(rows).toHaveLength(4);
  expect(rows.some((r) => r.kind === "protein" && r.amount === 45)).toBe(true);

  // حذف ناعم: السجل يبقى في القاعدة مع deletedAt.
  await page.getByTestId("entries").locator('li[data-kind="protein"][data-amount="20"]').getByRole("button").nth(1).click();
  await expect(page.getByTestId("nutrient-protein")).toHaveAttribute("data-total", "45");
  const all = await readAll(page, "nutritionLogs");
  expect(all).toHaveLength(4);
  expect(all.filter((r) => r.deletedAt !== null)).toHaveLength(1);

  // متوسط الأسبوع على يوم واحد مسجل.
  await expect(page.getByTestId("avg-protein")).toHaveAttribute("data-avg", "45");
  await expect(page.getByTestId("avg-protein")).toHaveAttribute("data-days", "1");

  // يبقى بعد إعادة التحميل، ويوم أمس فارغ.
  await page.reload();
  await expect(page.getByTestId("nutrient-protein")).toHaveAttribute("data-total", "45");
  await page.getByTestId("day-prev").click();
  await expect(page.getByTestId("day-title")).toHaveAttribute("data-date", "2026-03-05");
  await expect(page.getByTestId("nutrient-protein")).toHaveAttribute("data-total", "0");
  await expect(page.getByTestId("entries-empty")).toBeVisible();

  await page.setViewportSize({ width: 320, height: 700 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.waitForTimeout(300);
  await noOverflow(page, "/nutrition @320 + 200%");
  expect(errors).toEqual([]);
});

test("وجبة مفضلة: تُحفظ وتُضاف بضغطة", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await page.goto("/nutrition");
  await page.getByTestId("fav-add").click();
  const dialog = page.getByRole("dialog");
  // بلا اسم أو بلا كمية: لا يُحفظ.
  await page.getByTestId("fav-save").click();
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId("favourites")).toHaveCount(0);
  await page.getByTestId("fav-name").fill("زبادي يوناني");
  await dialog.locator("input").nth(1).fill("20");
  await dialog.locator("input").nth(1).blur();
  await dialog.locator("input").nth(2).fill("150");
  await dialog.locator("input").nth(2).blur();
  await page.getByTestId("fav-save").click();
  const fav = page.getByTestId("favourites").locator("li").first();
  await expect(fav).toContainText("زبادي يوناني");
  await fav.getByRole("button").first().click();
  await expect.poll(async () => (await liveRows(page, "nutritionLogs")).map((r) => `${r.kind}:${r.amount}:${r.note}`).sort()).toEqual(["calories:150:زبادي يوناني", "protein:20:زبادي يوناني"]);
  await expect(page.getByTestId("nutrient-protein")).toHaveAttribute("data-total", "20");
  await expect(page.getByTestId("nutrient-calories")).toHaveAttribute("data-total", "150");
  expect(errors).toEqual([]);
});
