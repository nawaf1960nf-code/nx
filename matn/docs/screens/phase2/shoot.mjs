// يصوّر شاشات المرحلة الثانية (اليوم، التمرين، البرنامج، السجل) بالجوال والكمبيوتر وبالوضعين.
// التشغيل: node docs/screens/phase2/shoot.mjs [baseUrl] [filter]   (خادم الإنتاج يعمل مسبقًا)
// البيانات تُدخل من الواجهة نفسها كما يفعل المستخدم؛ الساعة مثبتة حتى تتطابق الصور.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const base = process.argv[2] ?? "http://localhost:3204";
const filter = process.argv[3] ?? "";
const out = path.dirname(fileURLToPath(import.meta.url));

const DEVICES = [
  { name: "mobile", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { name: "desktop", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
];
const THEMES = ["dark", "light"];
const DAY_ONE = new Date("2026-03-06T17:00:00");
const DAY = 86_400_000;

const browser = await chromium.launch();
const problems = [];

for (const device of DEVICES) {
  for (const theme of THEMES) {
    const tag = `${device.name}-${theme}`;
    if (filter && !tag.includes(filter)) continue;
    const context = await browser.newContext({
      viewport: device.viewport,
      deviceScaleFactor: device.deviceScaleFactor,
      isMobile: device.isMobile ?? false,
      hasTouch: device.hasTouch ?? false,
      colorScheme: theme,
      locale: "ar-SA",
    });
    await context.addInitScript((value) => {
      localStorage.setItem("matn-theme", value);
      localStorage.setItem("matn-install-dismissed", "1");
    }, theme);
    const page = await context.newPage();
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") problems.push(`${tag}: ${m.type()}: ${m.text()}`);
    });
    page.on("pageerror", (e) => problems.push(`${tag}: pageerror: ${e.message}`));

    const id = (name) => page.getByTestId(name);
    const shot = async (name, options = {}) => {
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(out, `${name}-${tag}.png`), fullPage: options.fullPage ?? false });
    };
    const top = () => page.evaluate(() => window.scrollTo(0, 0));
    const field = async (index, value) => {
      const input = page.locator('[data-testid^="entry-"]').filter({ visible: true }).first().locator("input").nth(index);
      await input.fill(value);
      await input.blur();
    };
    const closeSheet = async () => {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(250);
    };
    const pick = async (index) => {
      await id("steps-open").click();
      await id(`step-pick-${index}`).click();
      await page.waitForTimeout(200);
    };
    const skipRest = async () => {
      if (await id("rest-skip").count()) await id("rest-skip").click();
    };
    const start = async () => {
      await id("start-workout").click();
      await id("readiness-skip").click();
      await id("prep").waitFor();
    };
    const finish = async () => {
      await id("menu-open").click();
      await id("menu-finish").click();
      if (await id("confirm-finish").count()) await id("confirm-finish").click();
      await id("summary").waitFor();
    };

    try {
      await page.clock.install({ time: DAY_ONE });
      await page.goto(base + "/");
      await id("first-run").waitFor();
      await shot("today-empty");
      await id("start-program").click();
      await id("today").waitFor();

      // جلسة أولى قصيرة: خط أساس للأرقام القياسية و«آخر مرة».
      await start();
      await id("prep-begin").click();
      for (const [w, r] of [["80", "8"], ["80", "8"], ["80", "7"]]) {
        await field(0, w);
        await field(1, r);
        await id("log-set").click();
        await id("rest-timer").waitFor();
        await skipRest();
      }
      await finish();

      // الأسبوع الثاني، نفس اليوم.
      await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 7 * DAY));
      await page.goto(base + "/");
      await id("today").waitFor();
      await shot("today-workout");
      await shot("today-workout-full", { fullPage: true });

      await id("start-workout").click();
      await id("readiness-question").waitFor();
      await shot("readiness-question");
      await id("sheet-sleep-1").click();
      await id("sheet-fatigue-2").click();
      await id("sheet-soreness-2").click();
      await page.getByRole("dialog").getByTestId("coach-verdict").waitFor();
      await shot("readiness-verdict");
      await page.getByRole("dialog").getByTestId("readiness-keep").click();
      await page.getByRole("dialog").getByTestId("readiness-start").click();
      await id("prep").waitFor();
      await shot("warmup-general", { fullPage: true });
      await id("prep-begin").click();

      await id("straight").waitFor();
      await top();
      await shot("exercise-strength");
      await shot("exercise-strength-full", { fullPage: true });
      await id("warmup-open").click();
      await id("warmup-sheet").waitFor();
      await shot("warmup-sets");
      await closeSheet();
      await id("swap-open").click();
      await id("swap-sheet").waitFor();
      await page.waitForTimeout(600);
      await shot("swap-sheet");
      await closeSheet();

      await field(0, "85");
      await field(1, "8");
      await id("log-set").click();
      await id("rest-timer").waitFor();
      await page.clock.fastForward(47_000);
      await top();
      await shot("rest-timer");
      await skipRest();
      // تعديل مجموعة: يترك سجل تعديل يظهر لاحقًا في السجل.
      await id("logged-set").first().click();
      await page.getByRole("dialog").locator("input").first().fill("87.5");
      await page.getByRole("dialog").locator("input").first().blur();
      await id("edit-save").click();
      await page.waitForTimeout(300);

      // جهاز مساعد (بديل البرنامج للسحب الأمامي).
      await pick(1);
      await id("swap-open").click();
      await id("swap-sheet").locator('[data-via="alternative"]').first().click();
      await page.waitForTimeout(300);
      await field(0, "30");
      await top();
      await shot("exercise-assisted");

      // سميث: حاسبة الصفائح.
      await pick(2);
      await field(0, "60");
      await id("plates-open").click();
      await id("plate-sheet").waitFor();
      await shot("plate-calculator");
      await closeSheet();

      // دمبل (بديل البرنامج للرفرفة الجانبية).
      await pick(4);
      await id("swap-open").click();
      await id("swap-sheet").locator('[data-via="alternative"]').first().click();
      await page.waitForTimeout(300);
      await field(0, "10");
      await top();
      await shot("exercise-dumbbell");

      await pick(5);
      await id("superset").waitFor();
      await field(0, "25");
      await id("log-set").click();
      await page.waitForTimeout(300);
      await top();
      await shot("superset");

      // حمل المزارع: وزن + مسافة.
      await pick(7);
      await field(0, "24");
      await top();
      await shot("exercise-distance");

      await finish();
      await page.waitForTimeout(1600);
      await top();
      await shot("summary-pr");
      await shot("summary-pr-full", { fullPage: true });

      await id("summary-history").click();
      await id("session-detail").waitFor();
      await shot("history-session");
      await id("history-set").first().click();
      await id("edit-history-list").waitFor();
      await shot("edit-set-history");
      await closeSheet();
      await page.goto(base + "/history");
      await id("history-list").waitFor();
      await shot("history");

      // اليوم التالي: سفلي (أ) وآخره فترات التزلج.
      await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 8 * DAY));
      await page.goto(base + "/");
      await start();
      await id("prep-begin").click();
      await id("steps-open").click();
      await id("steps-sheet").locator('[data-kind="interval"]').first().click();
      await id("interval-start").click();
      await page.clock.fastForward(10_000 + 120_000 + 17_000);
      await top();
      await shot("interval-timer");
      await id("interval-stop").click();
      await finish();

      // لياقة وظيفية: بند بالوقت ثم الدائرة.
      await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 10 * DAY));
      await page.goto(base + "/");
      await start();
      await id("prep-begin").click();
      await id("stopwatch-start").click();
      await page.clock.fastForward(134_000);
      await top();
      await shot("exercise-time");
      await id("stopwatch-stop").click();
      await id("log-set").click();
      await id("step-next").click();
      await id("circuit-start").click();
      await page.clock.fastForward(372_000);
      await id("circuit-finish-round").click();
      await id("round-time-0").waitFor();
      await id("circuit-next-round").click();
      await page.clock.fastForward(143_000);
      await top();
      await shot("circuit");
      await shot("circuit-full", { fullPage: true });
      await id("circuit-finish-round").click();
      await finish();

      // يوم الراحة (الخميس).
      await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + 13 * DAY));
      await page.goto(base + "/");
      await id("rest-day").waitFor();
      await shot("today-rest");

      await page.goto(base + "/program");
      await id("program").waitFor();
      await shot("program");
      await shot("program-full", { fullPage: true });
    } catch (error) {
      problems.push(`${tag}: FAILED ${String(error.message).split("\n").slice(0, 6).join(" | ")}`);
      await page.screenshot({ path: path.join(out, `zz-failed-${tag}.png`) }).catch(() => {});
    }
    await context.close();
    console.log(`done ${tag}`);
  }
}
await browser.close();
if (problems.length) {
  console.log("PROBLEMS:\n" + problems.join("\n"));
  process.exitCode = 1;
} else console.log("console clean");
