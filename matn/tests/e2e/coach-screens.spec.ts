/**
 * صور الشاشات الجديدة (المرحلة 6) للمراجعة بالعين: جوال وكمبيوتر، داكن وفاتح، مع بيانات وبدونها.
 * لا تعمل ضمن الطقم العادي. التشغيل: SHOTS=1 PORT=3222 npx playwright test tests/e2e/coach-screens.spec.ts --trace off
 */
import { expect, test, type Page } from "@playwright/test";
import { askCoach, logWorkout, openCoach, pick, setProfile } from "./coach-helpers";
import { quiet } from "./helpers";
import { DAY_MS, DAY_ONE, chooseProgram } from "./workout-helpers";

test.skip(!process.env.SHOTS, "صور للمراجعة فقط");

const OUT = "docs/screens/phase6";
const WEEK = 7 * DAY_MS;

/** صورة الصفحة كاملة: نكبّر نافذة العرض لطول المحتوى حتى يبقى الشريط السفلي والعناصر اللاصقة في مكانها الحقيقي. */
async function shot(page: Page, name: string, project: string, theme: string): Promise<void> {
  await page.waitForTimeout(350);
  const size = page.viewportSize()!;
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  if (height > size.height) await page.setViewportSize({ width: size.width, height: Math.min(height, 6000) });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${OUT}/${name}-${project}-${theme}.png` });
  await page.setViewportSize(size);
}

for (const theme of ["dark", "light"] as const) {
  test(`صور ${theme}`, async ({ browser }, info) => {
    test.setTimeout(300_000);
    const mobile = info.project.name === "mobile";
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      deviceScaleFactor: mobile ? 2 : 1,
      colorScheme: theme,
      locale: "ar-SA",
      baseURL: info.project.use.baseURL,
      hasTouch: mobile,
      isMobile: mobile,
    });
    const page = await context.newPage();
    await page.addInitScript((t) => window.localStorage.setItem("matn-theme", t), theme);
    await quiet(page);
    await page.clock.install({ time: DAY_ONE });
    const p = info.project.name;

    // فارغة: ضيف جديد بلا برنامج ولا بيانات.
    await openCoach(page);
    await shot(page, "coach-empty", p, theme);
    await page.goto("/calendar");
    await expect(page.getByTestId("calendar-screen")).toBeVisible();
    await shot(page, "calendar-empty", p, theme);
    await page.goto("/nutrition");
    await expect(page.getByTestId("nutrition-missing")).toBeVisible();
    await shot(page, "nutrition-empty", p, theme);
    await page.goto("/coach/level");
    await expect(page.getByTestId("level-screen")).toBeVisible();
    await shot(page, "level-empty", p, theme);
    await page.goto("/coach/modes");
    await expect(page.getByTestId("modes-screen")).toBeVisible();
    await shot(page, "modes-empty", p, theme);

    // مع بيانات: برنامج، تمرينان مسجلان، ملف، تغذية، أوضاع.
    await page.goto("/");
    await chooseProgram(page);
    await setProfile(page, { sex: "male", birthYear: 1996, heightCm: 180, weightG: 80_000, goal: "fat_loss", experience: "intermediate", daysPerWeek: 4 });
    await logWorkout(page, "60", "10", 3);
    await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + DAY_MS));
    await logWorkout(page, "40", "10", 2);
    await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + WEEK));

    await page.goto("/");
    await expect(page.getByTestId("today")).toBeVisible();
    await shot(page, "today-data", p, theme);

    await openCoach(page);
    await askCoach(page, "وش أتمرن اليوم؟");
    await askCoach(page, "ليش هذا الوزن؟");
    await askCoach(page, "كم بروتين أحتاج؟");
    await askCoach(page, "عندي ٣٠ دقيقة بس");
    await shot(page, "coach-data", p, theme);
    await page.getByTestId("coach-clear").click();
    await page.getByTestId("coach-clear-confirm").click();
    await expect(page.getByTestId("coach-empty")).toBeVisible();
    await askCoach(page, "أبي كورس ستيرويد");
    await askCoach(page, "أبي رجيم ٨٠٠ سعرة");
    await askCoach(page, "وش لون السماء");
    await shot(page, "coach-safety", p, theme);

    await page.goto("/calendar");
    await expect(page.getByTestId("calendar-body")).toBeVisible();
    await shot(page, "calendar-week", p, theme);
    await pick(page.getByRole("radio", { name: "شهر" }));
    await expect(page.getByTestId("month-grid")).toBeVisible();
    await shot(page, "calendar-month", p, theme);

    await page.goto("/nutrition");
    await expect(page.getByTestId("nutrition-screen")).toHaveAttribute("data-ready", "true");
    await page.getByTestId("add-protein-30").click();
    await page.getByTestId("add-protein-20").click();
    await page.getByTestId("add-calories-500").click();
    await page.getByTestId("add-water-500").click();
    await page.getByTestId("add-water-250").click();
    await page.getByTestId("why-toggle").click();
    await shot(page, "nutrition-data", p, theme);

    await page.goto("/coach/modes");
    await expect(page.getByTestId("modes-screen")).toBeVisible();
    await page.getByTestId("mode-short").getByRole("switch").click();
    await page.getByTestId("mode-ramadan").getByRole("switch").click();
    await shot(page, "modes-data", p, theme);
    await page.goto("/");
    await expect(page.getByTestId("modes-card")).toBeVisible();
    await shot(page, "today-modes", p, theme);

    await page.goto("/coach/level");
    await page.getByTestId("level-input-pushups").fill("22");
    await page.getByTestId("level-input-plank").fill("75");
    await page.getByTestId("level-input-bw_squat").fill("35");
    await page.getByTestId("level-calc").click();
    await expect(page.getByTestId("level-result")).toBeVisible();
    await shot(page, "level-data", p, theme);
    await context.close();
  });
}
