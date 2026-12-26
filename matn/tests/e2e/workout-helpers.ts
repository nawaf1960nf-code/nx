import { expect, type Page } from "@playwright/test";
import { quiet } from "./helpers";

/** جمعة ثابتة: اليوم الأول من البرنامج في الاختبارات. */
export const DAY_ONE = new Date("2026-03-06T17:00:00");
export const DAY_MS = 86_400_000;

/** يثبّت ساعة المتصفح (تمشي طبيعيًا، ونقفز بها عند الحاجة) ويفتح التطبيق كضيف جديد. */
export async function openFresh(page: Page, at: Date = DAY_ONE): Promise<void> {
  await quiet(page);
  await page.clock.install({ time: at });
  await page.goto("/");
}

/** يختار برنامج المالك ويبدأه من اليوم (أول يوم = يوم الساعة المثبتة). */
export async function chooseProgram(page: Page): Promise<void> {
  await expect(page.getByTestId("first-run")).toBeVisible();
  await page.getByTestId("start-program").click();
  await expect(page.getByTestId("today")).toBeVisible();
}

/** يبدأ تمرين اليوم متخطيًا أسئلة الجاهزية، ويتجاوز الإحماء. */
export async function startSkippingReadiness(page: Page): Promise<void> {
  await page.getByTestId("start-workout").click();
  await page.getByTestId("readiness-skip").click();
  await expect(page.getByTestId("prep")).toBeVisible();
  await page.getByTestId("prep-begin").click();
  await expect(page.getByTestId("workout")).toHaveAttribute("data-phase", "work");
}

/** يكتب قيمة في خانة رقمية داخل نموذج المجموعة الحالي (0 = الوزن، 1 = التكرارات). */
export async function typeField(page: Page, index: number, value: string): Promise<void> {
  const input = page.locator('[data-testid^="entry-"]').filter({ visible: true }).first().locator("input").nth(index);
  await input.fill(value);
  await input.blur();
}

export async function fieldValue(page: Page, index: number): Promise<string> {
  return page.locator('[data-testid^="entry-"]').filter({ visible: true }).first().locator("input").nth(index).inputValue();
}

export async function restRemaining(page: Page): Promise<number> {
  return Number((await page.getByTestId("rest-remaining").textContent())?.trim());
}

/** يقرأ كل صفوف جدول من قاعدة التطبيق المحلية مباشرة (IndexedDB «matn»). */
export async function readAll(page: Page, table: string): Promise<Record<string, unknown>[]> {
  return page.evaluate(async (table) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("matn");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction(table).objectStore(table).getAll();
      request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return rows;
  }, table);
}

/** مجموعات العمل غير المحذوفة مرتبة بوقت التسجيل. */
export async function workSets(page: Page): Promise<Record<string, unknown>[]> {
  const rows = await readAll(page, "sets");
  return rows.filter((r) => r.deletedAt === null).sort((a, b) => String(a.performedAt).localeCompare(String(b.performedAt)) || Number(a.setIndex) - Number(b.setIndex));
}

/** أخطاء الكونسول: يجب أن تبقى فارغة. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}
