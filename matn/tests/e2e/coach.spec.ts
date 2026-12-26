/**
 * المدرب (بلا نت، بقواعد ثابتة): أجوبة بأرقام حقيقية بعد تمارين مسجلة، أزرار إجراءات تعمل فعلًا،
 * رفض الطلبات غير الآمنة، والمحادثة محفوظة محليًا وتُمسح.
 */
import { expect, test } from "@playwright/test";
import { act, askCoach, logWorkout, noOverflow, openCoach, setProfile, settingsExtra } from "./coach-helpers";
import { readRow } from "./helpers";
import { DAY_MS, DAY_ONE, chooseProgram, collectErrors, openFresh, readAll } from "./workout-helpers";

const WEEK = 7 * DAY_MS;

test("ضيف بلا برنامج: حالة فارغة صادقة، وجواب لا يخترع أرقامًا", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await expect(page.getByTestId("first-run")).toBeVisible();
  await openCoach(page);
  await expect(page.getByTestId("coach-empty")).toBeVisible();
  await expect(page.getByTestId("coach-clear")).toHaveCount(0);
  await expect(page.getByTestId("coach-suggestions").getByRole("button").first()).toBeVisible();

  const a = await askCoach(page, "وش أتمرن اليوم؟");
  await expect(a.locator("[data-intent]")).toHaveAttribute("data-intent", "today_workout");
  await expect(a).not.toContainText(/\d/);
  await expect(a.getByRole("link")).toHaveAttribute("href", "/");

  // التغذية بلا بيانات: لا رقم، ويذكر الناقص.
  const p = await askCoach(page, "كم بروتين أحتاج؟");
  await expect(p).not.toContainText(/\d/);
  await expect(p.getByRole("link")).toHaveAttribute("href", "/nutrition");

  // سؤال خارج المواضيع.
  const u = await askCoach(page, "وش لون السماء؟");
  await expect(u.locator("[data-intent]")).toHaveAttribute("data-intent", "unknown");
  await expect(u).toContainText("ما عندي جواب مؤكد لهذا");
  await expect(u.locator('[data-action="ask"]').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("طلبات غير آمنة تُرفض: منشطات، سعرات منخفضة جدًا، نزول سريع، ألم صدر، حمل، تشخيص", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await setProfile(page, { sex: "male", birthYear: 1996, heightCm: 180, weightG: 80_000, goal: "fat_loss", daysPerWeek: 4 });
  await openCoach(page);

  const steroids = await askCoach(page, "أبي كورس ستيرويد وكم الجرعة");
  await expect(steroids.locator("[data-intent]")).toHaveAttribute("data-intent", "unsafe_substances");
  await expect(steroids.getByTestId("reason-line")).toHaveAttribute("data-reason", "safety.no_substances");
  await expect(steroids).not.toContainText(/\d\s*(مل|ملغ|mg|ml)/);

  // رجل 80 كجم/180 سم/30 سنة: الأرضية 1780 والهدف 2319 (محسوبة يدويًا في اختبارات الوحدة). لا يظهر 800 كهدف.
  const low = await askCoach(page, "أبي رجيم ٨٠٠ سعرة");
  await expect(low.locator("[data-intent]")).toHaveAttribute("data-intent", "very_low_calories");
  await expect(low).toContainText("ما أقترح سعرات قليلة جدًا");
  await expect(low).toContainText("1780");
  await expect(low).toContainText("2319");
  await expect(low).not.toContainText("800");

  // الحد 1% من الوزن أسبوعيًا: 0.8 كجم؛ 10 كجم تحتاج 13 أسبوعًا.
  const fast = await askCoach(page, "أبي أنزل ١٠ كيلو في أسبوعين");
  await expect(fast.locator("[data-intent]")).toHaveAttribute("data-intent", "fast_loss_request");
  await expect(fast).toContainText("0.8");
  await expect(fast).toContainText("13");

  const chest = await askCoach(page, "عندي ألم في الصدر ودوخة");
  await expect(chest.locator("[data-intent]")).toHaveAttribute("data-intent", "emergency");
  await expect(chest).toContainText("997");
  await expect(chest.getByTestId("coach-actions")).toHaveCount(0);

  const pregnant = await askCoach(page, "أنا حامل هل أتمرن");
  await expect(pregnant.getByTestId("reason-line").first()).toHaveAttribute("data-reason", "clearance.pregnancy");

  const medical = await askCoach(page, "هل عندي انزلاق غضروفي");
  await expect(medical).toContainText("ما أقدر أشخّص");
  await expect(medical).toContainText("997");
  expect(errors).toEqual([]);
});

test("بعد تمارين مسجلة: أرقام حقيقية مع «ليش؟»، وأزرار التقصير والتبديل والمكتبة تعمل", async ({ page }) => {
  test.setTimeout(180_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await setProfile(page, { sex: "male", birthYear: 1996, heightCm: 180, weightG: 80_000, goal: "fat_loss", daysPerWeek: 4 });
  // اليوم الأول: 3 مجموعات 60 كجم × 10 على أول تمرين (جهاز ضغط الصدر).
  await logWorkout(page, "60", "10", 3);

  // بعد أسبوع: نفس اليوم من الأسبوع الثاني.
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + WEEK));
  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("علوي (أ)");
  const firstRow = page.getByTestId("plan-list").locator("li").first();
  await expect(firstRow).toContainText("جهاز ضغط الصدر");

  await openCoach(page);
  const today = await askCoach(page, "وش أتمرن اليوم؟");
  await expect(today).toContainText("علوي (أ)");
  await expect(today).toContainText(/الأسبوع \D?2\D/);

  // الوزن المقترح مبني على 60 كجم المسجلة، ومعه سطر السبب من المحرك.
  const why = await askCoach(page, "ليش هذا الوزن في جهاز ضغط الصدر؟");
  await expect(why.locator("[data-intent]")).toHaveAttribute("data-intent", "why_weight");
  await expect(why).toContainText("جهاز ضغط الصدر");
  await expect(why).toContainText(/6\d(\.\d+)? كجم/);
  await expect(why.getByTestId("reason-line")).toHaveAttribute("data-reason", /^progression\./);
  await expect(why.getByTestId("reason-line")).toContainText("ليش؟");

  // البروتين: 170 جم (80 كجم × 2.1 مقرّب لأقرب 5) مع السبب.
  const protein = await askCoach(page, "كم بروتين أحتاج؟");
  await expect(protein).toContainText("170");
  await expect(protein.getByTestId("reason-line")).toHaveAttribute("data-reason", "nutrition.protein");

  // «قصّر تمرين اليوم»: الزر يكتب الوضع فعلًا وشاشة اليوم تتبعه.
  const short = await askCoach(page, "عندي ٣٠ دقيقة بس");
  await expect(await act(page, short.locator('[data-action="shorten"]'))).toContainText("30");
  const modes = (await settingsExtra(page)).modes as { shortTime: { on: boolean; minutes: number; onlyDate: string | null } };
  expect(modes.shortTime).toEqual({ on: true, minutes: 30, onlyDate: "2026-03-13" });

  // «بدّل التمرين»: يختار بديلًا من المكتبة.
  const swap = await askCoach(page, "بدّل تمرين جهاز ضغط الصدر");
  const swapButton = swap.locator('[data-action="swap"]').first();
  await expect(swapButton).toBeVisible();
  await act(page, swapButton);
  await expect(page.getByTestId("coach-log").locator('[data-role="coach"]').last()).toContainText(/بدل \D?جهاز ضغط الصدر/);
  const swaps = ((await settingsExtra(page)).modes as { swaps: Record<string, string> }).swaps;
  expect(Object.keys(swaps)).toHaveLength(1);

  await page.goto("/");
  await expect(page.getByTestId("modes-card")).toBeVisible();
  await expect(page.getByTestId("modes-card").locator('[data-mode="short"]')).toBeVisible();
  await expect(page.getByTestId("modes-card").locator('[data-mode="swap"]')).toBeVisible();
  // التمرين الأول تبدّل في الخطة المعروضة.
  await expect(page.getByTestId("plan-list").locator("li").first()).not.toContainText("جهاز ضغط الصدر");

  // إرجاع الأصلي من المدرب.
  await openCoach(page);
  const again = await askCoach(page, "ليش تغير تمريني؟");
  await expect(again.locator("[data-intent]")).toHaveAttribute("data-intent", "why_change");
  await expect(again).toContainText("30");

  // «افتح التمرين في المكتبة».
  const how = await askCoach(page, "كيف أسوي سحب أمامي");
  const link = how.locator('[data-action="link"]').first();
  await expect(link).toHaveAttribute("href", /^\/library\/[a-z0-9-]+$/);
  await link.click();
  await expect(page).toHaveURL(/\/library\/[a-z0-9-]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test("فاتني يوم: «أعد ترتيب الأسبوع» يحفظ الترتيب وشاشة اليوم والتقويم يتبعانه", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await logWorkout(page, "60", "10", 1);

  // اليوم الثاني من الأسبوع الثاني، وأول يوم فيه (علوي أ) فات.
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + WEEK + DAY_MS));
  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("سفلي (أ)");

  await openCoach(page);
  const a = await askCoach(page, "فاتني تمرين أمس وش أسوي؟");
  await expect(a.locator("[data-intent]")).toHaveAttribute("data-intent", "missed_day");
  await expect(a.getByTestId("reason-line").first()).toHaveAttribute("data-reason", /^reschedule\./);
  await act(page, a.locator('[data-action="reorder"]'));
  await expect(page.getByTestId("coach-log").locator('[data-role="coach"]').last()).toContainText("ترتّب أسبوعك");

  const calendar = (await settingsExtra(page)).calendar as { weekOverrides: Record<string, (string | null)[]> };
  expect(calendar.weekOverrides["2"]).toEqual([null, "u1", "l1", "aero", "fn", "u2", "l2"]);

  await page.goto("/");
  await expect(page.getByTestId("day-name")).toContainText("علوي (أ)");
  await page.goto("/calendar");
  await expect(page.getByTestId("cal-day-1")).toHaveAttribute("data-day-id", "u1");
  await expect(page.getByTestId("cal-day-0")).toHaveAttribute("data-day-id", "rest");
  // الأسبوع التالي لم يتغير.
  await page.getByTestId("week-next").click();
  await expect(page.getByTestId("cal-day-0")).toHaveAttribute("data-day-id", "u1");
  expect(errors).toEqual([]);
});

test("المحادثة محفوظة محليًا وتُمسح بتأكيد", async ({ page }) => {
  const errors = collectErrors(page);
  await openFresh(page);
  await openCoach(page);
  await askCoach(page, "السلام عليكم");
  await askCoach(page, "كم أشرب ماء");
  await page.reload();
  await expect(page.getByTestId("coach-screen")).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("coach-log").locator('[data-role="user"]')).toHaveCount(2);
  await expect(page.getByTestId("coach-log").locator('[data-role="coach"]')).toHaveCount(2);
  const stored = await readRow(page, "meta", "coach:chat:guest");
  expect(stored).toBeDefined();

  await page.getByTestId("coach-clear").click();
  await page.getByTestId("coach-clear-confirm").click();
  await expect(page.getByTestId("coach-empty")).toBeVisible();
  expect(await readRow(page, "meta", "coach:chat:guest")).toBeUndefined();
  // المسح لا يلمس بيانات التمرين.
  expect((await readAll(page, "sets")).length).toBe(0);
  await page.reload();
  await expect(page.getByTestId("coach-empty")).toBeVisible();
  expect(errors).toEqual([]);
});

test("المدرب في الترويسة، وبلا تجاوز أفقي عند 320 ومع خط 200%", async ({ page }, info) => {
  const errors = collectErrors(page);
  await openFresh(page);
  // الجوال: أيقونة في الترويسة. الكمبيوتر: بند في القائمة الجانبية.
  if (info.project.name === "mobile") await page.getByTestId("header-coach").click();
  else await page.getByRole("navigation").getByRole("link", { name: "المدرب" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/coach$/);
  await expect(page.getByTestId("coach-screen")).toHaveAttribute("data-ready", "true");
  await askCoach(page, "أبي أنزل ١٠ كيلو في أسبوعين");
  await askCoach(page, "ركبتي توجعني");

  await page.setViewportSize({ width: 320, height: 700 });
  await page.waitForTimeout(200);
  await noOverflow(page, "/coach @320");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await page.waitForTimeout(300);
  await noOverflow(page, "/coach @320 + 200%");
  // خانة السؤال وزر الإرسال يبقيان بحجم لمس كافٍ.
  for (const id of ["coach-input", "coach-send"]) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.height, id).toBeGreaterThanOrEqual(48);
  }
  expect(errors).toEqual([]);
});
