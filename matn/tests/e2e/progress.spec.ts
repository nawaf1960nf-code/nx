import { expect, test, type Page } from "@playwright/test";
import { quiet } from "./helpers";
import { chooseProgram, collectErrors, DAY_MS, DAY_ONE, openFresh, readAll, typeField } from "./workout-helpers";

const ROUTES = ["/progress", "/progress/exercise", "/progress/body", "/progress/tests", "/progress/report"] as const;
/** مع cacheComponents تبقى الصفحة السابقة في الشجرة مخفية؛ نقرأ الظاهر فقط. */
const tid = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
const at = (days: number) => new Date(DAY_ONE.getTime() + days * DAY_MS);

/** صيغ أمر للمذكر يجب ألا تظهر في صوت المؤنث (كلمة كاملة، لا جزء من كلمة). */
const MASCULINE = /(?<![\u0600-\u06FF])(سجّل|اختر|اكتب|حاول|شارك|انسخ|احفظ|امسك|اجرِ|امشِ|اقطع|وقّف|سوّ|اترك)(?![\u0600-\u06FF])/;

async function noOverflow(page: Page, label: string): Promise<void> {
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(size.scroll, `تجاوز أفقي: ${label}`).toBeLessThanOrEqual(size.client);
}

/** يسجّل تمرين اليوم عبر الواجهة الحقيقية: مجموعات على أول تمرين (جهاز ضغط الصدر) ثم إنهاء. */
async function logDay(page: Page, when: Date, weight: string, reps: string, sets: number, readiness: boolean): Promise<void> {
  await page.clock.setSystemTime(when);
  await page.goto("/");
  await tid(page, "start-workout").click();
  if (readiness) {
    for (const key of ["sleep", "fatigue", "soreness"]) await tid(page, `sheet-${key}-3`).click();
    await tid(page, "readiness-start").click();
  } else {
    await tid(page, "readiness-skip").click();
  }
  await expect(tid(page, "prep")).toBeVisible();
  await tid(page, "prep-begin").click();
  await expect(tid(page, "workout")).toHaveAttribute("data-phase", "work");
  await expect(tid(page, "exercise-name")).toContainText("جهاز ضغط الصدر");
  for (let i = 0; i < sets; i++) {
    await typeField(page, 0, weight);
    await typeField(page, 1, reps);
    await tid(page, "log-set").click();
    await tid(page, "rest-skip").click();
  }
  await tid(page, "menu-open").click();
  await tid(page, "menu-finish").click();
  await tid(page, "confirm-finish").click();
  await expect(tid(page, "summary")).toBeVisible();
}

test("ضيف جديد: كل أقسام التطور تعرض حالة فارغة صادقة بلا أرقام", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await expect(tid(page, "first-run")).toBeVisible();

  await page.goto("/progress");
  await expect(tid(page, "progress-empty")).toBeVisible();
  await expect(tid(page, "week-card")).toHaveCount(0);
  await expect(tid(page, "progress-nav").getByRole("link")).toHaveCount(5);

  await tid(page, "progress-nav-exercise").click();
  await expect(page).toHaveURL(/\/progress\/exercise$/);
  await expect(tid(page, "exercise-empty")).toBeVisible();
  await expect(tid(page, "exercise-select")).toHaveCount(0);

  await tid(page, "progress-nav-body").click();
  await expect(tid(page, "body-empty")).toBeVisible();
  await expect(tid(page, "weight-card")).toHaveCount(0);

  await tid(page, "progress-nav-tests").click();
  await expect(tid(page, "tests-intro")).toBeVisible();
  await expect(page.locator('[data-testid^="test-card-"]')).toHaveCount(7);
  await expect(tid(page, "test-none")).toHaveCount(7);
  await expect(tid(page, "test-latest")).toHaveCount(0);

  await tid(page, "progress-nav-report").click();
  await expect(tid(page, "report-empty")).toBeVisible();
  await expect(tid(page, "report-share")).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("بعد ثلاثة أسابيع من التسجيل: النظرة العامة والتمرين والتقرير بالأرقام المحسوبة يدويًا", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);

  // الأسبوع 1 (الجمعة 03-06): 60 × 8 مرتين. الأسبوع 2: 62.5 × 8 مرة مع جاهزية كاملة. الأسبوع 3: 65 × 8 مرتين.
  await logDay(page, at(0), "60", "8", 2, false);

  // بعد أول جلسة: برنامج في أسبوعه الأول وفيه اختبار لياقة مجدول.
  await page.goto("/progress");
  await expect(tid(page, "phase-week")).toHaveAttribute("data-week", "1");
  await expect(tid(page, "phase-tests-link")).toBeVisible();
  await expect(tid(page, "prs-empty")).toBeVisible(); // أول مرة خط أساس لا رقم قياسي
  await expect(tid(page, "deload-empty")).toBeVisible();
  await tid(page, "phase-tests-link").click();
  await expect(tid(page, "tests-scheduled")).toBeVisible();
  await expect(tid(page, "test-card-row_1000m")).toHaveAttribute("data-scheduled", "1");
  await expect(tid(page, "test-card-farmer_carry")).toHaveAttribute("data-scheduled", "1");
  await expect(tid(page, "test-card-pushups")).toHaveAttribute("data-scheduled", "0");
  await page.goto("/progress/exercise");
  await expect(tid(page, "trend-one")).toBeVisible();
  await expect(tid(page, "plateau-card")).toHaveAttribute("data-state", "pending");

  await logDay(page, at(7), "62.5", "8", 1, true);
  await logDay(page, at(14), "65", "8", 2, false);

  const sessions = await readAll(page, "sessions");
  expect(sessions.filter((s) => s.status === "done")).toHaveLength(3);
  const planned = Number(await (await page.goto("/progress"), tid(page, "week-sessions").locator("[data-planned]").getAttribute("data-planned")));
  expect(planned).toBe(6);

  // النظرة العامة في 03-20 (الأسبوع الثالث).
  await expect(tid(page, "phase-week")).toHaveAttribute("data-week", "3");
  await expect(tid(page, "week-sessions").locator("[data-done]")).toHaveAttribute("data-done", "1");
  await expect(tid(page, "week-sets")).toContainText("2");
  // الأسبوعان السابقان 1 من 6 لكل واحد: لا سلسلة، والالتزام 2 ÷ 12 = 17%.
  await expect(tid(page, "streak-current").locator("[data-value]")).toHaveAttribute("data-value", "0");
  await expect(tid(page, "adherence").locator("[data-value]")).toHaveAttribute("data-value", "17");
  // مجموعتا ضغط صدر: الصدر 2 وأقل من المدى.
  await expect(tid(page, "volume-chest")).toHaveAttribute("data-sets", "2");
  await expect(tid(page, "volume-chest")).toHaveAttribute("data-status", "low");
  await expect(tid(page, "volume-reason").first()).not.toBeEmpty();
  // رقمان قياسيان بالوزن: 62.5 ثم 65 (الأحدث أولًا).
  await expect(tid(page, "pr-item")).toHaveCount(2);
  await expect(tid(page, "pr-item").first()).toHaveAttribute("data-kind", "weight");
  await expect(tid(page, "pr-item").first()).toContainText("65");
  await expect(tid(page, "pr-item").nth(1)).toContainText("62.5");
  // أسبوعان مكتملان متتاليان فيهما تمرين: ليس وقت التخفيف.
  await expect(tid(page, "deload")).toHaveAttribute("data-due", "0");
  await expect(tid(page, "deload")).toHaveAttribute("data-weeks", "2");
  await expect(tid(page, "deload-reason")).not.toBeEmpty();
  await expect(tid(page, "phase-tests-link")).toHaveCount(0);
  await noOverflow(page, "/progress");

  // تطور التمرين: 60×8 = 76.0 · 62.5×8 = 79.17 · 65×8 = 82.33؛ التغير 82.33 ÷ 76 − 1 = +8.3%.
  await tid(page, "progress-nav-exercise").click();
  const detail = tid(page, "exercise-detail");
  await expect(detail).toHaveAttribute("data-exercise", "chest-press-machine");
  await expect(detail).toHaveAttribute("data-metric", "e1rm");
  await expect(tid(page, "trend-latest")).toContainText("82.3");
  await expect(tid(page, "trend-change").locator("[data-value]")).toHaveAttribute("data-value", "8.3");
  await expect(tid(page, "trend-sessions")).toContainText("3");
  await expect(tid(page, "trend-chart")).toBeVisible();
  const values = await page.getByTestId("trend-chart-table").locator("td[data-value]").evaluateAll((cells) => cells.map((c) => Number(c.getAttribute("data-value"))));
  expect(values).toEqual([76000, 79167, 82333]); // بالجرام
  await expect(tid(page, "machine-note")).toBeVisible();
  await expect(tid(page, "recent-row")).toHaveCount(3);
  await expect(tid(page, "recent-row").first()).toContainText("65");
  await expect(tid(page, "recent-e1rm").first()).toContainText("82.3");
  await expect(tid(page, "best-heaviest")).toContainText("65");
  await expect(tid(page, "best-e1rm")).toContainText("82.3");
  await expect(tid(page, "best-reps")).toContainText("8");
  await expect(tid(page, "plateau-card")).toHaveAttribute("data-state", "moving");
  // نقطة على المنحنى تُقرأ باللمس؛ ولقارئ الشاشة جدول بديل.
  await expect(tid(page, "trend-chart-readout")).toContainText("82.3");
  await tid(page, "trend-chart").locator('[data-point="0"]').click();
  await expect(tid(page, "trend-chart-readout")).toContainText("76");
  await noOverflow(page, "/progress/exercise");

  // التقرير: الافتراضي آخر أسبوع مكتمل (الأسبوع 2: 03-13 .. 03-19).
  await tid(page, "progress-nav-report").click();
  await expect(tid(page, "report")).toHaveAttribute("data-index", "1");
  await expect(tid(page, "report-week")).toContainText("2");
  await expect(tid(page, "report-done").locator("[data-value]")).toHaveAttribute("data-value", "1");
  await expect(tid(page, "report-missed").locator("[data-value]")).toHaveAttribute("data-value", "5");
  await expect(tid(page, "report-sets").locator("[data-value]")).toHaveAttribute("data-value", "1");
  await expect(tid(page, "report-prs")).toHaveAttribute("data-count", "1");
  // 62.5 ÷ 60 − 1 = +4.2% على نفس التكرارات.
  await expect(tid(page, "report-improved")).toHaveAttribute("data-count", "1");
  await expect(tid(page, "report-improved").getByTestId("change-row")).toHaveAttribute("data-pct", "4.2");
  // جاهزية ذلك اليوم 3 + 3 + 3 = 9.
  await expect(tid(page, "report-readiness-score").locator("[data-value]")).toHaveAttribute("data-value", "9");
  await expect(tid(page, "report-weight-empty")).toBeVisible();
  // الحضور 1 من 6: المدرب يقدّم الحضور.
  await expect(tid(page, "report-focus")).toContainText("6");
  await noOverflow(page, "/progress/report");

  await tid(page, "report-prev").click();
  await expect(tid(page, "report")).toHaveAttribute("data-index", "0");
  await expect(tid(page, "report-prev")).toHaveCount(0);
  await expect(tid(page, "report-sets").locator("[data-value]")).toHaveAttribute("data-value", "2");
  await expect(tid(page, "report-prs")).toHaveAttribute("data-count", "0");
  await expect(tid(page, "report-nochanges")).toBeVisible();
  await expect(tid(page, "report-readiness-empty")).toBeVisible();
  await tid(page, "report-next").click();
  await tid(page, "report-next").click();
  await expect(tid(page, "report")).toHaveAttribute("data-index", "2");
  await expect(tid(page, "report-next")).toHaveCount(0);
  // 65 ÷ 62.5 − 1 = +4.0%.
  await expect(tid(page, "report-improved").getByTestId("change-row")).toHaveAttribute("data-pct", "4");

  // المشاركة: تظهر فقط بقدر ما يدعم المتصفح.
  const support = await page.evaluate(() => (typeof navigator.share === "function" ? "share" : typeof navigator.clipboard?.writeText === "function" ? "copy" : "none"));
  if (support === "none") await expect(tid(page, "report-share")).toHaveCount(0);
  else await expect(tid(page, "report-share")).toHaveAttribute("data-mode", support);

  // من السجل إلى التطور والعكس.
  await page.goto("/progress");
  await tid(page, "to-history").click();
  await expect(page).toHaveURL(/\/history$/);

  // عرض 320، ثم 320 مع تكبير الخط 200%، ثم 390 مع 200%، على كل الأقسام ومعها بيانات.
  await page.setViewportSize({ width: 320, height: 700 });
  for (const route of ROUTES) {
    await page.goto(route);
    await expect(tid(page, "progress-nav")).toBeVisible();
    await page.waitForTimeout(300);
    await noOverflow(page, `${route} @320`);
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await page.waitForTimeout(300);
    // ترويسة الهيكل نفسها تتجاوز عند 320 + 200% في كل الصفحات (KNOWN_ISSUES)، فنقيس محتوى القسم.
    const main = await page.locator("main").evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(main.scroll, `تجاوز أفقي داخل المحتوى: ${route} @320 + 200%`).toBeLessThanOrEqual(main.client);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ROUTES) {
    await page.goto(route);
    await expect(tid(page, "progress-nav")).toBeVisible();
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await page.waitForTimeout(300);
    await noOverflow(page, `${route} @390 + 200%`);
  }

  expect(errors).toEqual([]);
});

test("وزن الجسم: إضافة بأرقام عربية، قياس بتاريخ سابق، تعديل، حذف ناعم وتراجع", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page, at(14)); // 2026-03-20
  await page.goto("/progress/body");
  await expect(tid(page, "body-empty")).toBeVisible();

  // وزن غير معقول: رسالة خطأ ولا شيء يُحفظ.
  await tid(page, "metric-add").click();
  await tid(page, "metric-save").click();
  await expect(tid(page, "metric-weight-error")).toBeVisible();
  expect(await readAll(page, "bodyMetrics")).toHaveLength(0);

  const weight = tid(page, "metric-weight").locator("input");
  await weight.fill("٨٠٫٥");
  await weight.blur();
  await tid(page, "metric-waist").fill("٨٥");
  await tid(page, "metric-save").click();
  await expect(tid(page, "metric-row")).toHaveCount(1);
  await expect(tid(page, "metric-row")).toHaveAttribute("data-grams", "80500");
  await expect(tid(page, "weight-latest")).toContainText("80.5");
  await expect(tid(page, "weight-one")).toBeVisible();
  await expect(tid(page, "weight-rate-pending")).toBeVisible();
  await expect(tid(page, "measure-waist")).toHaveAttribute("data-mm", "850");

  // قياس قبل أسبوع: 82.0. التغير (80.5 − 82) = −1.5 كجم/أسبوع = 1.8% أسرع من 1%.
  await tid(page, "metric-add").first().click();
  await tid(page, "metric-date").fill("2026-03-13");
  await weight.fill("82");
  await weight.blur();
  await tid(page, "metric-save").click();
  await expect(tid(page, "metric-row")).toHaveCount(2);
  await expect(tid(page, "weight-rate").locator("[data-grams]")).toHaveAttribute("data-grams", "-1500");
  await expect(tid(page, "weight-safety")).toHaveAttribute("data-too-fast", "1");
  await expect(tid(page, "weight-reason")).toContainText("1.8");
  await expect(tid(page, "weight-chart")).toBeVisible();
  const chart = await page.getByTestId("weight-chart-table").locator("td[data-value]").evaluateAll((cells) => cells.map((c) => Number(c.getAttribute("data-value"))));
  expect(chart).toContain(82);
  expect(chart).toContain(80.5);

  // تعديل آخر قياس إلى 81.6: −0.4 كجم/أسبوع = 0.5% ضمن الحد.
  await tid(page, "metric-row").first().getByTestId("metric-edit").click();
  await expect(weight).toHaveValue(/80\.5/);
  await weight.fill("81.6");
  await weight.blur();
  await tid(page, "metric-save").click();
  await expect(tid(page, "metric-row").first()).toHaveAttribute("data-grams", "81600");
  await expect(tid(page, "weight-rate").locator("[data-grams]")).toHaveAttribute("data-grams", "-400");
  await expect(tid(page, "weight-safety")).toHaveAttribute("data-too-fast", "0");
  let rows = await readAll(page, "bodyMetrics");
  expect(rows).toHaveLength(2);
  expect(rows.find((r) => r.date === "2026-03-20")?.weightG).toBe(81600);
  expect((rows.find((r) => r.date === "2026-03-20")?.measurementsMm as { waist?: number }).waist).toBe(850);

  // حذف ناعم: السجل يبقى في القاعدة بعلامة حذف، والتراجع يرجّعه.
  await tid(page, "metric-row").nth(1).getByTestId("metric-delete").click();
  await tid(page, "metric-delete-confirm").click();
  await expect(tid(page, "metric-row")).toHaveCount(1);
  await expect(tid(page, "weight-rate-pending")).toBeVisible();
  rows = await readAll(page, "bodyMetrics");
  expect(rows).toHaveLength(2);
  expect(rows.find((r) => r.date === "2026-03-13")?.deletedAt).toBeTruthy();
  await page.getByRole("button", { name: "تراجع" }).click();
  await expect(tid(page, "metric-row")).toHaveCount(2);
  rows = await readAll(page, "bodyMetrics");
  expect(rows.find((r) => r.date === "2026-03-13")?.deletedAt).toBeNull();

  await noOverflow(page, "/progress/body");
  expect(errors).toEqual([]);
});

test("اختبار لياقة: إدخال، حفظ، ومقارنة مع النتيجة السابقة", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await page.goto("/progress/tests");
  const row = tid(page, "test-card-row_1000m");

  // ثوانٍ فوق 59: خطأ ولا حفظ.
  await tid(page, "test-add-row_1000m").click();
  await tid(page, "test-minutes").fill("4");
  await tid(page, "test-seconds").fill("75");
  await tid(page, "test-save").click();
  await expect(tid(page, "test-error")).toBeVisible();
  expect(await readAll(page, "fitnessTests")).toHaveLength(0);
  await tid(page, "test-seconds").fill("١٠"); // أرقام عربية
  await tid(page, "test-save").click();
  await expect(row).toHaveAttribute("data-count", "1");
  await expect(row.getByTestId("test-latest")).toHaveAttribute("data-outcome", "first");
  await expect(row.getByTestId("test-result")).toContainText("4:10");

  // مشي المزارع يحفظ وزن اليد.
  await tid(page, "test-add-farmer_carry").click();
  await tid(page, "test-weight").fill("24");
  await tid(page, "test-amount").fill("60");
  await tid(page, "test-save").click();
  await expect(tid(page, "test-card-farmer_carry")).toHaveAttribute("data-count", "1");

  let saved = await readAll(page, "fitnessTests");
  expect(saved).toHaveLength(2);
  const first = saved.find((r) => r.testId === "row_1000m");
  expect([first?.value, first?.unit]).toEqual([250, "sec"]);
  const carry = saved.find((r) => r.testId === "farmer_carry");
  expect([carry?.value, carry?.unit, (carry?.details as { weightG: number }).weightG]).toEqual([60, "m", 24000]);

  // بعد 4 أسابيع: 4:00 بدل 4:10 ← تحسّن 10 ÷ 250 = 4%.
  await page.clock.setSystemTime(at(28));
  await page.goto("/progress/tests");
  await expect(row.getByTestId("test-due")).toBeVisible();
  await tid(page, "test-add-row_1000m").click();
  await tid(page, "test-minutes").fill("4");
  await tid(page, "test-seconds").fill("0");
  await tid(page, "test-save").click();
  await expect(row).toHaveAttribute("data-count", "2");
  await expect(row.getByTestId("test-latest")).toHaveAttribute("data-outcome", "improved");
  await expect(row.getByTestId("test-comparison")).toContainText("4:10");
  await expect(row.getByTestId("test-comparison")).toContainText("4:00");
  await expect(row.getByTestId("test-comparison")).toContainText("4");

  // حذف نتيجة: ناعم.
  await row.getByTestId("test-delete").first().click();
  await expect(row).toHaveAttribute("data-count", "1");
  saved = await readAll(page, "fitnessTests");
  expect(saved).toHaveLength(3);
  expect(saved.filter((r) => r.deletedAt).length).toBe(1);

  expect(errors).toEqual([]);
});

test("صوت المؤنث: لا صيغ أمر للمذكر في أقسام التطور", async ({ page }) => {
  const errors = collectErrors(page);
  await quiet(page);
  await page.addInitScript(() => window.localStorage.setItem("matn-voice", "ar-f"));
  await page.clock.install({ time: DAY_ONE });
  for (const route of ROUTES) {
    await page.goto(route);
    await expect(tid(page, "progress-nav")).toBeVisible();
    await expect(page.locator("main")).not.toContainText(MASCULINE);
  }
  await page.goto("/progress");
  await expect(tid(page, "progress-empty")).toContainText("اختاري");
  await page.goto("/progress/body");
  await expect(tid(page, "body-empty")).toContainText("سجّلي");
  await tid(page, "metric-add").click();
  await tid(page, "metric-waist").fill("abc");
  await tid(page, "metric-save").click();
  await expect(tid(page, "metric-form")).toContainText("اكتبي");
  await expect(tid(page, "metric-form")).not.toContainText(MASCULINE);

  await page.goto("/progress/tests");
  await expect(tid(page, "tests")).toContainText("سجّلي نتيجة");
  await tid(page, "test-add-plank").click();
  await tid(page, "test-save").click();
  await expect(tid(page, "test-error")).toContainText("اكتبي");
  await expect(page.getByRole("dialog")).not.toContainText(MASCULINE);

  // الإنجليزية: نفس الصفحة بلا عربية في العنوان.
  await page.evaluate(() => window.localStorage.setItem("matn-voice", "en"));
  await page.addInitScript(() => window.localStorage.setItem("matn-voice", "en"));
  await page.goto("/progress/tests");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fitness tests");
  expect(errors).toEqual([]);
});

// خلل موجود خارج قسم التطور (components/shell): ترويسة الجوال تتجاوز العرض عند 320 مع خط 200% في كل الصفحات.
// test.fail يوثّقه: يفشل هذا الاختبار (فينبّه) عندما يُصلَح الخلل، فتُحذف العلامة.
test("خلل معروف في الهيكل: تجاوز أفقي عند 320 مع تكبير 200% (صفحة السجل)", async ({ page }) => {
  test.fail();
  await quiet(page);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/history");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.waitForTimeout(300);
  await noOverflow(page, "/history @320 + 200%");
});
