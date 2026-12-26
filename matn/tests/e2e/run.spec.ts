import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { dbReady, quiet } from "./helpers";
import { allRows, checkNarrow, collectProblems, cspViolations, MASCULINE, shots } from "./phase8-stub/helpers";

/** الجري والكارديو (/run): تسجيل يدوي، وتيرة وسرعة، أرقام قياسية من سجلات حقيقية، مجموع أسبوعي، مؤقت حي بلفات، وحفظ 3 كم كاختبار. */

const SHOTS = path.resolve(__dirname, "../../docs/screens/phase8");
mkdirSync(SHOTS, { recursive: true });

async function logRun(page: Page, run: { km: string; h?: string; m: string; s?: string; hr?: string; rpe?: string }) {
  await page.getByTestId("run-log-open").click();
  await expect(page.getByTestId("run-form")).toBeVisible();
  await page.getByTestId("run-distance").fill(run.km);
  if (run.h) await page.getByTestId("run-hours").fill(run.h);
  await page.getByTestId("run-minutes").fill(run.m);
  await page.getByTestId("run-seconds").fill(run.s ?? "0");
  if (run.hr) await page.getByTestId("run-hr").fill(run.hr);
  if (run.rpe) await page.getByTestId("run-rpe").fill(run.rpe);
}

test("تسجيل جري يدوي: وتيرة وسرعة محسوبة، رقم قياسي، مجموع الأسبوع، ثم حفظ 3 كم كاختبار", async ({ page }, info) => {
  test.setTimeout(120_000);
  const problems = collectProblems(page);
  await quiet(page);
  await page.goto("/run");
  await expect(page.getByTestId("run-screen")).toBeVisible();
  await dbReady(page);
  // حالة فارغة صادقة: لا أرقام قياسية ولا مجاميع قبل أي تسجيل.
  await expect(page.getByTestId("run-bests")).toHaveCount(0);
  await expect(page.getByTestId("run-weeks")).toHaveCount(0);
  // تحديد الموقع ممنوع بسياسة الموقع (Permissions-Policy)، فخيار GPS لا يظهر أصلًا.
  await expect(page.getByTestId("run-gps-option")).toHaveCount(0);

  // 3 كم في 15:00 → 5:00 د/كم، 12 كم/س (حساب يدوي: 900 ث ÷ 3 = 300 ث؛ 3 ÷ 0.25 س = 12).
  await logRun(page, { km: "3", m: "15", hr: "150", rpe: "7" });
  await expect(page.getByTestId("run-preview-pace")).toContainText("5:00");
  await expect(page.getByTestId("run-preview-speed")).toContainText("12");
  await page.getByTestId("run-save").click();

  const entry = page.getByTestId("run-entry").first();
  await expect(entry).toHaveAttribute("data-meters", "3000");
  await expect(entry).toHaveAttribute("data-seconds", "900");
  await expect(entry.getByTestId("run-entry-time")).toHaveText("15:00");
  await expect(entry.getByTestId("run-entry-pace")).toContainText("5:00");
  await expect(entry.getByTestId("run-entry-speed")).toContainText("12");
  await expect(entry.getByTestId("run-entry-pb")).toHaveCount(1);
  await expect(page.getByTestId("run-pb-3000")).toHaveAttribute("data-seconds", "900");
  // لا رقم لمسافة لم تُجرَ فعلًا (لا تقدير من متوسط الوتيرة).
  await expect(page.getByTestId("run-pb-1000")).toHaveAttribute("data-seconds", "");
  await expect(page.getByTestId("run-pb-5000")).toHaveAttribute("data-seconds", "");
  await expect(page.getByTestId("run-week").first()).toHaveAttribute("data-meters", "3000");

  // جري أسرع لنفس المسافة يكسر الرقم؛ جري أبطأ لا يغيّره.
  await logRun(page, { km: "3", m: "14", s: "30" });
  await page.getByTestId("run-save").click();
  await expect(page.getByTestId("run-pb-3000")).toHaveAttribute("data-seconds", "870");
  await logRun(page, { km: "5", m: "27" });
  await page.getByTestId("run-save").click();
  await expect(page.getByTestId("run-pb-5000")).toHaveAttribute("data-seconds", "1620");
  await expect(page.getByTestId("run-pb-3000")).toHaveAttribute("data-seconds", "870");
  await expect(page.getByTestId("run-entry")).toHaveCount(3);
  await expect(page.getByTestId("run-week").first()).toHaveAttribute("data-meters", "11000");

  // التخزين عبر lib/db بالأنواع الموجودة: جلسة منتهية + مجموعة مسافة + سجل نبض/جهد، وكلها في الصندوق الصادر.
  const sessions = await allRows(page, "sessions");
  const sets = await allRows(page, "sets");
  expect(sessions.filter((s) => s.status === "done")).toHaveLength(3);
  expect(sets.map((s) => [s.loadType, s.distanceM, s.durationSec]).sort()).toEqual([["distance", 3000, 870], ["distance", 3000, 900], ["distance", 5000, 1620]].sort());
  const outbox = await allRows(page, "outbox");
  for (const s of sets) expect(outbox.some((o) => o.key === `sets:${s.id}`), "set queued for upload").toBe(true);
  const logs = (await allRows(page, "fitnessTests")).filter((f) => f.testId === "cardio_log");
  expect(logs.some((f) => JSON.stringify(f).includes("150"))).toBe(true);

  // حفظ جري 3 كم (870 ث) كنتيجة اختبار الجري: يظهر في صفحة الاختبارات بنفس القيمة.
  const fastest = page.locator('[data-testid="run-entry"][data-seconds="870"]');
  await fastest.getByTestId("run-save-test").click();
  await expect(fastest.getByTestId("run-entry-test-saved")).toBeVisible();
  await expect(fastest.getByTestId("run-save-test")).toHaveCount(0);
  const tests = (await allRows(page, "fitnessTests")).filter((f) => f.testId === "run_3km" && !f.deletedAt);
  expect(tests).toHaveLength(1);
  expect(JSON.stringify(tests[0])).toContain("870");
  // جري 5 كم ليس اختبار 3 كم: لا زر له.
  await expect(page.locator('[data-testid="run-entry"][data-meters="5000"]').getByTestId("run-save-test")).toHaveCount(0);

  await shots(page, SHOTS, "run", info.project.name);
  await checkNarrow(page, "/run");

  await page.goto("/progress/tests");
  await expect(page.getByTestId("progress-tests")).toBeVisible();
  await expect(page.locator('[data-testid="test-result"][data-value="870"]')).toHaveCount(1);

  // حذف جلسة جري: ناعم وله تراجع.
  await page.goto("/run");
  const slow = page.locator('[data-testid="run-entry"][data-seconds="900"]');
  await slow.getByTestId("run-entry-delete").click();
  await expect(page.getByTestId("run-entry")).toHaveCount(2);
  const deleted = (await allRows(page, "sessions")).filter((s) => s.deletedAt);
  expect(deleted).toHaveLength(1);
  await page.getByRole("button", { name: "تراجع" }).click();
  await expect(page.getByTestId("run-entry")).toHaveCount(3);

  expect(await cspViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
});

// ساعة الاختبار تمشي مع الوقت الحقيقي، فتحت ضغط الجهاز قد تزيد ثانية وتخالف الأرقام المضبوطة.
// إيقاف الساعة يمنع الصفحة من الإقلاع بعد إعادة التحميل، فالحل إعادة المحاولة لهذا الاختبار وحده.
test.describe("المؤقت الحي", () => {
test.describe.configure({ retries: 2 });
test("المؤقت الحي بلفات: يبقى بعد إعادة التحميل، واللفات تعطي رقم 1 كم حقيقيًا", async ({ page }) => {
  test.setTimeout(90_000);
  const problems = collectProblems(page);
  await quiet(page);
  await page.clock.install({ time: new Date("2026-12-20T07:00:00") });
  await page.goto("/run");
  await dbReady(page);
  await page.getByTestId("run-live-lap-length").fill("500");
  await page.getByTestId("run-live-start").click();
  await expect(page.getByTestId("run-live")).toBeVisible();
  await page.clock.fastForward(150_000); // 2:30
  await page.getByTestId("run-live-lap").click();
  await page.clock.fastForward(140_000); // 2:20
  await page.getByTestId("run-live-lap").click();
  await expect(page.getByTestId("run-live-clock")).toHaveText("4:50");

  // إعادة تحميل وسط الجري: المؤقت مبني على وقت البداية المحفوظ، فلا يضيع ولا يتوقف.
  await page.reload();
  await expect(page.getByTestId("run-live")).toBeVisible();
  await page.clock.fastForward(10_000);
  await expect(page.getByTestId("run-live-clock")).toHaveText("5:00");

  // إيقاف مؤقت: الوقت لا يتقدم.
  await page.getByTestId("run-live-toggle").click();
  await page.clock.fastForward(60_000);
  await expect(page.getByTestId("run-live-clock")).toHaveText("5:00");
  await page.getByTestId("run-live-finish").click();

    await expect(page.getByTestId("run-final-time")).toHaveText("5:00");
  // آخر 10 ثوانٍ بعد اللفة الثانية مسافتها غير معروفة، فالمسافة لا تُملأ تلقائيًا (لا تخمين): تُكتب يدويًا.
  await expect(page.getByTestId("run-distance")).toHaveValue("");
  await page.getByTestId("run-distance").fill("1.02");
  await page.getByTestId("run-save").click();
  const entry = page.getByTestId("run-entry").first();
  await expect(entry).toHaveAttribute("data-seconds", "300");
  await expect(entry).toHaveAttribute("data-meters", "1020");
  await expect(page.getByTestId("run-live-setup")).toBeVisible();
  // رقم 1 كم = اللفتان المقيستان (2:30 + 2:20 = 290 ث)، لا متوسط الجلسة.
  await expect(page.getByTestId("run-pb-1000")).toHaveAttribute("data-seconds", "290");
  expect(problems).toEqual([]);
});
});

test("صيغة المؤنث والوحدة الإمبراطورية في /run", async ({ page }) => {
  await quiet(page);
  await page.addInitScript(() => window.localStorage.setItem("matn-voice", "ar-f"));
  await page.goto("/settings");
  await dbReady(page);
  await page.getByRole("radio", { name: /رطل/ }).dispatchEvent("click");
  await expect(page.getByRole("radio", { name: /رطل/ })).toBeChecked();
  // الدخول من الإعدادات (رابط حقيقي، لا زر ميت).
  await page.getByTestId("settings-run").click();
  await expect(page.getByTestId("run-screen")).toBeVisible();
  // 3.1 ميل في 31:00 → 10:00 د/ميل، 6 ميل/س.
  await logRun(page, { km: "3.1", m: "31" });
  await expect(page.getByTestId("run-preview-pace")).toContainText("10:00");
  await expect(page.getByTestId("run-preview-speed")).toContainText("6");
  await page.getByTestId("run-save").click();
  await expect(page.getByTestId("run-entry").first()).toHaveAttribute("data-meters", "4989");
  await expect(page.locator("main")).not.toContainText(MASCULINE);
  await page.getByTestId("run-log-open").click();
  await expect(page.getByRole("dialog")).not.toContainText(MASCULINE);
});
