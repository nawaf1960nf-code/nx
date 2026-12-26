/** التقويم: عرض أسبوع وشهر، تحريك الأيام ويوم الراحة بقواعد المحرك، وتأخير البرنامج بعد أسبوع فائت. */
import { expect, test } from "@playwright/test";
import { logWorkout, noOverflow, pick, settingsExtra } from "./coach-helpers";
import { DAY_MS, DAY_ONE, chooseProgram, collectErrors, openFresh, readAll } from "./workout-helpers";

const WEEK = 7 * DAY_MS;
const ids = async (page: import("@playwright/test").Page) => Promise.all(Array.from({ length: 7 }, (_, i) => page.getByTestId(`cal-day-${i}`).getAttribute("data-day-id")));
const program = async (page: import("@playwright/test").Page) => (await readAll(page, "userPrograms")).find((r) => r.deletedAt === null)!;

test("بلا برنامج: حالة فارغة صادقة مع زر لاختيار برنامج", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await page.goto("/calendar");
  await expect(page.getByTestId("calendar-screen")).toBeVisible();
  await expect(page.getByTestId("calendar-body")).toHaveCount(0);
  await expect(page.getByTestId("calendar-screen").getByRole("link")).toHaveAttribute("href", "/");
  expect(errors).toEqual([]);
});

test("قدّم/أخّر لهذا الأسبوع فقط: يُحفظ، وشاشة اليوم تتبعه، والأسابيع الأخرى لا تتغير", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await expect(page.getByTestId("day-name")).toContainText("علوي (أ)");
  await page.goto("/calendar");
  await expect(page.getByTestId("calendar-body")).toHaveAttribute("data-week", "1");
  expect(await ids(page)).toEqual(["u1", "l1", "aero", "fn", "u2", "l2", "rest"]);
  await expect(page.getByTestId("cal-day-0")).toHaveAttribute("data-status", "today");

  // أخّر تمرين اليوم يومًا: يتبادل مع الغد.
  await page.getByTestId("cal-later-0").click();
  await expect(page.getByTestId("cal-day-0")).toHaveAttribute("data-day-id", "l1");
  expect(await ids(page)).toEqual(["l1", "u1", "aero", "fn", "u2", "l2", "rest"]);
  // أول يوم لا يتقدم أكثر.
  await expect(page.getByTestId("cal-earlier-0")).toBeDisabled();

  const calendar = (await settingsExtra(page)).calendar as { recordId: string; weekOverrides: Record<string, (string | null)[]> };
  expect(calendar.weekOverrides).toEqual({ "1": ["l1", "u1", "aero", "fn", "u2", "l2", null] });
  expect((await program(page)).weekOrder ?? null).toBeNull();

  await page.getByTestId("week-next").click();
  await expect(page.getByTestId("calendar-body")).toHaveAttribute("data-week", "2");
  expect(await ids(page)).toEqual(["u1", "l1", "aero", "fn", "u2", "l2", "rest"]);

  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("سفلي (أ)");

  // بعد إعادة التحميل يبقى، وإرجاع الترتيب يلغيه.
  await page.goto("/calendar");
  expect(await ids(page)).toEqual(["l1", "u1", "aero", "fn", "u2", "l2", "rest"]);
  await page.getByTestId("cal-reset").click();
  await expect(page.getByTestId("cal-day-0")).toHaveAttribute("data-day-id", "u1");
  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("علوي (أ)");
  expect(errors).toEqual([]);
});

test("كل الأسابيع: الترتيب يُحفظ في سجل البرنامج (weekOrder)", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await page.goto("/calendar");
  await pick(page.getByRole("radio", { name: "كل الأسابيع" }));
  await page.getByTestId("cal-later-1").click();
  await expect(page.getByTestId("cal-day-1")).toHaveAttribute("data-day-id", "aero");
  await expect.poll(async () => (await program(page)).weekOrder).toEqual(["u1", "aero", "l1", "fn", "u2", "l2", null]);
  expect(((await settingsExtra(page)).calendar as { weekOverrides?: object } | undefined)?.weekOverrides ?? {}).toEqual({});

  await page.getByTestId("week-next").click();
  expect(await ids(page)).toEqual(["u1", "aero", "l1", "fn", "u2", "l2", "rest"]);

  // شاشة البرنامج واليوم يقرآن نفس السجل: بعد غد صار «سفلي (أ)».
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 2 * DAY_MS));
  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("سفلي (أ)");
  expect(errors).toEqual([]);
});

test("يوم راحة ثم إرجاع التمرين، مع تحذيرات المحرك وأسبابها", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await page.goto("/calendar");
  await expect(page.getByTestId("cal-warnings")).toBeVisible();
  const before = Number(await page.getByTestId("cal-warnings").getAttribute("data-count"));
  expect(before).toBeGreaterThan(0);
  await expect(page.getByTestId("cal-warnings").getByTestId("reason-line").first()).toHaveAttribute("data-reason", /^schedule\./);

  await page.getByTestId("cal-rest-2").click();
  await expect(page.getByTestId("cal-day-2")).toHaveAttribute("data-day-id", "rest");
  await expect(page.getByTestId("cal-dropped")).toBeVisible();

  // يرجع في خانة الراحة الأخيرة.
  await page.getByTestId("cal-place-6").click();
  await page.getByTestId("cal-place-day-aero").click();
  await expect(page.getByTestId("cal-day-6")).toHaveAttribute("data-day-id", "aero");
  await expect(page.getByTestId("cal-dropped")).toHaveCount(0);
  expect(await ids(page)).toEqual(["u1", "l1", "rest", "fn", "u2", "l2", "aero"]);
  expect(errors).toEqual([]);
});

test("عرض الشهر: منجز وفائت ومخطط من السجلات الحقيقية", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await logWorkout(page, "60", "10", 1);
  // بعد ثلاثة أيام: يوم منجز (6 مارس)، يومان فائتان (7 و8)، واليوم 9.
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 3 * DAY_MS));
  await page.goto("/calendar");
  await pick(page.getByRole("radio", { name: "شهر" }));
  await expect(page.getByTestId("calendar-body")).toHaveAttribute("data-view", "month");
  const grid = page.getByTestId("month-grid");
  await expect(grid.locator('[data-date="2026-03-06"]')).toHaveAttribute("data-state", "done");
  await expect(grid.locator('[data-date="2026-03-07"]')).toHaveAttribute("data-state", "missed");
  await expect(grid.locator('[data-date="2026-03-08"]')).toHaveAttribute("data-state", "missed");
  await expect(grid.locator('[data-date="2026-03-09"]')).toHaveAttribute("data-state", "today");
  await expect(grid.locator('[data-date="2026-03-10"]')).toHaveAttribute("data-state", "upcoming");
  await expect(grid.locator('[data-date="2026-03-12"]')).toHaveAttribute("data-state", "rest");
  await expect(grid.locator('[data-date="2026-03-05"]')).toHaveAttribute("data-state", "outside");
  const summary = page.getByTestId("month-summary");
  await expect(summary).toHaveAttribute("data-done", "1");
  await expect(summary).toHaveAttribute("data-missed", "2");
  // 6..31 مارس = 26 يومًا: 3 أسابيع كاملة × 6 + (27..31 = 5 أيام تمرين) = 23.
  await expect(summary).toHaveAttribute("data-planned", "23");

  await page.getByTestId("month-next").click();
  await expect(grid.locator('[data-date="2026-04-01"]')).toHaveAttribute("data-state", /upcoming|rest/);

  await page.setViewportSize({ width: 320, height: 700 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.waitForTimeout(300);
  await noOverflow(page, "/calendar شهر @320 + 200%");
  await pick(page.getByRole("radio", { name: "أسبوع", exact: true }));
  await page.waitForTimeout(200);
  await noOverflow(page, "/calendar أسبوع @320 + 200%");
  expect(errors).toEqual([]);
});

test("أسبوع فائت كامل: «أخّر البرنامج» يغيّر تاريخ البداية ويرجع لنفس أسبوع البرنامج", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await logWorkout(page, "60", "10", 1);
  // تمرّن في الأسبوع الأول ثم غاب الأسبوع الثاني كله؛ اليوم ثاني يوم من الأسبوع الثالث.
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 2 * WEEK + DAY_MS));
  await page.goto("/calendar");
  await expect(page.getByTestId("calendar-body")).toHaveAttribute("data-week", "3");
  await expect(page.getByTestId("calendar-shift")).toHaveAttribute("data-weeks", "1");
  expect((await program(page)).startedOn).toBe("2026-03-06");

  await page.getByTestId("calendar-shift-apply").click();
  await expect(page.getByTestId("calendar-body")).toHaveAttribute("data-week", "2");
  await expect(page.getByTestId("calendar-shift")).toHaveCount(0);
  expect((await program(page)).startedOn).toBe("2026-03-13");
  // سجلات التمرين لم تُلمس.
  expect((await readAll(page, "sessions")).filter((s) => s.status === "done" && s.deletedAt === null)).toHaveLength(1);

  await page.goto("/");
  await expect(page.getByTestId("week-line")).toContainText("2");
  expect(errors).toEqual([]);
});
