import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { dbReady, quiet } from "./helpers";
import { allRows, checkNarrow, collectProblems, cspViolations, MASCULINE, shots } from "./phase8-stub/helpers";

/** الإعدادات ← بياناتي: استيراد CSV بربط أعمدة وأسماء غير مطابقة، تصدير JSON/CSV، رحلة تصدير ← استيراد لمتصفح جديد، تراجع، نسخ احتياطية. */

const SHOTS = path.resolve(__dirname, "../../docs/screens/phase8");
mkdirSync(SHOTS, { recursive: true });

// عناوين أعمدة غير معيارية عمدًا (لا تُطابَق تلقائيًا كلها) + اسم غير موجود + تاريخ خاطئ + تكرارات خاطئة.
const CSV = [
  "Day;Movement;Load;U;Count",
  "2026-12-01;سكوات بالبار;100;kg;5",
  "2026-12-01;Barbell Squat;102,5;kg;5",
  "2026-12-03;Lat Pulldown;120;lb;10",
  "2026-12-03;My Garage Press;60;kg;8",
  "2026-12-05;My Garage Press;62.5;kg;8",
  "not-a-date;Barbell Squat;100;kg;5",
  "2026-12-05;Barbell Squat;100;kg;abc",
].join("\r\n");

/** محتوى السجل بلا حقول المزامنة التي تتغير حتمًا بين جهازين. */
function content(rows: Record<string, unknown>[]) {
  return rows
    .map((r) => {
      const rest = { ...r };
      for (const k of ["sync", "rev", "baseServerRev", "deviceId", "updatedAt"]) delete rest[k];
      return rest;
    })
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
}
const TABLES = ["sessions", "sets", "fitnessTests", "bodyMetrics", "userPrograms"] as const;

async function openData(page: Page) {
  await quiet(page);
  await page.goto("/settings/data");
  await expect(page.getByTestId("data-screen")).toBeVisible();
  await dbReady(page);
}

async function download(page: Page, testId: string): Promise<{ name: string; bytes: Buffer }> {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId(testId).click()]);
  const file = await dl.path();
  return { name: dl.suggestedFilename(), bytes: readFileSync(file) };
}

test("CSV بربط أعمدة وأسماء غير مطابقة ← تصدير ← استيراد لمتصفح جديد بنفس الأعداد والقيم ← تراجع ← استرجاع نسخة", async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const problems = collectProblems(page);

  // بيانات حقيقية أولًا: جلسة جري من الواجهة (جلسة + مجموعة مسافة + سجل نبض).
  await quiet(page);
  await page.goto("/run");
  await dbReady(page);
  await page.getByTestId("run-log-open").click();
  await page.getByTestId("run-distance").fill("3");
  await page.getByTestId("run-minutes").fill("15");
  await page.getByTestId("run-hr").fill("151");
  await page.getByTestId("run-save").click();
  await expect(page.getByTestId("run-entry")).toHaveCount(1);

  // الدخول من الإعدادات.
  await page.goto("/settings");
  await page.getByTestId("settings-data").click();
  await expect(page.getByTestId("data-screen")).toBeVisible();
  await expect(page.getByTestId("backup-empty").or(page.getByTestId("backup-list"))).toBeVisible();

  /* ---------- استيراد CSV ---------- */
  await page.getByTestId("import-csv-file").setInputFiles({ name: "old-app.csv", mimeType: "text/csv", buffer: Buffer.from(CSV, "utf8") });
  await expect(page.getByTestId("import-csv-panel")).toBeVisible();
  // العناوين غير معروفة: لا ربط تلقائي ولا ملخص حتى يحدد المستخدم الأعمدة.
  await expect(page.getByTestId("csv-not-ready")).toBeVisible();
  await expect(page.getByTestId("import-csv-commit")).toHaveCount(0);
  await page.getByTestId("csv-map-date").selectOption("0");
  await page.getByTestId("csv-map-exercise").selectOption("1");
  await page.getByTestId("csv-map-weight").selectOption("2");
  await page.getByTestId("csv-map-unit").selectOption("3");
  await page.getByTestId("csv-map-reps").selectOption("4");
  await page.getByRole("radio", { name: "سنة-شهر-يوم" }).dispatchEvent("click");

  // ملخص تجريبي: 3 صالحة في يومين؛ المتخطى مذكور بسببه ورقم سطره؛ الاسم غير المطابق لا يُخمَّن.
  const dry = page.getByTestId("csv-dry");
  await expect(dry).toHaveAttribute("data-valid", "3");
  await expect(dry).toHaveAttribute("data-sessions", "2");
  await expect(dry).toHaveAttribute("data-skipped", "4");
  await expect(page.locator('[data-testid="csv-problem"][data-problem="exercise_unmatched"]')).toHaveAttribute("data-count", "2");
  await expect(page.locator('[data-testid="csv-problem"][data-problem="date"]')).toContainText("7");
  await expect(page.locator('[data-testid="csv-problem"][data-problem="reps"]')).toContainText("8");
  const unmatched = page.getByTestId("csv-unmatched");
  await expect(unmatched).toHaveCount(1);
  await expect(unmatched).toHaveAttribute("data-name", "My Garage Press");
  await expect(unmatched.getByTestId("csv-unmatched-select")).toHaveValue("");
  // لم يُكتب شيء بعد.
  expect((await allRows(page, "sets")).length).toBe(1);
  await shots(page, SHOTS, "dataio-csv-dryrun", info.project.name);
  await checkNarrow(page, "/settings/data dry run");

  // المستخدم يختار التمرين المقابل بنفسه.
  await unmatched.getByTestId("csv-unmatched-search").fill("Barbell Bench Press - Medium Grip");
  await unmatched.getByTestId("csv-unmatched-select").selectOption("barbell-bench-press-medium-grip");
  await expect(dry).toHaveAttribute("data-valid", "5");
  await expect(dry).toHaveAttribute("data-sessions", "3");
  await expect(dry).toHaveAttribute("data-skipped", "2");
  await page.getByTestId("import-csv-commit").click();
  const csvResult = page.getByTestId("import-csv-result");
  await expect(csvResult).toHaveAttribute("data-sets", "5");
  await expect(csvResult).toHaveAttribute("data-sessions", "3");

  const imported = (await allRows(page, "sets")).filter((s) => s.loadType !== "distance");
  expect(imported.map((s) => [s.exerciseId, s.weightG, s.enteredValue, s.enteredUnit, s.reps]).sort()).toEqual(
    [
      ["barbell-squat", 100000, 100, "kg", 5],
      ["barbell-squat", 102500, 102.5, "kg", 5],
      ["lat-pulldown", 54431, 120, "lb", 10],
      ["barbell-bench-press-medium-grip", 60000, 60, "kg", 8],
      ["barbell-bench-press-medium-grip", 62500, 62.5, "kg", 8],
    ].sort(),
  );
  await expect(page.getByTestId("last-import")).toHaveAttribute("data-count", "8");

  /* ---------- نسخة احتياطية يدوية ---------- */
  await page.getByTestId("backup-create").click();
  await expect(page.locator('[data-testid="backup-row"][data-reason="manual"]')).toHaveCount(1);

  /* ---------- تصدير ---------- */
  const json = await download(page, "export-json");
  expect(json.name).toMatch(/^matn-export-\d{4}-\d{2}-\d{2}\.json$/);
  const csv = await download(page, "export-csv");
  expect(csv.name).toMatch(/^matn-workouts-.*\.csv$/);
  // BOM ليفتح العربي صحيحًا في إكسل، عنوان عربي، وصف لكل مجموعة (6) + العنوان.
  expect(Array.from(csv.bytes.subarray(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  const csvText = csv.bytes.toString("utf8");
  expect(csvText).toContain("التاريخ");
  expect(csvText).toContain("سكوات بالبار");
  expect(csvText.trim().split("\r\n")).toHaveLength(7);
  const before = Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, content((await allRows(page, t)).filter((r) => !r.deletedAt))] as const)));
  expect(before.sessions).toHaveLength(4);
  expect(before.sets).toHaveLength(6);
  await shots(page, SHOTS, "dataio", info.project.name);
  await checkNarrow(page, "/settings/data");

  /* ---------- متصفح جديد: استيراد ملف JSON ---------- */
  const fresh = await browser.newContext({ ...info.project.use, baseURL: info.project.use.baseURL });
  const page2 = await fresh.newPage();
  const problems2 = collectProblems(page2);
  await openData(page2);
  expect((await allRows(page2, "sets")).length).toBe(0);
  await page2.getByTestId("import-json-file").setInputFiles({ name: json.name, mimeType: "application/json", buffer: json.bytes });
  const preview = page2.getByTestId("import-json-preview");
  await expect(preview).toBeVisible();
  // المعاينة: أعداد لكل نوع وفترة التواريخ، ولا شيء كُتب بعد.
  await expect(page2.locator('[data-testid="import-json-row"][data-table="sessions"]')).toHaveAttribute("data-add", "4");
  await expect(page2.locator('[data-testid="import-json-row"][data-table="sets"]')).toHaveAttribute("data-add", "6");
  await expect(page2.getByTestId("import-json-range")).toHaveAttribute("data-from", "2026-12-01");
  await expect(page2.getByTestId("import-json-conflicts")).toHaveCount(0);
  expect((await allRows(page2, "sets")).length).toBe(0);
  await shots(page2, SHOTS, "dataio-json-preview", info.project.name);
  await checkNarrow(page2, "/settings/data json preview");
  await page2.getByTestId("import-json-commit").click();
  await expect(page2.getByTestId("import-json-result")).toBeVisible();

  // نفس الأعداد ونفس القيم في IndexedDB.
  for (const t of TABLES) {
    const after = content((await allRows(page2, t)).filter((r) => !r.deletedAt));
    expect(after.length, `${t} count`).toBe(before[t].length);
    expect(after, `${t} values`).toEqual(before[t]);
  }
  // كل ما استُورد ينتظر الرفع (الصندوق الصادر)، لا كتابة خارج المزامنة.
  const outbox2 = await allRows(page2, "outbox");
  for (const s of await allRows(page2, "sets")) expect(outbox2.some((o) => o.key === `sets:${s.id}`)).toBe(true);
  // والشاشات تقرأها: رقم 3 كم ظاهر في /run.
  await page2.goto("/run");
  await expect(page2.getByTestId("run-pb-3000")).toHaveAttribute("data-seconds", "900");

  // استيراد نفس الملف مرة ثانية: لا تكرار.
  await page2.goto("/settings/data");
  await dbReady(page2);
  await page2.getByTestId("import-json-file").setInputFiles({ name: json.name, mimeType: "application/json", buffer: json.bytes });
  await expect(page2.getByTestId("import-json-nothing")).toBeVisible();
  await expect(page2.getByTestId("import-json-commit")).toHaveCount(0);
  await page2.getByTestId("import-json-cancel").click();

  // تراجع عن الاستيراد: حذف ناعم لما أضافه بالضبط.
  await page2.getByTestId("undo-import").click();
  await page2.getByTestId("undo-import-confirm").click();
  await expect(page2.getByTestId("last-import")).toHaveCount(0);
  const undone = await allRows(page2, "sets");
  expect(undone).toHaveLength(6);
  expect(undone.every((s) => typeof s.deletedAt === "string")).toBe(true);
  expect(await cspViolations(page2)).toEqual([]);
  expect(problems2).toEqual([]);
  await fresh.close();

  /* ---------- المتصفح الأول: تراجع عن استيراد CSV ثم استرجاع النسخة اليدوية ---------- */
  await page.getByTestId("undo-import").click();
  await page.getByTestId("undo-import-confirm").click();
  await expect(page.getByTestId("last-import")).toHaveCount(0);
  const live = async () => (await allRows(page, "sets")).filter((s) => !s.deletedAt);
  expect((await live()).map((s) => s.loadType)).toEqual(["distance"]); // جلسة الجري لم تُمس
  await page.locator('[data-testid="backup-row"][data-reason="manual"]').getByTestId("backup-restore").click();
  await page.getByTestId("backup-restore-confirm").click();
  await expect.poll(async () => (await live()).length).toBe(6);
  expect(content(await live())).toEqual(before.sets);
  // الاسترجاع نفسه أخذ نسخة قبله.
  await expect(page.locator('[data-testid="backup-row"][data-reason="pre-restore"]').first()).toBeVisible();

  expect(await cspViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
});

test("ملفات مرفوضة، وملف بهوية مزوّرة يُنسب للمستخدم الحالي بمعرّفات جديدة", async ({ page, browser }, info) => {
  test.setTimeout(120_000);
  // مصدر: متصفح فيه جلسة جري.
  await quiet(page);
  await page.goto("/run");
  await dbReady(page);
  await page.getByTestId("run-log-open").click();
  await page.getByTestId("run-distance").fill("5");
  await page.getByTestId("run-minutes").fill("30");
  await page.getByTestId("run-save").click();
  await expect(page.getByTestId("run-entry")).toHaveCount(1);
  await page.goto("/settings/data");
  await dbReady(page);
  const json = await download(page, "export-json");
  const sourceIds = (await allRows(page, "sets")).map((s) => s.id);

  const fresh = await browser.newContext({ ...info.project.use, baseURL: info.project.use.baseURL });
  const p2 = await fresh.newPage();
  await p2.addInitScript(() => window.localStorage.setItem("matn-voice", "ar-f"));
  await openData(p2);
  const pick = (name: string, body: string) => p2.getByTestId("import-json-file").setInputFiles({ name, mimeType: "application/json", buffer: Buffer.from(body, "utf8") });

  await pick("bad.json", "not json at all {");
  await expect(p2.getByTestId("import-json-error")).toHaveAttribute("data-code", "not_json");
  await pick("other.json", JSON.stringify({ hello: "world" }));
  await expect(p2.getByTestId("import-json-error")).toHaveAttribute("data-code", "not_export");
  // تلويث النموذج الأولي: مرفوض كاملًا ولا يتلوث شيء.
  await pick("evil.json", json.bytes.toString("utf8").replace("{", '{"__proto__":{"polluted":true},'));
  await expect(p2.getByTestId("import-json-error")).toHaveAttribute("data-code", "forbidden_key");
  expect(await p2.evaluate(() => (({}) as Record<string, unknown>).polluted)).toBeUndefined();
  // سجل غير صالح (وزن سالب): الملف كله مرفوض.
  const broken = JSON.parse(json.bytes.toString("utf8")) as { tables: { sets: { distanceM: number }[] } };
  broken.tables.sets[0].distanceM = -5;
  await pick("broken.json", JSON.stringify(broken));
  await expect(p2.getByTestId("import-json-error")).toHaveAttribute("data-code", "invalid_record");
  await expect(p2.getByTestId("import-json-preview")).toHaveCount(0);
  expect((await allRows(p2, "sets")).length).toBe(0);

  // هوية مزوّرة داخل الملف.
  const FORGED = "0c000000-0000-4000-8000-00000000beef";
  await pick("forged.json", json.bytes.toString("utf8").replaceAll('"userId":"guest"', `"userId":"${FORGED}"`));
  await expect(p2.getByTestId("import-json-preview")).toBeVisible();
  await expect(p2.getByTestId("import-json-foreign")).toBeVisible();
  await expect(p2.locator("main")).not.toContainText(MASCULINE);
  await p2.getByTestId("import-json-commit").click();
  await expect(p2.getByTestId("import-json-result")).toBeVisible();
  const sets = await allRows(p2, "sets");
  expect(sets).toHaveLength(1);
  expect(sets.every((s) => s.userId === "guest")).toBe(true);
  expect(sets.some((s) => sourceIds.includes(s.id))).toBe(false);
  for (const t of ["sessions", "fitnessTests"]) expect((await allRows(p2, t)).every((r) => r.userId === "guest"), t).toBe(true);
  expect(JSON.stringify(await allRows(p2, "sets"))).not.toContain(FORGED);
  await fresh.close();
});
