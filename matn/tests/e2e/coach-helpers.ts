import { expect, type Locator, type Page } from "@playwright/test";
import { putRows, readRow, syncMeta } from "./helpers";
import { readAll, typeField } from "./workout-helpers";

/** لا تجاوز أفقي للصفحة. */
export async function noOverflow(page: Page, label: string): Promise<void> {
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(size.scroll, `تجاوز أفقي: ${label}`).toBeLessThanOrEqual(size.client);
}

export interface ProfilePatch {
  sex?: "male" | "female";
  birthYear?: number;
  heightCm?: number;
  weightG?: number;
  goal?: string;
  experience?: string;
  daysPerWeek?: number;
  womensHealth?: string;
}

/**
 * يكتب بيانات الإعداد الأولي (الجنس، سنة الميلاد، الطول، الوزن، الهدف) في سجل الإعدادات المحلي مباشرة،
 * كما تكتبها شاشة الأسئلة. الكتابة خارج Dexie فلا تُلاحَظ حيًّا: يلزم تحميل الصفحة بعدها.
 */
export async function setProfile(page: Page, patch: ProfilePatch, extra: Record<string, unknown> = {}): Promise<void> {
  const current = await readRow(page, "settings", "guest");
  const base = current ?? {
    ...syncMeta("guest"),
    unit: "kg",
    locale: "ar",
    sex: null,
    digits: "latin",
    kgDisplayStep: 0.25,
    barWeightG: 20000,
    platesG: [25000, 20000, 15000, 10000, 5000, 2500, 1250],
    defaultGymId: null,
    extra: {},
  };
  const oldExtra = (base.extra ?? {}) as Record<string, unknown>;
  const oldProfile = (oldExtra.onboarding ?? {}) as Record<string, unknown>;
  const row = {
    ...base,
    sex: patch.sex ?? base.sex,
    extra: { ...oldExtra, ...extra, onboarding: { status: "done", step: "plan", name: "", homeExtras: [], injuries: [], doctorCleared: false, completedAt: "2026-03-01T10:00:00.000Z", ...oldProfile, ...patch } },
  };
  await putRows(page, "settings", [row]);
}

export async function settingsExtra(page: Page): Promise<Record<string, unknown>> {
  const row = await readRow(page, "settings", "guest");
  return ((row?.extra ?? {}) as Record<string, unknown>) ?? {};
}

export async function liveRows(page: Page, table: string): Promise<Record<string, unknown>[]> {
  return (await readAll(page, table)).filter((r) => r.deletedAt === null);
}

/** يسأل المدرب وينتظر جوابه الأخير. */
export async function askCoach(page: Page, question: string) {
  const log = page.getByTestId("coach-log");
  const before = await log.locator('[data-role="coach"]').count();
  await page.getByTestId("coach-input").fill(question);
  await page.getByTestId("coach-send").click();
  await expect(log.locator('[data-role="coach"]')).toHaveCount(before + 1);
  return log.locator('[data-role="coach"]').last();
}

export async function openCoach(page: Page): Promise<void> {
  await page.goto("/coach");
  await expect(page.getByTestId("coach-screen")).toHaveAttribute("data-ready", "true");
}

/** يسجّل تمرين اليوم عبر الواجهة الحقيقية: مجموعات على أول تمرين ثم إنهاء. الساعة تُضبط قبل النداء. */
export async function logWorkout(page: Page, weight: string, reps: string, sets: number): Promise<void> {
  await page.goto("/");
  await page.getByTestId("start-workout").click();
  await page.getByTestId("readiness-skip").click();
  await expect(page.getByTestId("prep")).toBeVisible();
  await page.getByTestId("prep-begin").click();
  await expect(page.getByTestId("workout")).toHaveAttribute("data-phase", "work");
  for (let i = 0; i < sets; i++) {
    await typeField(page, 0, weight);
    await typeField(page, 1, reps);
    await page.getByTestId("log-set").click();
    await page.getByTestId("rest-skip").click();
  }
  await page.getByTestId("menu-open").click();
  await page.getByTestId("menu-finish").click();
  await page.getByTestId("confirm-finish").click();
  await expect(page.getByTestId("summary")).toBeVisible();
}

/** زر إجراء في جواب المدرب: ننتظر رسالة التأكيد التي يضيفها قبل السؤال التالي. */
export async function act(page: Page, button: Locator): Promise<Locator> {
  const replies = page.getByTestId("coach-log").locator('[data-role="coach"]');
  const before = await replies.count();
  await button.click();
  await expect(replies).toHaveCount(before + 1);
  return replies.last();
}

/** خيارات SegmentedControl أزرار راديو مخفية بصريًا (sr-only) داخل تسمية: نختارها كما تفعل لوحة المفاتيح. */
export async function pick(radio: Locator): Promise<void> {
  await radio.evaluate((el) => (el as HTMLInputElement).click());
}
