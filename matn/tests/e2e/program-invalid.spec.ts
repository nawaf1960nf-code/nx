import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { dbReady, putRows, quiet, readRow, syncMeta } from "./helpers";
import { checkNarrow, shots } from "./phase8-stub/helpers";

const SHOTS = path.resolve(__dirname, "../../docs/screens/audit2");
mkdirSync(SHOTS, { recursive: true });

/**
 * D-01 (المراجعة الأمنية الثانية): برنامج نشط مشوَّه وصل للجهاز بطريق غير الاستيراد (مزامنة من جهاز آخر، نسخة قديمة، عبث يدوي)
 * لا يُسقط الشاشات: القارئ يتجاهله، وإشعار صادق يقول ذلك ويتيح إيقافه. الاستيراد نفسه يرفض الملف (security-audit2/dataio.spec.ts).
 * يعمل على البناء الافتراضي بلا مفاتيح.
 */

const ID = "0d000000-0000-4000-8000-0000000000d1";
const BROKEN: Record<string, unknown>[] = [
  { id: "p", title: { ar: "برنامج", en: "Program" }, weeks: 4, phases: [], days: [{ id: "d1", name: { ar: "x", en: "x" }, blocks: "not-an-array" }], defaultWeek: ["d1", null, null, null, null, null, null], daysPerWeek: 1 },
  { id: "p2" },
];

for (const [i, program] of BROKEN.entries()) {
  test(`برنامج نشط مشوَّه (${i + 1}) لا يُسقط اليوم ولا البرنامج ولا التقدم ولا المدرب ولا التقويم، ويظهر إشعار يتيح إيقافه`, async ({ page }, info) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await quiet(page);
    await page.goto("/settings");
    await dbReady(page);
    await putRows(page, "userPrograms", [{ ...syncMeta(ID), program, active: true, startedOn: "2026-12-01", weekOrder: null }]);

    for (const path of ["/", "/program", "/progress", "/coach", "/calendar"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.getByTestId("program-invalid"), path).toBeVisible();
      await page.waitForTimeout(300);
    }
    expect(errors).toEqual([]);
    if (i === 0) {
      await page.goto("/");
      await expect(page.getByTestId("program-invalid")).toBeVisible();
      await shots(page, SHOTS, "program-invalid", info.project.name);
      await checkNarrow(page, "/ with invalid program notice");
    }

    // السجل لم يُحذف ولم يُعدَّل بصمت
    expect((await readRow(page, "userPrograms", ID))?.active).toBe(true);
    // الإيقاف بيد المستخدم: يصير غير نشط (لا حذف)، والإشعار يختفي
    await page.getByTestId("program-invalid-stop").click();
    await expect(page.getByTestId("program-invalid")).toHaveCount(0);
    const row = await readRow(page, "userPrograms", ID);
    expect(row?.active).toBe(false);
    expect(row?.deletedAt).toBeNull();
    expect(row?.program).toEqual(program);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.getByTestId("program-invalid")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
