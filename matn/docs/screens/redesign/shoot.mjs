// يصوّر كل الشاشات الرئيسية (جوال 390×844 @2x وكمبيوتر 1440×900، داكن وفاتح) على خادم يعمل مسبقًا.
// التشغيل: node docs/screens/redesign/shoot.mjs <baseUrl> <before|after> [filter]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const base = process.argv[2] ?? "http://localhost:3290";
const stage = process.argv[3] ?? "after";
const filter = process.argv[4] ?? "";
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), stage);
mkdirSync(out, { recursive: true });

const DAY_ONE = new Date("2026-03-06T17:00:00");
const DAY_MS = 86_400_000;
const at = (days) => new Date(DAY_ONE.getTime() + days * DAY_MS);

const DEVICES = [
  { name: "mobile", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { name: "desktop", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
];
const THEMES = ["dark", "light"];
const ROUTES = [
  ["program", "/program"],
  ["body", "/body"],
  ["library", "/library"],
  ["progress", "/progress"],
  ["progress-exercise", "/progress/exercise"],
  ["progress-body", "/progress/body"],
  ["progress-tests", "/progress/tests"],
  ["progress-report", "/progress/report"],
  ["history", "/history"],
  ["coach", "/coach"],
  ["coach-modes", "/coach/modes"],
  ["coach-level", "/coach/level"],
  ["calendar", "/calendar"],
  ["nutrition", "/nutrition"],
  ["run", "/run"],
  ["settings", "/settings"],
  ["settings-data", "/settings/data"],
  ["credits", "/credits"],
  ["login", "/login"],
  ["signup", "/signup"],
  ["account", "/account"],
  ["partner", "/partner"],
  ["trainer", "/trainer"],
  ["privacy", "/privacy"],
  ["admin", "/admin"],
];

const problems = [];
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

for (const device of DEVICES) {
  for (const theme of THEMES) {
    const tag = `${device.name}-${theme}`;
    if (filter && !tag.includes(filter) && !filter.startsWith("@")) continue;
    const only = filter.startsWith("@") ? filter.slice(1) : "";
    const newContext = async (skipOnboarding) => {
      const context = await browser.newContext({
        viewport: device.viewport,
        deviceScaleFactor: device.deviceScaleFactor,
        isMobile: device.isMobile ?? false,
        hasTouch: device.hasTouch ?? false,
        colorScheme: theme,
        locale: "ar-SA",
      });
      await context.addInitScript(
        ([value, skip]) => {
          localStorage.setItem("matn-theme", value);
          localStorage.setItem("matn-install-dismissed", "1");
          if (skip) localStorage.setItem("matn-onboarding-skip", "1");
        },
        [theme, skipOnboarding],
      );
      return context;
    };
    const context = await newContext(true);
    const page = await context.newPage();
    page.on("console", (m) => {
      if (m.type() === "error") problems.push(`${tag}: [console] ${m.text()}`);
    });
    page.on("pageerror", (e) => problems.push(`${tag}: [pageerror] ${e.message}`));
    const tid = (id) => page.getByTestId(id).filter({ visible: true });
    const shot = async (name, opts = {}) => {
      if (only && !name.includes(only)) return;
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(opts.wait ?? 900);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 0) problems.push(`${name}-${tag}: horizontal overflow ${overflow}px`);
      await page.screenshot({ path: path.join(out, `${name}-${tag}.png`), fullPage: opts.full ?? false });
      console.log("saved", `${name}-${tag}.png`);
    };
    const typeField = async (index, value) => {
      const input = page.locator('[data-testid^="entry-"]').filter({ visible: true }).first().locator("input").nth(index);
      await input.fill(value);
      await input.blur();
    };
    const step = async (name, fn) => {
      try {
        await fn();
      } catch (error) {
        problems.push(`${name}-${tag}: ${String(error).split("\n")[0]}`);
      }
    };

    await page.clock.install({ time: DAY_ONE });
    await page.goto(base + "/");
    await tid("first-run").waitFor();
    await shot("first-run");
    await tid("start-program").click();
    await tid("today").waitFor();
    await shot("today-day1");

    // اليوم الأول: ثلاث مجموعات ثم إنهاء (يصير هناك سجل يُقارن به).
    await step("day1", async () => {
      await tid("start-workout").click();
      await tid("readiness-skip").click();
      await tid("prep-begin").click();
      for (let i = 0; i < 3; i++) {
        await typeField(0, "80");
        await typeField(1, "7");
        await tid("log-set").click();
        await tid("rest-skip").click();
        await page.waitForTimeout(1300);
      }
      await tid("menu-open").click();
      await tid("menu-finish").click();
      await tid("confirm-finish").click();
      await tid("summary").waitFor();
    });

    // بعد أسبوع: نفس اليوم بوزن أعلى (رقم قياسي).
    await page.clock.setSystemTime(at(7));
    await page.goto(base + "/");
    await tid("today").waitFor();
    await shot("today");
    await shot("today-full", { full: true, wait: 200 });
    await step("workout", async () => {
      await tid("start-workout").click();
      await tid("readiness-skip").waitFor();
      await shot("readiness-sheet");
      await tid("readiness-skip").click();
      await tid("prep").waitFor();
      await shot("workout-prep");
      await tid("prep-begin").click();
      await tid("log-set").waitFor();
      await shot("workout-set");
      await typeField(0, "85");
      await typeField(1, "8");
      await tid("log-set").click();
      await tid("rest-timer").waitFor();
      await shot("workout-rest", { wait: 1500 });
      await tid("rest-skip").click();
      await page.waitForTimeout(1300);
      await typeField(0, "85");
      await typeField(1, "8");
      await tid("log-set").click();
      await tid("rest-skip").click();
      await tid("steps-open").click();
      await shot("workout-steps-sheet");
      await page.keyboard.press("Escape");
      await tid("menu-open").click();
      await shot("workout-menu-sheet");
      await tid("menu-finish").click();
      await tid("confirm-finish").click();
      await tid("summary").waitFor();
      await shot("summary", { wait: 2600 });
      await shot("summary-full", { full: true, wait: 200 });
    });
    await step("history-session", async () => {
      await tid("summary-history").click();
      await page.waitForURL(/history\/session/);
      await shot("history-session");
    });

    for (const [name, url] of ROUTES) {
      await step(name, async () => {
        await page.goto(base + url);
        await page.waitForLoadState("networkidle").catch(() => {});
        await shot(name, { wait: 1200 });
      });
    }
    await step("library-detail", async () => {
      await page.goto(base + "/library");
      await page.locator('a[href^="/library/"]').filter({ visible: true }).first().click();
      await page.waitForURL(/library\/.+/);
      await shot("library-detail", { wait: 1200 });
    });
    await context.close();

    const fresh = await newContext(false);
    const page2 = await fresh.newPage();
    await page2.goto(base + "/onboarding");
    await page2.evaluate(() => document.fonts.ready);
    await page2.waitForTimeout(1200);
    if (!only || "onboarding".includes(only)) {
      await page2.screenshot({ path: path.join(out, `onboarding-${tag}.png`) });
      console.log("saved", `onboarding-${tag}.png`);
    }
    await fresh.close();
  }
}
await browser.close();
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(" -", p);
}
