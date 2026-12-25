import { expect, test } from "@playwright/test";
import { DAY_MS, DAY_ONE, chooseProgram, collectErrors, openFresh, readAll, startSkippingReadiness, workSets } from "./workout-helpers";

test("يوم اللياقة الوظيفية: الدائرة تسجل زمن كل جولة وتقارنه بالمرة السابقة", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);

  // اليوم الرابع من البرنامج: لياقة وظيفية.
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 3 * DAY_MS));
  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("لياقة وظيفية");
  await startSkippingReadiness(page);

  // بند بالوقت (تجديف خفيف 5 دقائق): ساعة إيقاف من طابع بداية محفوظ.
  await expect(page.getByTestId("exercise-name")).toContainText("تجديف خفيف");
  await page.getByTestId("stopwatch-start").click();
  await page.clock.fastForward(150_000);
  await page.reload();
  await expect(page.getByTestId("stopwatch-stop")).toBeVisible();
  await page.clock.fastForward(150_000);
  await page.getByTestId("stopwatch-stop").click();
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  const timed = await workSets(page);
  expect(timed).toHaveLength(1);
  expect(Number(timed[0].durationSec)).toBeGreaterThanOrEqual(300);
  expect(Number(timed[0].durationSec)).toBeLessThanOrEqual(315);
  expect(timed[0].weightG).toBeNull();

  // الدائرة: سبع محطات، وعدد الجولات حسب الأسبوع.
  await page.getByTestId("step-next").click();
  const circuit = page.getByTestId("circuit");
  await expect(circuit).toBeVisible();
  await expect(page.getByTestId("stations").locator("> li")).toHaveCount(7);
  const roundsText = (await page.getByTestId("circuit-round").textContent()) ?? "";
  const rounds = Number(roundsText.match(/(\d+)\D+(\d+)/)?.[2]);
  expect(rounds).toBeGreaterThanOrEqual(2);
  expect(rounds).toBeLessThanOrEqual(5);

  const durations = [372, 355, 349, 340, 333].slice(0, rounds);
  for (let i = 0; i < rounds; i++) {
    await page.getByTestId(i === 0 ? "circuit-start" : "circuit-next-round").click();
    await expect(circuit).toHaveAttribute("data-phase", "running");
    await page.clock.fastForward(durations[i] * 1000);
    if (i === 0) {
      // إعادة تحميل وسط الجولة: المؤقت يكمل من طابع البداية.
      await page.reload();
      await expect(page.getByTestId("circuit")).toHaveAttribute("data-phase", "running");
    }
    await page.getByTestId("circuit-finish-round").click();
    await expect(page.getByTestId(`round-time-${i}`)).toBeVisible();
  }
  await expect(page.getByTestId("circuit-complete")).toBeVisible();

  // كل جولة محفوظة في القاعدة بزمنها الكلي.
  const roundRows = (await workSets(page)).filter((s) => String(s.exerciseId).startsWith("block:"));
  expect(roundRows).toHaveLength(rounds);
  roundRows.forEach((row, i) => {
    expect(Number(row.durationSec)).toBeGreaterThanOrEqual(durations[i]);
    expect(Number(row.durationSec)).toBeLessThanOrEqual(durations[i] + 12);
    expect(row.loadType).toBe("time");
  });

  await page.getByTestId("menu-open").click();
  await page.getByTestId("menu-finish").click();
  await page.getByTestId("confirm-finish").click();
  await expect(page.getByTestId("summary")).toBeVisible();
  await expect(page.getByTestId("summary-circuit-times")).toBeVisible();

  // الأسبوع الجاي: زمن المرة السابقة ظاهر للمقارنة.
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 10 * DAY_MS));
  await page.goto("/");
  await startSkippingReadiness(page);
  await page.getByTestId("step-next").click();
  await expect(page.getByTestId("circuit-times")).toContainText("6:1");

  expect((await readAll(page, "sessions")).filter((s) => s.status === "done")).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("مؤقت الفترات: يعد الجولات ويسجل كل جولة، ويكمل بعد إعادة التحميل", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);

  // اليوم الثاني: سفلي (أ) وآخره فترات على جهاز التزلج 40/80.
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + DAY_MS));
  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("سفلي (أ)");
  await startSkippingReadiness(page);
  await page.getByTestId("steps-open").click();
  await page.getByTestId("steps-sheet").locator('[data-kind="interval"]').first().click();

  const interval = page.getByTestId("interval");
  await expect(page.getByTestId("exercise-name")).toContainText("جهاز التزلج");
  await expect(page.getByTestId("interval-spec")).toContainText("40");
  await expect(page.getByTestId("interval-spec")).toContainText("80");
  const total = Number(((await page.getByTestId("interval-round").textContent()) ?? "").match(/(\d+)\D+(\d+)/)?.[2]);
  expect(total).toBeGreaterThanOrEqual(3);

  await page.getByTestId("interval-start").click();
  // الاستعداد ثم الشغل.
  await page.clock.fastForward(15_000);
  await expect(interval).toHaveAttribute("data-phase", "work");
  await page.clock.fastForward(40_000);
  await expect(interval).toHaveAttribute("data-phase", "rest");
  await expect(interval).toHaveAttribute("data-done", "1");
  expect((await workSets(page)).filter((s) => s.exerciseId === "skierg-intervals")).toHaveLength(1);

  // إعادة تحميل وسط الراحة ثم قفزة: الجولات الفائتة تتسجل.
  await page.reload();
  await expect(page.getByTestId("interval")).toHaveAttribute("data-phase", "rest");
  await page.clock.fastForward(120_000);
  await expect(page.getByTestId("interval")).toHaveAttribute("data-done", "2");

  // قفزة طويلة (التطبيق كان مغلقًا أو مخفيًا): الجولات التي مرّ وقتها لا تُسجَّل وحدها، نسأل أولًا.
  await page.clock.fastForward(total * 120_000);
  const ask = page.getByTestId("interval-ask");
  await expect(ask).toBeVisible();
  await expect(ask).toHaveAttribute("data-computed", String(total));
  await expect(ask).toHaveAttribute("data-done", "2");
  expect((await workSets(page)).filter((s) => s.exerciseId === "skierg-intervals")).toHaveLength(2);
  // العدد المحسوب محدد مسبقًا؛ التأكيد يسجله.
  await expect(page.getByTestId(`interval-ask-${total}`)).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("interval-ask-confirm").click();
  await expect(page.getByTestId("interval-complete")).toBeVisible();
  const rows = (await workSets(page)).filter((s) => s.exerciseId === "skierg-intervals");
  expect(rows).toHaveLength(total);
  expect(rows.every((r) => r.durationSec === 40 && r.loadType === "time")).toBe(true);
  expect(rows.map((r) => r.setIndex)).toEqual(Array.from({ length: total }, (_, i) => i));

  expect(errors).toEqual([]);
});

test("مؤقت الفترات: بعد غياب طويل يسجل فقط عدد الجولات الذي يؤكده المستخدم", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + DAY_MS));
  await page.goto("/");
  await startSkippingReadiness(page);
  await page.getByTestId("steps-open").click();
  await page.getByTestId("steps-sheet").locator('[data-kind="interval"]').first().click();
  const total = Number(((await page.getByTestId("interval-round").textContent()) ?? "").match(/(\d+)\D+(\d+)/)?.[2]);
  const skier = async () => (await workSets(page)).filter((s) => s.exerciseId === "skierg-intervals");

  await page.getByTestId("interval-start").click();
  await page.clock.fastForward(15_000);
  await page.clock.fastForward(40_000);
  await expect(page.getByTestId("interval")).toHaveAttribute("data-done", "1");

  // أغلق التطبيق وعاد بعد ساعة: المؤقت حسب كل الجولات، ولا شيء منها مسجَّل.
  await page.clock.fastForward(3_600_000);
  await page.reload();
  const ask = page.getByTestId("interval-ask");
  await expect(ask).toBeVisible();
  await expect(ask).toHaveAttribute("data-computed", String(total));
  expect(await skier()).toHaveLength(1);

  // الخيارات من المسجَّل فعلًا إلى المحسوب، ولا أكثر.
  await expect(page.getByTestId("interval-ask-1")).toBeVisible();
  await expect(page.getByTestId(`interval-ask-${total}`)).toBeVisible();
  await expect(page.getByTestId(`interval-ask-${total + 1}`)).toHaveCount(0);
  await expect(page.getByTestId("interval-ask-0")).toHaveCount(0);

  // كمّل جولتين فقط.
  await page.getByTestId("interval-ask-2").click();
  await expect(page.getByTestId("interval-ask-2")).toHaveAttribute("aria-checked", "true");
  await page.getByTestId("interval-ask-confirm").click();
  await expect(page.getByTestId("interval")).toHaveAttribute("data-done", "2");
  // النافذة عنصر dialog أصلي: محتواها يبقى في الصفحة مخفيًا بعد الإغلاق.
  await expect(ask).toBeHidden();
  expect((await skier()).map((r) => r.setIndex)).toEqual([0, 1]);
  // المؤقت توقف والمستخدم يكمل من الجولة الثالثة بزر واحد؛ لا تسجيل تلقائي بعدها.
  await expect(page.getByTestId("interval-start")).toBeVisible();
  await page.clock.fastForward(600_000);
  expect(await skier()).toHaveLength(2);

  // إعادة التحميل لا تعيد السؤال ولا تضيف جولات.
  await page.reload();
  await expect(page.getByTestId("interval")).toHaveAttribute("data-done", "2");
  await expect(page.getByTestId("interval-ask")).toBeHidden();
  expect(await skier()).toHaveLength(2);
  expect(errors).toEqual([]);
});
