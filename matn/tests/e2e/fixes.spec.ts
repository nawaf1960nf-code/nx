/**
 * قائمة الإصلاحات والأوضاع واختبار المستوى والتذكير: كل بند له اختبار.
 * (بند مؤقت الفترات في workout-circuit.spec.ts، وتجاوز الهيكل عند 320 + 200% في progress.spec.ts.)
 */
import { expect, test, type Page } from "@playwright/test";
import { askCoach, liveRows, logWorkout, noOverflow, openCoach, pick, setProfile, settingsExtra } from "./coach-helpers";
import { quiet } from "./helpers";
import { DAY_MS, DAY_ONE, chooseProgram, collectErrors, fieldValue, openFresh, startSkippingReadiness, typeField, workSets } from "./workout-helpers";

const WEEK = 7 * DAY_MS;
const MASCULINE = /(^|[\s«(:،.])(اختر|ابدأ|حدد|اكتب|جاوب|كمّل|احفظ|حاول|راجع|سجّل|شارك|انسخ|اضغط|افتح|ارجع|بدّل|قصّر|أعد|أخّر|شغّل|أوقف|اتصل|تجنب|خفف|اسأل|جرّب|ثبّت|اسمح)(?=$|[\s»):،.؟!])/;
const NEW_ROUTES = ["/coach", "/calendar", "/nutrition", "/coach/modes", "/coach/level"] as const;
const READY: Record<(typeof NEW_ROUTES)[number], string> = { "/coach": "coach-screen", "/calendar": "calendar-screen", "/nutrition": "nutrition-screen", "/coach/modes": "modes-screen", "/coach/level": "level-screen" };

async function openRoute(page: Page, route: (typeof NEW_ROUTES)[number]): Promise<void> {
  await page.goto(route);
  await expect(page.getByTestId(READY[route])).toBeVisible();
  if (route === "/coach") await expect(page.getByTestId("coach-screen")).toHaveAttribute("data-ready", "true");
  await page.waitForTimeout(250);
}

/* ---------- الأوضاع ---------- */

test("الأوضاع: الوقت القصير ورمضان والسفر تغيّر تمرين اليوم بأرقام المحرك وأسبابها، وتُطفأ", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  const stat = async (id: string) => ((await page.getByTestId(`stat-${id}`).locator("bdi").textContent()) ?? "").trim();
  const baseSets = Number(await stat("sets"));
  const baseExercises = Number(await stat("exercises"));
  const baseDuration = await stat("duration");
  expect(baseDuration).toBe("65–75");
  await expect(page.getByTestId("modes-card")).toHaveCount(0);

  await page.goto("/coach/modes");
  await expect(page.getByTestId("modes-screen")).toBeVisible();
  const toggle = (id: string) => page.getByTestId(`mode-${id}`).getByRole("switch").first();

  // وقت قصير 30 دقيقة.
  await toggle("short").click();
  await expect(toggle("short")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("short-result")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("modes-card").locator('[data-mode="short"]')).toBeVisible();
  expect(Number(await stat("sets"))).toBeLessThan(baseSets);
  expect(Number(await stat("exercises"))).toBeLessThan(baseExercises);
  const shortMax = Number((await stat("duration")).split("–").pop());
  expect(shortMax).toBeLessThanOrEqual(30);

  // التمرين الفعلي يتبع الوضع: عدد خطوات الجلسة = عدد تمارين اليوم المقصَّر.
  await page.getByTestId("modes-manage").click();
  await expect(page).toHaveURL(/\/coach\/modes$/);
  await toggle("short").click();
  await expect(toggle("short")).toHaveAttribute("aria-checked", "false");
  await page.goto("/");
  await expect(page.getByTestId("modes-card")).toHaveCount(0);
  expect(Number(await stat("sets"))).toBe(baseSets);
  expect(await stat("duration")).toBe(baseDuration);

  // رمضان قبل الإفطار: مجموعة أقل لكل تمرين وسبب المحرك.
  await page.goto("/coach/modes");
  await toggle("ramadan").click();
  await pick(page.getByTestId("mode-ramadan").getByRole("radio").first());
  await expect(page.getByTestId("mode-ramadan").getByTestId("reason-line").first()).toHaveAttribute("data-reason", "ramadan.before_iftar");
  // اقتراح المدى من تقويم أم القرى (6 مارس 2026 داخل رمضان 1447).
  await page.getByTestId("ramadan-suggest").click();
  await expect(page.getByTestId("ramadan-to")).toHaveValue("2026-03-19");
  const ramadan = ((await settingsExtra(page)).modes as { ramadan: { on: boolean; from: string; to: string; timing: string } }).ramadan;
  expect(ramadan).toMatchObject({ on: true, from: "2026-02-18", to: "2026-03-19", timing: "before_iftar" });
  await page.goto("/");
  await expect(page.getByTestId("modes-card").locator('[data-mode="ramadan"]')).toBeVisible();
  await expect(page.getByTestId("modes-card").getByTestId("reason-line").first()).toHaveAttribute("data-reason", "ramadan.before_iftar");
  expect(Number(await stat("sets"))).toBeLessThan(baseSets);

  // خارج المدى (20 مارس): الوضع مفعّل لكنه لا يطبَّق، والشاشة تقول ذلك.
  await page.clock.setSystemTime(new Date("2026-03-20T17:00:00"));
  await page.goto("/");
  await expect(page.getByTestId("today")).toBeVisible();
  await expect(page.getByTestId("modes-card")).toHaveCount(0);
  await page.goto("/coach/modes");
  await expect(page.getByTestId("ramadan-inactive")).toBeVisible();
  await toggle("ramadan").click();

  // السفر بوزن الجسم: تمارين الأجهزة تتبدل، والقائمة معروضة.
  await page.clock.setSystemTime(DAY_ONE);
  await page.goto("/coach/modes");
  await toggle("travel").click();
  await expect(page.getByTestId("travel-swaps")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("modes-card").locator('[data-mode="travel"]')).toBeVisible();
  await expect(page.getByTestId("plan-list").locator("li").first()).not.toContainText("جهاز ضغط الصدر");
  await startSkippingReadiness(page);
  await expect(page.getByTestId("exercise-name")).not.toContainText("جهاز");
  expect(errors).toEqual([]);
});

/* ---------- التحفيز ---------- */

test("التحفيز والشارات من بيانات حقيقية فقط", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  const nudge = page.getByTestId("nudge-card");
  // قبل أول تمرين لا بطاقة ولا سلسلة ولا شارات: لا شيء نعرضه بصدق.
  await expect(page.getByTestId("today")).toBeVisible();
  await expect(nudge).toHaveCount(0);

  await logWorkout(page, "60", "10", 2);
  await page.goto("/");
  await expect(nudge).toHaveAttribute("data-done", "1");
  await expect(nudge).toHaveAttribute("data-planned", "6");
  await page.getByTestId("badges-open").click();
  await expect(page.getByTestId("badges").locator('[data-badge="first_workout"]')).toHaveAttribute("data-earned", "true");
  await expect(page.getByTestId("badges").locator('[data-badge="workouts_10"]')).toHaveAttribute("data-earned", "false");
  expect(errors).toEqual([]);
});

/* ---------- اختبار المستوى ---------- */

test("اختبار المستوى: أقل من 3 اختبارات لا يعطي مستوى، والنتيجة تُحفظ وتغيّر مستوى المستخدم", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await page.goto("/coach/level");
  await expect(page.getByTestId("level-screen")).toBeVisible();
  await setProfile(page, { sex: "male", birthYear: 1996, experience: "unsure" });
  await page.reload();
  await expect(page.getByTestId("level-current")).toHaveAttribute("data-level", /none|beginner/);

  await page.getByTestId("level-input-pushups").fill("22");
  await page.getByTestId("level-input-plank").fill("75");
  await page.getByTestId("level-calc").click();
  await expect(page.getByTestId("level-result")).toHaveAttribute("data-level", "incomplete");
  await expect(page.getByTestId("level-save")).toHaveCount(0);

  // 22 ضغطة (نقطة)، بلانك 75 ث (نقطة)، 35 سكوات (نقطة) = 3 من 6 → متوسط.
  await page.getByTestId("level-input-bw_squat").fill("35");
  await page.getByTestId("level-calc").click();
  await expect(page.getByTestId("level-result")).toHaveAttribute("data-level", "intermediate");
  await expect(page.getByTestId("level-result")).toHaveAttribute("data-points", "3");
  await expect(page.getByTestId("level-result").getByTestId("reason-line").first()).toHaveAttribute("data-reason", "leveltest.intermediate");
  await page.getByTestId("level-save").click();
  await expect(page.getByTestId("level-current")).toHaveAttribute("data-level", "intermediate");

  const level = (await settingsExtra(page)).level as { tested: string; points: number; max: number; testedOn: string };
  expect(level).toEqual({ tested: "intermediate", testedOn: "2026-03-06", points: 3, max: 6 });
  const tests = await liveRows(page, "fitnessTests");
  expect(tests.map((r) => `${r.testId}:${r.value}`).sort()).toEqual(["bw_squat:35", "plank:75", "pushups:22"]);

  await openCoach(page);
  const a = await askCoach(page, "وش مستواي؟");
  await expect(a).toContainText("متوسط");
  expect(errors).toEqual([]);
});

test("مستوى المستخدم يستبدل «متوسط» الثابت: خريطة الأسبوع في /body تعرض مدى المبتدئ 10–14", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  // بلا ملف: الافتراضي (10–20).
  await page.goto("/body");
  await pick(page.getByRole("radio", { name: "خريطة الأسبوع" }));
  await expect(page.getByTestId("week-map")).toContainText(/10\D*–\D*20/);
  await setProfile(page, { sex: "male", birthYear: 1996, experience: "beginner" });
  await page.reload();
  await pick(page.getByRole("radio", { name: "خريطة الأسبوع" }));
  await expect(page.getByTestId("week-map")).toContainText(/10\D*–\D*14/);
  await expect(page.getByTestId("week-map")).not.toContainText(/10\D*–\D*20/);
  expect(errors).toEqual([]);
});

test("اختبار المستوى محجوب لمن هم تحت 18 (يبقون على مبتدئ)", async ({ page }) => {
  await openFresh(page);
  await page.goto("/coach/level");
  await expect(page.getByTestId("level-screen")).toBeVisible();
  await setProfile(page, { sex: "male", birthYear: 2011, experience: "advanced" });
  await page.reload();
  await expect(page.getByTestId("level-blocked")).toBeVisible();
  await expect(page.getByTestId("level-current")).toHaveAttribute("data-level", "beginner");
  await expect(page.getByTestId("level-calc")).toHaveCount(0);
});

/* ---------- التذكير ---------- */

test("التذكير: يشرح بصدق ما يعمل على هذا الجهاز، ويظهر داخل التطبيق في وقته مرة واحدة", async ({ page }, info) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await page.goto("/coach/modes");
  const toggle = page.getByTestId("mode-reminder").getByRole("switch").first();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  const works = page.getByTestId("remind-works");
  await expect(works).toBeVisible();
  // مشروع الجوال بهوية آيفون في المتصفح: إشعار النظام يحتاج تثبيت التطبيق، ولا يُعرض زر إذن لا يعمل.
  if (info.project.name === "mobile") {
    await expect(works).toHaveAttribute("data-system", "needs_install");
    await expect(page.getByTestId("remind-allow")).toHaveCount(0);
  } else {
    await expect(works).toHaveAttribute("data-system", "available");
  }

  // الوقت 17:30 والساعة الآن 17:00 → لا تذكير بعد.
  await page.getByTestId("remind-time").fill("17:30");
  await page.getByTestId("remind-time").blur();
  await expect.poll(async () => ((await settingsExtra(page)).notifications as { on: boolean; timeMin: number }).timeMin).toBe(17 * 60 + 30);
  await page.goto("/");
  await expect(page.getByTestId("today")).toBeVisible();
  await expect(page.getByTestId("reminder-banner")).toHaveCount(0);

  // 17:40: يظهر داخل التطبيق.
  await page.clock.setSystemTime(new Date("2026-03-06T17:40:00"));
  await page.goto("/");
  await expect(page.getByTestId("reminder-banner")).toBeVisible();
  // مرة واحدة في اليوم.
  await page.reload();
  await expect(page.getByTestId("today")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("reminder-banner")).toHaveCount(0);
  expect(errors).toEqual([]);
});

/* ---------- تبويبان على نفس التمرين ---------- */

test("تبويبان: ضغطتان في نفس اللحظة لا تكرران رقم المجموعة، ومؤقت الراحة يظهر في التبويبين", async ({ page, context }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);
  await typeField(page, 0, "60");
  await typeField(page, 1, "8");

  const second = await context.newPage();
  const errors2 = collectErrors(second);
  await quiet(second);
  // الساعتان المزيفتان يجب أن تتطابقا كما في جهاز واحد.
  await second.clock.install({ time: await page.evaluate(() => Date.now()) });
  await second.goto("/workout");
  await expect(second.getByTestId("workout")).toHaveAttribute("data-phase", "work");
  await expect(second.getByTestId("log-set").first()).toBeVisible();
  const fill = async (p: Page, index: number, value: string) => {
    const input = p.locator('[data-testid^="entry-"]').filter({ visible: true }).first().locator("input").nth(index);
    await input.fill(value);
    await input.blur();
  };
  await fill(second, 0, "60");
  await fill(second, 1, "8");

  // نفس الضغطة من التبويبين في نفس اللحظة.
  await Promise.all([page.getByTestId("log-set").first().click(), second.getByTestId("log-set").first().click()]);
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  await expect(second.getByTestId("rest-timer")).toBeVisible();
  await page.waitForTimeout(800);
  let sets = await workSets(page);
  expect(sets.map((s) => s.setIndex)).toEqual([0]);
  await expect(page.getByTestId("logged-set")).toHaveCount(1);
  await expect(second.getByTestId("logged-set")).toHaveCount(1);

  // تخطي الراحة في تبويب يخفيها في الآخر.
  await page.getByTestId("rest-skip").first().click();
  await expect(second.getByTestId("rest-timer")).toHaveCount(0);

  // مجموعة من التبويب الأول: المؤقت يظهر في الثاني بدون أي ضغط فيه، والمجموعة تظهر هناك.
  await page.waitForTimeout(2200);
  await page.getByTestId("log-set").first().click();
  await expect(page.getByTestId("rest-timer")).toBeVisible();
  await expect(second.getByTestId("rest-timer")).toBeVisible();
  await expect(second.getByTestId("logged-set")).toHaveCount(2);

  // التبويب الثاني يسجل المجموعة التالية برقمها الصحيح.
  await page.waitForTimeout(2200);
  await second.getByTestId("rest-skip").first().click();
  await fill(second, 1, "7");
  await second.getByTestId("log-set").first().click();
  await expect(page.getByTestId("logged-set")).toHaveCount(3);
  sets = await workSets(page);
  expect(sets.map((s) => s.setIndex).sort()).toEqual([0, 1, 2]);
  expect(new Set(sets.map((s) => s.id)).size).toBe(3);
  expect(errors).toEqual([]);
  expect(errors2).toEqual([]);
  await second.close();
});

/* ---------- صياغة وأرقام ---------- */

test("المجموعة التالية تحتفظ بما كتبه المستخدم (22.3 لا تصير 22.25)، وحد الوزن 1000 كجم / 2204 رطل", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);
  await typeField(page, 0, "22.3");
  await typeField(page, 1, "8");
  await page.getByTestId("log-set").first().click();
  await page.getByTestId("rest-skip").first().click();
  expect((await workSets(page))[0]).toMatchObject({ weightG: 22300, enteredValue: 22.3, enteredUnit: "kg" });
  expect(await fieldValue(page, 0)).toBe("22.3");

  // أكبر من الحد: تُقص إلى 1000 كجم (حد القاعدة).
  await typeField(page, 0, "1500");
  expect(await fieldValue(page, 0)).toBe("1000");

  // بالرطل: الحد 2204 (= 1000 كجم)، لا 1000 رطل ولا 2000.
  await page.goto("/settings");
  await page.getByText("رطل (lb)").click();
  await page.waitForTimeout(500);
  await page.goto("/workout");
  await expect(page.getByTestId("workout")).toHaveAttribute("data-phase", "work");
  await typeField(page, 0, "1800");
  expect(await fieldValue(page, 0)).toBe("1800");
  await typeField(page, 0, "3000");
  expect(await fieldValue(page, 0)).toBe("2204");
  // وزن بهذا الحجم يُحفظ فعلًا ولا ترفضه القاعدة.
  await typeField(page, 1, "1");
  await page.getByTestId("log-set").first().click();
  const confirm = page.getByTestId("check-save");
  if (await confirm.count()) await confirm.click();
  await expect.poll(async () => (await workSets(page)).length).toBe(2);
  const heavy = (await workSets(page)).find((s) => s.enteredUnit === "lb")!;
  expect(heavy.weightG as number).toBeLessThanOrEqual(1_000_000);
  expect(heavy.weightG as number).toBeGreaterThan(999_000);
  expect(errors).toEqual([]);
});

test("صيغ الجمع و«خلّ بالخزان» ومدة أسبوع التخفيف", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await page.goto("/program");
  const body = page.locator("main");
  await expect(body).toContainText("مجموعات");
  // لا «1 مجموعات» ولا «2 جولات» ولا مدى بحدّين متساويين.
  await expect(body).not.toContainText(/(^|\D)[12]\s*(مجموعات|جولات|مرات)/);
  await expect(body).not.toContainText(/خلّ بالخزان:?\s*(\d+)\s*(إلى|–|-)\s*\1(\D|$)/);

  // الأسبوع 8 أسبوع تخفيف (نصف المجموعات): المدة المعروضة تقصر معه.
  await page.goto("/");
  const stat = async (id: string) => ((await page.getByTestId(`stat-${id}`).locator("bdi").textContent()) ?? "").trim();
  expect(await stat("duration")).toBe("65–75");
  const normalSets = Number(await stat("sets"));
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 7 * WEEK));
  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("علوي (أ)");
  expect(Number(await stat("sets"))).toBeLessThan(normalSets);
  const deload = (await stat("duration")).split("–").map(Number);
  expect(deload[deload.length - 1]).toBeLessThan(65);
  expect(deload[0]).toBeGreaterThanOrEqual(20);
  expect(errors).toEqual([]);
});

test("شريط الأسبوع: أزرار الأيام 48 بكسل على الأقل والأسماء غير مقصوصة، وزر «بالصوت» وخانة البحث عند 320", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(250);
    const strip = page.getByTestId("week-strip");
    const buttons = strip.getByRole("button");
    await expect(buttons).toHaveCount(7);
    for (let i = 0; i < 7; i++) {
      const box = (await buttons.nth(i).boundingBox())!;
      expect(box.width, `عرض اليوم ${i} @${width}`).toBeGreaterThanOrEqual(47.9);
      expect(box.height, `ارتفاع اليوم ${i} @${width}`).toBeGreaterThanOrEqual(47.9);
      const clipped = await page.getByTestId(`week-day-name-${i}`).evaluate((el) => el.scrollWidth > el.clientWidth + 1 || getComputedStyle(el).textOverflow === "ellipsis");
      expect(clipped, `اسم اليوم ${i} مقصوص @${width}`).toBe(false);
    }
    await noOverflow(page, `/ @${width}`);
  }

  // خانة البحث في المكتبة: النص الإرشادي يدخل كاملًا عند 320.
  await page.goto("/library");
  const search = page.getByRole("searchbox");
  await expect(search).toBeVisible();
  const fits = await search.evaluate((el: HTMLInputElement) => {
    const style = getComputedStyle(el);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const text = ctx.measureText(el.placeholder).width;
    const room = el.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
    return { text, room };
  });
  expect(fits.text, "النص الإرشادي أعرض من الخانة").toBeLessThanOrEqual(fits.room);

  // زر «بالصوت» (حيث يدعم المتصفح التعرف على الصوت) لا ينكسر ولا يخرج عن الشاشة.
  await page.goto("/");
  await startSkippingReadiness(page);
  await noOverflow(page, "/workout @320");
  const voice = page.getByTestId("voice-open").first();
  if (await voice.count()) {
    const box = (await voice.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.height).toBeGreaterThanOrEqual(48);
    // سطر واحد: الارتفاع لا يتجاوز زرًا بسطرين.
    expect(box.height).toBeLessThan(72);
  }
  expect(errors).toEqual([]);
});

/* ---------- اللغة وصيغة الخطاب ---------- */

test("صيغة المؤنث: لا أفعال أمر مذكرة في الشاشات الجديدة", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => window.localStorage.setItem("matn-voice", "ar-f"));
  await openFresh(page);
  await chooseProgram(page);
  await setProfile(page, { sex: "female", birthYear: 1996, heightCm: 165, weightG: 62_000, goal: "fat_loss", daysPerWeek: 4 });
  await page.goto("/coach/modes");
  for (const id of ["short", "ramadan", "travel", "reminder"]) await page.getByTestId(`mode-${id}`).getByRole("switch").first().click();

  for (const route of NEW_ROUTES) {
    await openRoute(page, route);
    await expect(page.locator("main"), route).not.toContainText(MASCULINE);
  }
  await page.goto("/");
  await expect(page.getByTestId("modes-card")).toBeVisible();
  await expect(page.getByTestId("modes-card")).not.toContainText(MASCULINE);

  // أجوبة المدرب بصيغة المؤنث.
  await openCoach(page);
  for (const q of ["وش أتمرن اليوم؟", "بدّلي تمرين جهاز ضغط الصدر", "عندي ٣٠ دقيقة بس", "ركبتي توجعني", "كم سعرة آكل", "أبي رجيم ٨٠٠ سعرة", "تعبانة اليوم", "أنا مسافرة", "كيف أتمرن في رمضان", "وش لون السماء"]) {
    const a = await askCoach(page, q);
    await expect(a, q).not.toContainText(MASCULINE);
  }
  // الأرضية للنساء لا تنزل تحت 1200.
  const low = page.getByTestId("coach-log").locator('[data-intent="very_low_calories"]').last();
  const numbers = ((await low.textContent()) ?? "").match(/\d{3,4}/g)?.map(Number) ?? [];
  expect(numbers.length).toBeGreaterThan(0);
  for (const n of numbers) expect(n).toBeGreaterThanOrEqual(1200);
  expect(errors).toEqual([]);
});

test("الإنجليزية: الشاشات الجديدة والنصوص المنقولة إلى i18n تظهر بالإنجليزية", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await page.addInitScript(() => window.localStorage.setItem("matn-voice", "en"));
  await openFresh(page);
  await chooseProgram(page);
  const ARABIC = /[\u0600-\u06FF]/;
  const titles: Record<(typeof NEW_ROUTES)[number], string> = { "/coach": "Coach", "/calendar": "Calendar", "/nutrition": "Nutrition", "/coach/modes": "Modes and reminders", "/coach/level": "Level test" };
  for (const route of NEW_ROUTES) {
    await openRoute(page, route);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(titles[route]);
    if (route !== "/calendar") await expect(page.locator("main"), route).not.toContainText(ARABIC);
  }
  // التقويم يعرض أسماء أيام البرنامج بالإنجليزية أيضًا.
  await page.goto("/calendar");
  await expect(page.getByTestId("cal-day-0")).toContainText("Upper A");
  await expect(page.getByTestId("week-list")).not.toContainText(ARABIC);

  await openCoach(page);
  const a = await askCoach(page, "what do I train today?");
  await expect(a).toContainText(/Week \D?1\D/);
  await expect(a).not.toContainText(ARABIC);
  const u = await askCoach(page, "what colour is the sky");
  await expect(u).toContainText("I do not have a reliable answer for that.");

  // شريط الأسبوع في اليوم: فاصل القائمة وأسماء الأيام من i18n.
  await page.goto("/");
  await expect(page.getByTestId("week-strip")).not.toContainText(ARABIC);
  // الجسم: أسماء العضلات والرسائل.
  await page.goto("/body");
  await expect(page.locator("[data-body-viewer]").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText(ARABIC);
  // صفحة المصادر (الإسناد).
  await page.goto("/credits");
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText(ARABIC);
  // ملف التطبيق بالإنجليزية.
  await expect.poll(async () => page.locator('link[rel="manifest"]').evaluateAll((links) => links.map((l) => l.getAttribute("href")))).not.toContain("/manifest.webmanifest");
  expect(await page.locator('link[rel="manifest"]').first().getAttribute("href")).toMatch(/manifest-en\.webmanifest/);
  const manifest = await (await page.request.get("/manifest-en.webmanifest")).json();
  expect(JSON.stringify(manifest)).not.toMatch(ARABIC);
  expect(manifest.dir).toBe("ltr");
  const arManifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(arManifest.dir).toBe("rtl");
  expect(errors).toEqual([]);
});

/* ---------- المقاسات ---------- */

test("الشاشات الجديدة: لا تجاوز أفقي عند 320 ومع خط 200%، وأهداف اللمس 48 بكسل", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await setProfile(page, { sex: "male", birthYear: 1996, heightCm: 180, weightG: 80_000, goal: "fat_loss", daysPerWeek: 4 });
  await page.goto("/coach/modes");
  for (const id of ["short", "ramadan", "travel", "reminder"]) await page.getByTestId(`mode-${id}`).getByRole("switch").first().click();
  await page.setViewportSize({ width: 320, height: 700 });

  for (const route of [...NEW_ROUTES, "/"] as const) {
    if (route === "/") {
      await page.goto("/");
      await expect(page.getByTestId("modes-card")).toBeVisible();
    } else await openRoute(page, route);
    await page.evaluate(() => (document.documentElement.style.fontSize = ""));
    await page.waitForTimeout(150);
    await noOverflow(page, `${route} @320`);
    const small = await page.locator("main").evaluate((main) => {
      const out: string[] = [];
      for (const el of main.querySelectorAll<HTMLElement>('button, a[href], input:not([type="hidden"]), [role="switch"], [role="radio"]')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (el.closest(".sr-only") || getComputedStyle(el).position === "absolute") continue;
        // رابط داخل سطر نص يُعفى (WCAG 2.5.8)، وخانة الاختيار داخل صف لمسه 48.
        if (el.tagName === "A" && getComputedStyle(el).display === "inline") continue;
        if (el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox")) continue;
        if (r.height < 47.5) out.push(`${el.tagName.toLowerCase()}[${el.getAttribute("data-testid") ?? el.textContent?.trim().slice(0, 20)}] ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      return out;
    });
    expect(small, `أهداف لمس صغيرة في ${route}`).toEqual([]);
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    await page.waitForTimeout(300);
    await noOverflow(page, `${route} @320 + 200%`);
  }
  expect(errors).toEqual([]);
});

/* ---------- عامل الخدمة ---------- */

test("عامل الخدمة v5: الصفحات الجديدة و/onboarding تعمل بدون نت", async ({ page, context }) => {
  test.setTimeout(120_000);
  await quiet(page);
  await page.goto("/");
  await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active));
  const sw = await (await page.request.get("/sw.js")).text();
  expect(sw).toContain('VERSION = "v5"');
  // ينتظر تجهيز الصفحات في الخلفية.
  await expect.poll(async () => page.evaluate(async () => (await caches.keys()).filter((k) => k.includes("v5")).length), { timeout: 30_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(8000);
  expect(await page.evaluate(async () => (await caches.keys()).some((k) => /v[34]/.test(k)))).toBe(false);

  await context.setOffline(true);
  for (const [route, id] of [
    ["/coach", "coach-screen"],
    ["/calendar", "calendar-screen"],
    ["/nutrition", "nutrition-screen"],
    ["/coach/modes", "modes-screen"],
    ["/coach/level", "level-screen"],
  ] as const) {
    await page.goto(route);
    await expect(page.getByTestId(id), route).toBeVisible();
  }
  await page.goto("/onboarding");
  await expect(page.locator("main, [data-testid='onboarding']").first()).toBeVisible();
  await expect(page.getByTestId("offline-fallback")).toHaveCount(0);
  // المدرب يجاوب بدون نت.
  await page.goto("/coach");
  await expect(page.getByTestId("coach-screen")).toHaveAttribute("data-ready", "true");
  const a = await askCoach(page, "كم أشرب ماء");
  await expect(a.locator("[data-intent]")).toHaveAttribute("data-intent", "water");
  await context.setOffline(false);
});
