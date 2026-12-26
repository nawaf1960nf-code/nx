import { expect, test, type Page } from "@playwright/test";
import { quiet } from "./helpers";
import { DAY_ONE, chooseProgram, collectErrors, openFresh, readAll, startSkippingReadiness, typeField, workSets } from "./workout-helpers";

/** زائر جديد فعلًا: بلا علامة تخطي أسئلة البداية. */
async function openNewVisitor(page: Page): Promise<void> {
  await quiet(page, { onboarding: true });
  await page.clock.install({ time: DAY_ONE });
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(tid(page, "onboarding")).toHaveAttribute("data-step", "sex");
}

/**
 * الصفحات السابقة تبقى في الصفحة مخفية (نكست يحفظ حالتها)، فكل بحث هنا عن الظاهر فقط.
 */
const tid = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
const sel = (page: Page, css: string) => page.locator(css).filter({ visible: true });

const step = (page: Page, id: string) => expect(tid(page, "onboarding")).toHaveAttribute("data-step", id);

async function fillAndNext(page: Page, field: string, value: string): Promise<void> {
  await tid(page, `field-${field}`).fill(value);
  await tid(page, "next").click();
}

async function skip(page: Page, ...steps: string[]): Promise<void> {
  for (const id of steps) {
    await step(page, id);
    await tid(page, "skip-question").click();
  }
}

async function settingsRow(page: Page): Promise<Record<string, unknown>> {
  const rows = await readAll(page, "settings");
  expect(rows).toHaveLength(1);
  return rows[0];
}

const profileOf = (row: Record<string, unknown>) => (row.extra as Record<string, Record<string, unknown>>).onboarding;

async function logOneSet(page: Page): Promise<void> {
  await startSkippingReadiness(page);
  await typeField(page, 0, "20");
  await typeField(page, 1, "10");
  await tid(page, "log-set").click();
  await expect(tid(page, "logged-set")).toHaveCount(1);
}

/** صيغ أمر مذكر لا يجوز أن تظهر لامرأة (المؤنث: اختاري، ابدئي، حددي، اكتبي، جاوبي، كمّلي، تخطّي، احفظي). */
const MASCULINE = /(^|\s)(اختر|ابدأ|حدد|اكتب|جاوب|كمّل|تخطَّ|احفظ|حاول|راجع|زد|خفف)(?=\s|$|[،.:])/;

async function expectFeminine(page: Page): Promise<void> {
  const text = await page.locator("body").innerText();
  expect(MASCULINE.exec(text)?.[0], text.slice(0, 400)).toBeUndefined();
}

test("رجل جديد: يجاوب، يأخذ ترشيحًا، يبدأ البرنامج، ويسجّل مجموعة", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openNewVisitor(page);
  await expect(page.locator("[data-body-flat]")).toHaveCount(2);
  await expect(tid(page, "progress")).toContainText("1");

  await tid(page, "sex-male").click();
  await step(page, "name");
  await expect(tid(page, "question")).toHaveText("وش اسمك؟");
  await fillAndNext(page, "name", "سعد");
  // أرقام عربية مكتوبة.
  await fillAndNext(page, "age", "٢٨");
  await fillAndNext(page, "height", "١٧٥");
  await step(page, "weight");
  // وزن غير معقول يُرفض برسالة ولا ينتقل.
  await fillAndNext(page, "weight", "٥");
  await step(page, "weight");
  await expect(page.getByRole("main")).toContainText("30");
  await fillAndNext(page, "weight", "٨٠");
  await tid(page, "goal-muscle").click();
  await tid(page, "experience-intermediate").click();
  await tid(page, "days-4").click();

  // الإكمال لاحقًا: إعادة التحميل ترجع لنفس السؤال والإجابات محفوظة.
  await step(page, "minutes");
  await page.reload();
  await step(page, "minutes");
  await tid(page, "back").click();
  await expect(tid(page, "days-4")).toHaveAttribute("aria-pressed", "true");
  await tid(page, "days-4").click();

  await tid(page, "minutes-75").click();
  await tid(page, "place-gym").click();
  // رجل في النادي: لا سؤال معدات ولا سؤال حمل.
  await step(page, "injuries");
  await tid(page, "injury-none").click();
  await step(page, "result");

  await expect(tid(page, "result-title")).toContainText("سعد");
  const recommended = tid(page, "recommended").locator("[data-recommended]");
  await expect(recommended.first()).toHaveAttribute("data-testid", "program-matn-m-upper-lower-4");
  await expect(recommended.first()).toHaveAttribute("aria-pressed", "true");
  await expect(tid(page, "reason-matn-m-upper-lower-4")).toContainText("بناء عضل");
  // «يناسبني» لا يعرض برامج النساء ولا برامج البيت.
  await expect(sel(page, '[data-testid^="program-matn-f-"]')).toHaveCount(0);
  await expect(sel(page, '[data-testid*="-home-"]')).toHaveCount(0);

  await tid(page, "start-program").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(tid(page, "today")).toBeVisible();
  await expect(tid(page, "day-name")).toContainText("علوي أ");
  await expect(tid(page, "week-line")).toContainText("12");

  const row = await settingsRow(page);
  expect(row.sex).toBe("male");
  expect(profileOf(row)).toMatchObject({ status: "done", name: "سعد", birthYear: 1998, heightCm: 175, weightG: 80_000, goal: "muscle", experience: "intermediate", daysPerWeek: 4, sessionMinutes: 75, place: "gym", injuries: [] });
  const metrics = await readAll(page, "bodyMetrics");
  expect(metrics.map((m) => m.weightG)).toEqual([80_000]);

  await logOneSet(page);
  const sets = await workSets(page);
  expect(sets).toHaveLength(1);
  expect(sets[0]).toMatchObject({ exerciseId: "barbell-bench-press-medium-grip", weightG: 20_000, reps: 10 });
  expect(errors).toEqual([]);
});

test("امرأة جديدة: الصيغة تتحول للمؤنث فورًا، مجسم امرأة، برنامج نساء، ومجموعة مسجّلة", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openNewVisitor(page);
  await tid(page, "sex-female").click();
  await step(page, "name");
  // أول سؤال بعد الجنس بالمؤنث مباشرة.
  await expect(tid(page, "question")).toHaveText("وش اسمكِ؟");
  expect(await page.evaluate(() => localStorage.getItem("matn-voice"))).toBe("ar-f");
  await expectFeminine(page);
  await skip(page, "name");
  await step(page, "age");
  await expectFeminine(page);
  await skip(page, "age", "height", "weight");
  await step(page, "goal");
  await expectFeminine(page);
  await tid(page, "goal-fat_loss").click();
  await expect(tid(page, "experience-beginner")).toContainText("مبتدئة");
  await expectFeminine(page);
  await tid(page, "experience-beginner").click();
  await expect(tid(page, "question")).toContainText("تقدرين");
  await tid(page, "days-4").click();
  await skip(page, "minutes");
  await expectFeminine(page);
  await tid(page, "place-gym").click();
  await expectFeminine(page);
  await tid(page, "injury-none").click();
  // سؤال الحمل والولادة للنساء فقط، واختياري.
  await step(page, "health");
  await expect(tid(page, "skip-question")).toBeVisible();
  await tid(page, "health-none").click();
  await step(page, "result");
  await expectFeminine(page);

  const recommended = tid(page, "recommended").locator("[data-recommended]");
  await expect(recommended.first()).toHaveAttribute("data-testid", "program-matn-f-tone-4");
  await expect(sel(page, '[data-testid^="program-matn-m-"]')).toHaveCount(0);
  await expect(tid(page, "clearance-gate")).toHaveCount(0);
  await tid(page, "start-program").click();

  await expect(tid(page, "today")).toBeVisible();
  await expect(tid(page, "day-name")).toContainText("سفلي أ");
  await expectFeminine(page);

  // مجسم امرأة: الإعداد محفوظ ويظهر في شاشة الجسم والإعدادات.
  expect((await settingsRow(page)).sex).toBe("female");
  await page.goto("/settings");
  await expect(page.locator('[data-section="figure"]').getByRole("radio", { checked: true })).toHaveCount(1);
  await expect(page.locator('[data-section="figure"] label').filter({ has: page.locator("input:checked") })).toContainText("امرأة");
  await expectFeminine(page);

  await page.goto("/");
  await logOneSet(page);
  const sets = await workSets(page);
  expect(sets).toHaveLength(1);
  expect(sets[0].exerciseId).toBe("leg-press");
  expect(errors).toEqual([]);
});

test("حامل: لا برنامج قبل تأكيد موافقة الطبيب، في أسئلة البداية وفي شاشة اليوم", async ({ page }) => {
  const errors = collectErrors(page);
  await openNewVisitor(page);
  await tid(page, "sex-female").click();
  await skip(page, "name", "age", "height", "weight");
  await tid(page, "goal-general").click();
  await tid(page, "experience-advanced").click();
  await tid(page, "days-3").click();
  await skip(page, "minutes");
  await tid(page, "place-gym").click();
  await tid(page, "injury-none").click();
  await tid(page, "health-pregnant").click();
  await step(page, "result");

  const gate = tid(page, "clearance-gate");
  await expect(gate).toBeVisible();
  await expect(tid(page, "gate-reason")).toContainText("موافقة");
  await expect(gate).toContainText("لا يشخّص ولا يقدّم نصيحة طبية");
  await expect(tid(page, "program-list")).toHaveCount(0);
  await expect(tid(page, "start-program")).toHaveCount(0);
  await expect(tid(page, "gate-continue")).toBeDisabled();

  // «سأرجع لاحقًا»: شاشة اليوم تعرض المنع نفسه ولا تعرض برامج.
  await tid(page, "finish-later").click();
  await expect(tid(page, "first-run")).toBeVisible();
  await expect(tid(page, "clearance-gate")).toBeVisible();
  await expect(tid(page, "start-program")).toHaveCount(0);
  await page.goto("/program");
  await tid(page, "open-switcher").click();
  await expect(page.getByRole("dialog").getByTestId("clearance-gate")).toBeVisible();
  await expect(page.getByRole("dialog").getByTestId("start-program")).toHaveCount(0);

  // بعد التأكيد: برامج بمستوى مبتدئ فقط مهما كانت الخبرة المعلنة، مع تذكير بالموافقة.
  await page.goto("/");
  await tid(page, "clearance-gate").getByRole("switch").click();
  await tid(page, "gate-continue").click();
  await expect(tid(page, "cleared-note")).toContainText("موافقة");
  await expect(tid(page, "recommended").locator("[data-recommended]").first()).toHaveAttribute("data-testid", "program-matn-f-full-3");
  await expect(tid(page, "program-matn-f-glutes-4")).toHaveCount(0);
  expect(profileOf(await settingsRow(page))).toMatchObject({ womensHealth: "pregnant", doctorCleared: true });
  expect(errors).toEqual([]);
});

test("البيت بوزن الجسم: لا يُعرض إلا ما يناسب المعدات، و«ابنِ لي برنامج» يبني من المحرك", async ({ page }) => {
  const errors = collectErrors(page);
  await openNewVisitor(page);
  await tid(page, "sex-male").click();
  await skip(page, "name");
  // تحت 18: ملاحظة الإشراف وبرامج المبتدئ.
  await fillAndNext(page, "age", "16");
  await skip(page, "height", "weight");
  await tid(page, "goal-general").click();
  await tid(page, "experience-advanced").click();
  await tid(page, "days-3").click();
  await skip(page, "minutes");
  await tid(page, "place-home_bodyweight").click();
  // لا سؤال معدات لمن اختار وزن الجسم.
  await step(page, "injuries");
  await tid(page, "injury-knee").click();
  await tid(page, "next").click();
  await step(page, "result");

  await expect(tid(page, "minor-note")).toContainText("بإشراف شخص بالغ");
  const offered = await sel(page, '[data-testid^="program-matn-"], [data-testid="program-owner-16w"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(offered).toEqual(["program-matn-m-home-bw-3"]);
  await expect(tid(page, "untrained")).toContainText("الظهر");
  // الركبة: تبديلات معلنة.
  await expect(tid(page, "swaps")).toBeVisible();

  // كل البرامج تبقى متاحة للتصفح مع سبب عدم المناسبة.
  await page.getByText("كل البرامج", { exact: true }).click();
  await expect(sel(page, '[data-testid^="program-matn-"]')).toHaveCount(10);
  await expect(tid(page, "program-owner-16w")).toBeVisible();
  await expect(tid(page, "program-matn-m-ppl-6")).toContainText("يحتاج معدات مو عندك");

  await tid(page, "program-coach").click();
  await expect(tid(page, "coach-reasons")).toBeVisible();
  await expect(tid(page, "coach-reasons")).toContainText("ولم يراجعه مدرب بشري");
  await expect(tid(page, "coach-reasons")).toContainText("استبعدنا التمارين");
  await tid(page, "start-program").click();
  await expect(tid(page, "today")).toBeVisible();
  const programs = await readAll(page, "userPrograms");
  expect(programs).toHaveLength(1);
  const program = programs[0].program as { id: string; source: string; days: { blocks: { items: { exerciseId: string; name?: { ar: string } }[] }[] }[] };
  expect(program).toMatchObject({ id: "coach-onboarding", source: "coach" });
  expect(program.days).toHaveLength(3);
  for (const item of program.days.flatMap((d) => d.blocks.flatMap((b) => b.items))) expect(item.name?.ar).toBeTruthy();
  await logOneSetOrTimed(page);
  expect(errors).toEqual([]);
});

/** تمرين وزن الجسم قد يكون بالتكرارات فقط: نسجّل أول مجموعة بما يعرضه النموذج. */
async function logOneSetOrTimed(page: Page): Promise<void> {
  await startSkippingReadiness(page);
  await tid(page, "log-set").click();
  await expect(tid(page, "logged-set")).toHaveCount(1);
}

test("البيت بدمبل (امرأة بلا مطاط): سؤال المعدات يظهر، والبرنامج يُكيَّف ويُحفظ بنسخته", async ({ page }) => {
  const errors = collectErrors(page);
  await openNewVisitor(page);
  await tid(page, "sex-female").click();
  await skip(page, "name", "age", "height", "weight");
  await tid(page, "goal-general").click();
  await tid(page, "experience-unsure").click();
  await tid(page, "days-3").click();
  await skip(page, "minutes");
  await tid(page, "place-home_dumbbell").click();
  await step(page, "equipment");
  await tid(page, "equipment-bench").click();
  await tid(page, "next").click();
  await tid(page, "injury-none").click();
  await tid(page, "health-skip").click();
  await step(page, "result");

  await expect(tid(page, "recommended").locator("[data-recommended]").first()).toHaveAttribute("data-testid", "program-matn-f-home-db-4");
  const offered = await sel(page, '[data-testid^="program-matn-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(offered.sort()).toEqual(["program-matn-f-home-bw-3", "program-matn-f-home-db-4"]);
  await expect(tid(page, "swaps")).toContainText("معدات مو عندكِ");
  // 3 أيام: اليوم الاختياري مطفأ افتراضيًا.
  await expect(tid(page, "selected-program").getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(tid(page, "week-preview").locator("li").filter({ hasText: "لياقة" })).toHaveCount(0);
  await tid(page, "start-program").click();
  await expect(tid(page, "today")).toBeVisible();

  const programs = await readAll(page, "userPrograms");
  const program = programs[0].program as { id: string; days: { id: string; blocks: { items: { exerciseId: string }[] }[] }[] };
  expect(program.id).toBe("matn-f-home-db-4.custom");
  expect(program.days.map((d) => d.id)).toEqual(["a", "b", "c"]);
  const ids = program.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)));
  expect(ids).not.toContain("band-pull-apart");
  expect(ids).not.toContain("monster-walk");
  expect(errors).toEqual([]);
});

test("برنامج المالك ما زال متاحًا: بتخطي الأسئلة، ومن «كل البرامج» بعد الإجابة", async ({ page }) => {
  const errors = collectErrors(page);
  await openNewVisitor(page);
  // تخطي الأسئلة: قائمة البرامج وبرنامج المالك مختار كما كان.
  await tid(page, "skip-all").click();
  await expect(tid(page, "first-run")).toBeVisible();
  await expect(tid(page, "program-owner-16w")).toHaveAttribute("aria-pressed", "true");
  await expect(sel(page, '[data-testid^="program-matn-"]')).toHaveCount(10);
  // بلا إجابات: المدرب لا يبني، ويعرض رابط الأسئلة بدل زر لا يعمل.
  await expect(tid(page, "program-coach")).toHaveCount(0);
  await expect(tid(page, "go-onboarding")).toBeVisible();
  // إعادة التحميل لا ترجعه للأسئلة.
  await page.reload();
  await expect(tid(page, "first-run")).toBeVisible();

  await tid(page, "go-onboarding").click();
  await step(page, "sex");
  await tid(page, "sex-male").click();
  await skip(page, "name", "age", "height", "weight");
  await tid(page, "goal-lean").click();
  await tid(page, "experience-intermediate").click();
  await tid(page, "days-6").click();
  await skip(page, "minutes");
  await tid(page, "place-gym").click();
  await tid(page, "injury-none").click();
  await step(page, "result");
  await expect(tid(page, "program-owner-16w")).toBeVisible();
  await tid(page, "program-owner-16w").click();
  await tid(page, "start-program").click();
  await expect(tid(page, "today")).toBeVisible();
  await expect(tid(page, "day-name")).toContainText("علوي (أ)");
  await expect(tid(page, "week-line")).toContainText("16");
  const programs = await readAll(page, "userPrograms");
  expect((programs[0].program as { id: string }).id).toBe("owner-16w");
  expect(errors).toEqual([]);
});

test("إعادة الأسئلة من الإعدادات لا تمس سجل التمارين، وتغيير البرنامج يوقف القديم ولا يحذفه", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await openFresh(page);
  await chooseProgram(page);
  await startSkippingReadiness(page);
  await typeField(page, 0, "60");
  await typeField(page, 1, "8");
  await tid(page, "log-set").click();
  await expect(tid(page, "logged-set")).toHaveCount(1);
  const before = { sets: await workSets(page), sessions: await readAll(page, "sessions"), programs: await readAll(page, "userPrograms") };
  expect(before.sets).toHaveLength(1);

  await page.goto("/settings");
  await tid(page, "rerun-onboarding").click();
  await step(page, "sex");
  await tid(page, "sex-male").click();
  await skip(page, "name", "age", "height", "weight");
  await tid(page, "goal-general").click();
  await tid(page, "experience-beginner").click();
  await tid(page, "days-3").click();
  await skip(page, "minutes");
  await tid(page, "place-gym").click();
  await tid(page, "injury-none").click();
  await step(page, "result");

  // «احتفظ ببرنامجي الحالي»: لا شيء يتغير في السجلات.
  await expect(tid(page, "finish-later")).toContainText("احتفظ ببرنامجي الحالي");
  await tid(page, "finish-later").click();
  await expect(page).toHaveURL(/\/$/);
  expect(await workSets(page)).toEqual(before.sets);
  expect((await readAll(page, "sessions")).map((s) => s.id)).toEqual(before.sessions.map((s) => s.id));
  expect((await readAll(page, "userPrograms")).map((p) => [p.id, p.active])).toEqual(before.programs.map((p) => [p.id, p.active]));
  expect(profileOf(await settingsRow(page))).toMatchObject({ status: "done", goal: "general" });

  // إعادة ثانية بالإجابات محفوظة، ثم تغيير البرنامج من صفحة البرنامج.
  await page.goto("/settings");
  await tid(page, "rerun-onboarding").click();
  await expect(tid(page, "sex-male")).toHaveAttribute("aria-pressed", "true");
  await tid(page, "skip-all").click();
  await page.goto("/program");
  await tid(page, "open-switcher").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("program-matn-m-full-3")).toHaveAttribute("aria-pressed", "true");
  await dialog.getByTestId("start-program").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("جسم كامل للمبتدئ");

  const after = await readAll(page, "userPrograms");
  expect(after).toHaveLength(2);
  expect(after.filter((p) => p.active).map((p) => (p.program as { id: string }).id)).toEqual(["matn-m-full-3"]);
  expect(after.every((p) => p.deletedAt === null)).toBe(true);
  expect(await workSets(page)).toEqual(before.sets);
  expect((await readAll(page, "sessions")).map((s) => s.id)).toEqual(before.sessions.map((s) => s.id));
  expect(errors).toEqual([]);
});

test("الإنجليزية: من اختار الإنجليزية يبقى عليها بعد سؤال الجنس، والاتجاه يسار لليمين", async ({ page }) => {
  const errors = collectErrors(page);
  await openNewVisitor(page);
  await tid(page, "language").click();
  await expect(tid(page, "question")).toHaveText("Are you a man or a woman?");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await tid(page, "sex-female").click();
  await expect(tid(page, "question")).toHaveText("What is your name?");
  expect(await page.evaluate(() => localStorage.getItem("matn-voice"))).toBe("en");
  const row = await settingsRow(page);
  expect(row).toMatchObject({ sex: "female", locale: "en" });
  expect(errors).toEqual([]);
});

test("أسئلة البداية بلا تمرير أفقي عند 320 بكسل وعند تكبير الخط 200%", async ({ page }) => {
  await openNewVisitor(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const both = async (label: string) => {
    // 320 بكسل بالخط العادي.
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await overflow(), `${label} @320`).toBeLessThanOrEqual(0);
    // تكبير خط الجذر 200% على جوال عادي.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    expect(await overflow(), `${label} @390 200%`).toBeLessThanOrEqual(0);
    await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  };
  await both("sex");
  await tid(page, "sex-female").click();
  await both("name");
  await skip(page, "name");
  await both("age");
  await skip(page, "age", "height");
  await both("weight");
  await skip(page, "weight");
  await both("goal");
  await tid(page, "goal-lean").click();
  await both("experience");
  await tid(page, "experience-intermediate").click();
  await both("days");
  await tid(page, "days-4").click();
  await both("minutes");
  await skip(page, "minutes");
  await both("place");
  await tid(page, "place-home_dumbbell").click();
  await both("equipment");
  await tid(page, "next").click();
  await both("injuries");
  await tid(page, "injury-none").click();
  await both("health");
  await tid(page, "health-postpartum").click();
  await both("gate");
  await tid(page, "clearance-gate").getByRole("switch").click();
  await tid(page, "gate-continue").click();
  await expect(tid(page, "program-list")).toBeVisible();
  await both("result");
  await page.getByText("كل البرامج", { exact: true }).click();
  await both("result all");
  // أهداف اللمس: كل زر ظاهر في الشاشة لا يقل ارتفاعه عن 48 بكسل.
  await page.setViewportSize({ width: 320, height: 640 });
  const small = await page.locator("main button:visible").evaluateAll((els) => els.map((e) => ({ h: e.getBoundingClientRect().height, t: e.textContent?.slice(0, 30) })).filter((x) => x.h < 48));
  expect(small).toEqual([]);
});
