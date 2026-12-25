import { expect, test } from "@playwright/test";
import { DAY_MS, DAY_ONE, chooseProgram, collectErrors, fieldValue, openFresh, readAll, restRemaining, typeField, workSets } from "./workout-helpers";

test("ضيف جديد: يختار البرنامج، يتمرن، ينهي، ويرى أرقامه في السجل وفي المرة الجاية", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await openFresh(page);

  // أول تشغيل: حالة فارغة صادقة ثم اختيار برنامج المالك.
  await chooseProgram(page);
  await expect(page.getByTestId("day-name")).toContainText("علوي (أ)");
  await expect(page.getByTestId("week-line")).toContainText("1");
  await expect(page.getByTestId("week-line")).toContainText("16");
  await expect(page.getByTestId("week-line")).toContainText("التأسيس");

  // الجاهزية: ثلاثة أسئلة واحدًا واحدًا، والمدرب يقول السبب.
  await page.getByTestId("start-workout").click();
  await expect(page.getByTestId("readiness-question")).toBeVisible();
  await page.getByTestId("sheet-sleep-1").click();
  await page.getByTestId("sheet-fatigue-2").click();
  await page.getByTestId("sheet-soreness-2").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("coach-verdict")).toBeVisible();
  await expect(dialog.getByTestId("coach-reason")).not.toBeEmpty();
  await dialog.getByTestId("readiness-keep").click();
  await dialog.getByTestId("readiness-start").click();

  // الإحماء العام وتمارين الحركة قبل أول تمرين.
  await expect(page.getByTestId("prep")).toBeVisible();
  await expect(page.getByTestId("general-warmup").locator("li").first()).toBeVisible();
  await expect(page.getByTestId("mobility").locator("li")).toHaveCount(3);
  await page.getByTestId("prep-begin").click();

  // التمرين الأول: جهاز ضغط الصدر، 4 مجموعات.
  await expect(page.getByTestId("exercise-name")).toContainText("جهاز ضغط الصدر");
  await expect(page.getByTestId("exercise-cue")).toContainText("المقابض على مستوى منتصف الصدر");
  await expect(page.getByTestId("set-label")).toContainText("1");
  await expect(page.getByTestId("last-none")).toBeVisible();
  await expect(page.getByTestId("suggestion-reason")).not.toBeEmpty();

  // المجموعة 1: أرقام عربية مكتوبة.
  await typeField(page, 0, "٨٠");
  expect(await fieldValue(page, 0)).toBe("80");
  await typeField(page, 1, "٨");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("logged-set")).toHaveCount(1);

  // مؤقت الراحة يبدأ تلقائيًا، ويبقى صحيحًا بعد انتظار وبعد إعادة تحميل.
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  const before = await restRemaining(page);
  expect(before).toBeGreaterThan(100);
  await page.clock.fastForward(60_000);
  await expect.poll(() => restRemaining(page)).toBeLessThanOrEqual(before - 59);
  await expect.poll(() => restRemaining(page)).toBeGreaterThanOrEqual(before - 64);
  await page.reload();
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  const afterReload = await restRemaining(page);
  expect(afterReload).toBeLessThanOrEqual(before - 59);
  expect(afterReload).toBeGreaterThanOrEqual(before - 75);
  await page.getByTestId("rest-skip").click();
  await expect(page.getByTestId("rest-timer")).toHaveCount(0);

  // المجموعة 2: ضغطة واحدة بالقيم الجاهزة من المجموعة السابقة.
  await expect(page.getByTestId("set-label")).toContainText("2");
  expect(await fieldValue(page, 0)).toBe("80");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("logged-set")).toHaveCount(2);
  await page.getByTestId("rest-skip").click();

  // المجموعة 3: رقم مشبوه (800 بدل 80) يسأل قبل الحفظ.
  await typeField(page, 0, "800");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("check-fix")).toBeVisible();
  expect((await workSets(page)).length).toBe(2);
  await page.getByTestId("check-fix").click();
  await typeField(page, 0, "82.5");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("logged-set")).toHaveCount(3);
  await page.getByTestId("rest-skip").click();

  // المجموعة 4 تكمل التمرين.
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("logged-set")).toHaveCount(4);
  await expect(page.getByTestId("item-complete")).toBeVisible();

  // القاعدة المحلية مباشرة: أربع مجموعات بالجرام وبالقيم المدخلة.
  const first = await workSets(page);
  expect(first.map((s) => s.weightG)).toEqual([80000, 80000, 82500, 82500]);
  expect(first.map((s) => s.reps)).toEqual([8, 8, 8, 8]);
  expect(first.every((s) => s.exerciseId === "chest-press-machine" && s.loadType === "machine" && s.enteredUnit === "kg")).toBe(true);
  expect(first.map((s) => s.setIndex)).toEqual([0, 1, 2, 3]);

  // التمرين الثاني: الجهاز مشغول، بديل البرنامج أولًا، لهذا اليوم فقط.
  await page.getByTestId("step-next").click();
  await page.getByTestId("rest-skip").click();
  await expect(page.getByTestId("exercise-name")).toContainText("سحب أمامي");
  await page.getByTestId("swap-open").click();
  await expect(page.getByTestId("swap-sheet")).toBeVisible();
  const ownerOption = page.getByTestId("swap-sheet").locator('[data-testid^="swap-"][data-via="alternative"]').first();
  await ownerOption.click();
  await expect(page.getByTestId("exercise-name")).toContainText("جهاز العقلة المساعد");
  // جهاز مساعد: المعنى مكتوب دائمًا.
  await expect(page.getByTestId("load-hint")).toContainText("أسهل");
  await typeField(page, 0, "55");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  await page.getByTestId("rest-skip").click();

  // السوبر ست: تبادل بين التمرينين، والراحة بعد الاثنين.
  await page.getByTestId("steps-open").click();
  await page.getByTestId("steps-sheet").locator('[data-kind="superset"]').first().click();
  await expect(page.getByTestId("superset")).toHaveAttribute("data-turn", "0");
  await typeField(page, 0, "20");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("superset")).toHaveAttribute("data-turn", "1");
  await expect(page.getByTestId("rest-timer")).toHaveCount(0);
  await typeField(page, 0, "15");
  await page.getByTestId("log-set").click();
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  await expect(page.getByTestId("superset")).toHaveAttribute("data-turn", "0");
  await page.getByTestId("rest-skip").click();

  // إنهاء التمرين ثم الملخص.
  await page.getByTestId("menu-open").click();
  await page.getByTestId("menu-finish").click();
  await page.getByTestId("confirm-finish").click();
  await expect(page.getByTestId("summary")).toBeVisible();
  await expect(page.getByTestId("summary-sets")).toContainText("7");
  await page.getByTestId("summary-note").fill("الجهاز الثاني أثقل");
  await page.getByTestId("summary-note").blur();

  // السجل يعرض نفس الأرقام.
  await page.getByTestId("summary-history").click();
  await expect(page.getByTestId("session-detail")).toBeVisible();
  const chest = page.getByTestId("session-exercise-chest-press-machine");
  await expect(chest.getByTestId("history-set")).toHaveCount(4);
  await expect(chest.getByTestId("history-set").nth(0)).toContainText("80");
  await expect(chest.getByTestId("history-set").nth(2)).toContainText("82.5");
  await page.goto("/history");
  await expect(page.getByTestId("history-session")).toHaveCount(1);

  const sessions = await readAll(page, "sessions");
  expect(sessions).toHaveLength(1);
  expect(sessions[0].status).toBe("done");
  expect(sessions[0].note).toBe("الجهاز الثاني أثقل");

  // الأسبوع الجاي، نفس اليوم: «آخر مرة» بالأرقام واقتراح معه سببه.
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 7 * DAY_MS));
  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("علوي (أ)");
  await expect(page.getByTestId("week-line")).toContainText("2");
  await page.getByTestId("start-workout").click();
  await page.getByTestId("readiness-skip").click();
  await page.getByTestId("prep-begin").click();
  await expect(page.getByTestId("exercise-name")).toContainText("جهاز ضغط الصدر");
  await expect(page.getByTestId("last-sets").locator("li")).toHaveCount(4);
  await expect(page.getByTestId("last-sets")).toContainText("82.5");
  await expect(page.getByTestId("suggestion-value")).toContainText(/\d/);
  await expect(page.getByTestId("suggestion-reason")).not.toBeEmpty();
  // الخانات جاهزة بقيمة الاقتراح: ضغطة واحدة تكفي.
  expect(Number(await fieldValue(page, 0))).toBeGreaterThanOrEqual(80);

  expect(errors).toEqual([]);
});
