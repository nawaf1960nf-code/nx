// تسلسلات إطارات للحركة (PNG مرقمة لكل «هوك»): node docs/screens/redesign/motion.mjs <baseUrl> [filter]
// الحركات تُبطَّأ عبر CDP (Animation.setPlaybackRate) حتى تلتقط الإطارات مراحلها؛ منطق التطبيق ومؤقتاته بسرعتها الحقيقية.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const base = process.argv[2] ?? "http://localhost:3290";
const filter = process.argv[3] ?? "";
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "motion");
mkdirSync(out, { recursive: true });
const DAY_ONE = new Date("2026-03-06T17:00:00");
const WEEK = 7 * 86_400_000;

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const newContext = async (skipOnboarding) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: "dark", locale: "ar-SA" });
  await context.addInitScript((skip) => {
    localStorage.setItem("matn-theme", "dark");
    localStorage.setItem("matn-install-dismissed", "1");
    if (skip) localStorage.setItem("matn-onboarding-skip", "1");
  }, skipOnboarding);
  return context;
};

async function session(skipOnboarding) {
  const context = await newContext(skipOnboarding);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Animation.enable");
  const rate = (playbackRate) => cdp.send("Animation.setPlaybackRate", { playbackRate });
  const tid = (id) => page.getByTestId(id).filter({ visible: true });
  const frames = async (name, count, gapMs = 150) => {
    if (filter && !name.includes(filter)) return;
    for (let i = 1; i <= count; i++) {
      await page.screenshot({ path: path.join(out, `${name}-${String(i).padStart(2, "0")}.png`) });
      if (i < count) await page.waitForTimeout(gapMs);
    }
    console.log("saved", name, count);
  };
  const typeField = async (index, value) => {
    const input = page.locator('[data-testid^="entry-"]').filter({ visible: true }).first().locator("input").nth(index);
    await input.fill(value);
    await input.blur();
  };
  return { context, page, rate, tid, frames, typeField };
}

{
  const { context, page, rate, tid, frames, typeField } = await session(true);
  await page.clock.install({ time: DAY_ONE });
  await page.goto(base + "/");
  await tid("start-program").click();
  await tid("today").waitFor();
  // جلسة سابقة حتى يكون للأسبوع التالي رقم قياسي حقيقي.
  await tid("start-workout").click();
  await tid("readiness-skip").click();
  await tid("prep-begin").click();
  for (let i = 0; i < 2; i++) {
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
  await page.clock.setSystemTime(new Date(DAY_ONE.getTime() + WEEK));

  // 1) اليوم: الدخول الأول (الأقراص تنزلق على البار، المسرح، الأرقام، الزر).
  await rate(0.3);
  await page.goto(base + "/");
  await tid("today").waitFor();
  await frames("01-today-enter", 7, 120);

  // 2) شريط التنقل: المؤشر ينزلق + انتقال الصفحة + دخول قائمة المكتبة.
  await page.waitForTimeout(1200);
  await page.locator('nav a[href="/library"]').filter({ visible: true }).click();
  await frames("02-nav-to-library", 7, 150);
  await tid("library-list").waitFor();
  await page.waitForTimeout(1500);

  // 3) المكتبة: الصورة عنصر مشترك مع صفحة التمرين.
  await tid("exercise-row").first().click();
  await frames("03-library-shared-element", 7, 150);
  await page.waitForTimeout(1200);

  // 4) النافذة السفلية (أسئلة الجاهزية) تصعد بنابض.
  await rate(1);
  await page.goto(base + "/");
  await tid("today").waitFor();
  await page.waitForTimeout(1300);
  await rate(0.3);
  await tid("start-workout").click();
  await frames("04-sheet-open", 6, 150);
  await rate(1);
  await tid("readiness-skip").click();
  await tid("prep-begin").click();
  await tid("log-set").waitFor();
  await typeField(0, "85");
  await typeField(1, "8");
  await page.waitForTimeout(500);

  // 5) عدّاد الوزن: الأرقام تتدحرج.
  await rate(0.25);
  const plus = page.locator('[data-testid^="entry-"]').filter({ visible: true }).first().locator("input").first().locator('xpath=ancestor::div[@dir="ltr"][1]/button[last()]');
  await plus.click();
  await frames("05-stepper-roll", 5, 120);
  await page.waitForTimeout(800);

  // 6) «تم»: الحفظ فوري، ثم علامة الصح تُرسم، النبضة، والشريحة تطير لصف المجموعات، ويظهر مؤقت الراحة.
  await rate(0.3);
  await tid("log-set").click();
  await frames("06-log-set", 8, 110);
  await rate(1);
  await page.waitForTimeout(1200);

  // 7) مؤقت الراحة: يفرغ، آخر عشر ثوانٍ، ثم «يلا». الوقت يُقفز بساعة المتصفح (الباقي محسوب من طابع البداية).
  const left = async () => Number((await page.getByTestId("rest-remaining").textContent()).trim());
  await frames("07-rest-a-start", 1);
  await page.clock.fastForward((await left()) * 500);
  await page.waitForTimeout(400);
  await frames("07-rest-b-half", 1);
  await page.clock.fastForward(Math.max(0, (await left()) - 8) * 1000);
  await page.waitForTimeout(400);
  await frames("07-rest-c-last10", 1);
  await page.clock.fastForward(Math.max(0, (await left()) - 3) * 1000);
  await page.waitForTimeout(400);
  await frames("07-rest-d-last3", 1);
  await page.clock.fastForward(4000);
  await frames("07-rest-e-go", 3, 120);
  await tid("rest-skip").click();

  // 8) الملخص: انفجار الطباشير + ختم الوسام + الأرقام تعدّ.
  await tid("menu-open").click();
  await tid("menu-finish").click();
  await tid("confirm-finish").click();
  await tid("summary").waitFor();
  await frames("08-summary-celebration", 8, 130);

  // 9) الرسوم: الخط يُرسم والأشرطة تنمو.
  await rate(0.3);
  await page.goto(base + "/progress");
  await page.locator("#main h1").first().waitFor();
  await frames("09-progress-draw", 6, 200);
  await rate(1);
  await context.close();
}

{
  // 10) أسئلة البداية: الشاشة الأولى ثم الانتقال الاتجاهي للسؤال التالي.
  const { context, page, rate, tid, frames } = await session(false);
  await rate(0.3);
  await page.goto(base + "/onboarding");
  await tid("onboarding").waitFor();
  await frames("10-onboarding-first", 5, 150);
  await page.waitForTimeout(1500);
  await tid("sex-male").click();
  await frames("10-onboarding-next", 5, 150);
  await context.close();
}

await browser.close();
