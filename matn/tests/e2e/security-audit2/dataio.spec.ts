import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dbReady, quiet } from "../helpers";
import { allRows, collectProblems, cspViolations } from "../phase8-stub/helpers";

/**
 * Second independent audit — /settings/data import/export on the guest build (README.md in this folder).
 * A file handed to the user by someone else is attacker-controlled input.
 */

const XSS = `<img src=x onerror="window.__xss=1"><script>window.__xss=2</script>"'><svg onload=window.__xss=3>`;
const NOW = "2026-12-20T17:00:00.000Z";
const meta = (id: string) => ({ id, userId: "0c000000-0000-4000-8000-00000000beef", createdAt: NOW, updatedAt: NOW, deviceId: "evil", rev: 1, baseServerRev: 999999, deletedAt: null, sync: "synced" });
const SID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function bundle(extra: Record<string, unknown> = {}, tables: Record<string, unknown> = {}) {
  return {
    format: "matn-export", version: 1, schemaVersion: 1, exportedAt: NOW, userId: "0c000000-0000-4000-8000-00000000beef",
    tables: {
      sessions: [{ ...meta(SID), programId: XSS.slice(0, 100), dayId: null, weekIndex: null, title: XSS, startedAt: NOW, endedAt: "2026-12-20T18:00:00.000Z", status: "done", gymId: null, readiness: null, note: XSS }],
      sets: [
        { ...meta("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"), sessionId: SID, exerciseId: `=HYPERLINK("http://evil.example","x")`, itemId: null, blockId: null, setIndex: 0, kind: "work", loadType: "machine", weightG: 50000, enteredValue: 50, enteredUnit: "kg", reps: 5, rir: 1, durationSec: null, distanceM: null, machineLabel: XSS.slice(0, 120), gymId: null, performedAt: NOW, isPR: true },
        { ...meta("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2"), sessionId: SID, exerciseId: XSS.slice(0, 120), itemId: null, blockId: null, setIndex: 1, kind: "work", loadType: "machine", weightG: 50000, enteredValue: 50, enteredUnit: "kg", reps: 5, rir: 1, durationSec: null, distanceM: null, machineLabel: null, gymId: null, performedAt: NOW },
        { ...meta("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3"), sessionId: SID, exerciseId: "@SUM(1+1)*cmd|' /C calc'!A0", itemId: null, blockId: null, setIndex: 2, kind: "work", loadType: "machine", weightG: 50000, enteredValue: 50, enteredUnit: "kg", reps: 5, rir: 1, durationSec: null, distanceM: null, machineLabel: null, gymId: null, performedAt: NOW },
      ],
      gyms: [{ ...meta("cccccccc-cccc-4ccc-8ccc-cccccccccccc"), name: XSS.slice(0, 120), unit: "kg", barWeightsG: [20000], platesG: [20000], note: XSS }],
      ...tables,
    },
    ...extra,
  };
}

async function openData(page: Page) {
  await quiet(page);
  await page.goto("/settings/data");
  await expect(page.getByTestId("data-screen")).toBeVisible();
  await dbReady(page);
}
const pick = (page: Page, name: string, body: string | Buffer) => page.getByTestId("import-json-file").setInputFiles({ name, mimeType: "application/json", buffer: typeof body === "string" ? Buffer.from(body, "utf8") : body });
const xss = (page: Page) => page.evaluate(() => (window as unknown as { __xss?: number }).__xss ?? 0);

test("a hostile export file: prototype-pollution keys at any depth, forged owner, oversize and array-like tables are refused or neutralised", async ({ page }) => {
  await openData(page);
  const cases: [string, string, string][] = [
    ["top-level __proto__", JSON.stringify(bundle()).replace("{", '{"__proto__":{"polluted":1},'), "forbidden_key"],
    ["nested constructor.prototype in a gym", JSON.stringify(bundle()).replace('"barWeightsG"', '"constructor":{"prototype":{"polluted":1}},"barWeightsG"'), "forbidden_key"],
    ["__proto__ inside tables", JSON.stringify(bundle()).replace('"tables":{', '"tables":{"__proto__":{"sessions":[]},'), "forbidden_key"],
    ["array-like table object", JSON.stringify(bundle({}, { sessions: { length: 1, 0: {} } })), "not_export"],
    ["future schema", JSON.stringify({ ...bundle(), schemaVersion: 9999 }), "newer_version"],
    ["deeply nested program", JSON.stringify(bundle({}, { userPrograms: [{ ...meta("dddddddd-dddd-4ddd-8ddd-dddddddddddd"), active: false, startedOn: null, weekOrder: null, program: { id: "p", title: { ar: "a", en: "a" }, weeks: 4, phases: [], days: [JSON.parse("[".repeat(40) + "]".repeat(40))] } }] })), "too_deep"],
    ["javascript: id", JSON.stringify(bundle()).replace(SID, "javascript:alert(1)//aaaaaaaaaaaaaaaa"), "invalid_record"],
  ];
  for (const [label, body, code] of cases) {
    await pick(page, "evil.json", body);
    await expect(page.getByTestId("import-json-error"), label).toHaveAttribute("data-code", code);
    await expect(page.getByTestId("import-json-preview"), label).toHaveCount(0);
  }
  // 21 MB: refused by size before parsing
  const t0 = Date.now();
  await pick(page, "big.json", Buffer.alloc(21 * 1024 * 1024, 0x20));
  await expect(page.getByTestId("import-json-error")).toHaveAttribute("data-code", "too_large");
  expect(Date.now() - t0).toBeLessThan(15_000);
  expect(await page.evaluate(() => (({}) as Record<string, unknown>).polluted)).toBeUndefined();
  for (const t of ["sessions", "sets", "gyms", "userPrograms"]) expect((await allRows(page, t)).length, t).toBe(0);
});

test("hostile strings from an imported file never execute where they are shown, records are owned by the current user, and the CSV export neutralises formulas", async ({ page }) => {
  test.setTimeout(120_000);
  const problems = collectProblems(page);
  await openData(page);
  await pick(page, "shared-by-a-friend.json", JSON.stringify(bundle()));
  await expect(page.getByTestId("import-json-preview")).toBeVisible();
  await expect(page.getByTestId("import-json-foreign")).toBeVisible();
  await page.getByTestId("import-json-commit").click();
  await expect(page.getByTestId("import-json-result")).toBeVisible();

  const sessions = await allRows(page, "sessions");
  const sets = await allRows(page, "sets");
  expect(sessions).toHaveLength(1);
  expect(sets).toHaveLength(3);
  for (const r of [...sessions, ...sets, ...(await allRows(page, "gyms"))]) {
    expect(r.userId).toBe("guest");
    expect(r.baseServerRev, "a forged server revision is not carried over from a foreign file").toBeNull();
    expect(r.sync).toBe("local");
    expect(String(r.id)).not.toMatch(/^(aaaaaaaa|bbbbbbbb|cccccccc)/);
  }

  const sid = String(sessions[0].id);
  for (const path of ["/", "/history", `/history/session?id=${sid}`, "/progress", "/progress/exercises", "/calendar", "/settings", "/coach", "/program", "/settings/data"]) {
    const res = await page.goto(path);
    expect(res?.status() ?? 0, path).toBeLessThan(500);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    expect(await xss(page), `script ran on ${path}`).toBe(0);
    expect(await page.locator('img[src="x"], svg[onload]').count(), `injected element on ${path}`).toBe(0);
    expect(await cspViolations(page), path).toEqual([]);
  }
  // the hostile title is on screen as text
  await page.goto("/history");
  await expect(page.locator("main")).toContainText("<img src=x onerror=");

  await page.goto("/settings/data");
  await dbReady(page);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-csv").click()]);
  const csv = readFileSync(await dl.path(), "utf8");
  const cells = csv.split("\r\n").slice(1).flatMap((line) => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? []).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"'));
  const risky = cells.filter((c) => /^[=+\-@\t\r]/.test(c) && !/^-?\d+(\.\d+)?$/.test(c));
  expect(risky, "cells Excel/LibreOffice would evaluate").toEqual([]);
  expect(csv).toContain(`'=HYPERLINK(`);
  expect(csv).toContain(`'@SUM(1+1)`);
  expect(problems.filter((p) => !/favicon/.test(p))).toEqual([]);
});

// [OPEN D-01] pins the CURRENT behaviour: green today, must be inverted when fixed (the import should refuse the file,
// or the screens should fall back instead of crashing).
test("[OPEN D-01] an imported file whose active program is malformed is accepted by the 'strict' import and then crashes Today, Program, Progress, Coach and Calendar until the import is undone", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openData(page);
  const program = { id: "p", title: { ar: "برنامج", en: "Program" }, weeks: 4, phases: [], days: [{ id: "d1", name: { ar: "x", en: "x" }, blocks: "not-an-array" }], defaultWeek: ["d1", null, null, null, null, null, null], daysPerWeek: 1 };
  const file = { format: "matn-export", version: 1, schemaVersion: 1, exportedAt: NOW, userId: "guest", tables: { userPrograms: [{ ...meta("dddddddd-dddd-4ddd-8ddd-dddddddddddd"), userId: "guest", baseServerRev: null, sync: "local", active: true, startedOn: "2026-12-01", weekOrder: null, program }] } };
  await pick(page, "program-from-a-friend.json", JSON.stringify(file));
  await expect(page.getByTestId("import-json-preview"), "the preview accepts it").toBeVisible();
  await page.getByTestId("import-json-commit").click();
  await expect(page.getByTestId("import-json-result")).toBeVisible();

  const broken: string[] = [];
  for (const path of ["/", "/program", "/progress", "/coach", "/calendar"]) {
    const before = errors.length;
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    if (errors.length > before && (await page.getByTestId("today").count()) === 0) broken.push(path);
  }
  expect(broken).toEqual(["/", "/program", "/progress", "/coach", "/calendar"]);

  // the way out still works: undo the import
  await page.goto("/settings/data");
  await dbReady(page);
  await page.getByTestId("undo-import").click();
  await page.getByTestId("undo-import-confirm").click();
  await page.waitForTimeout(800);
  const before = errors.length;
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
  expect(errors.length, "Today loads again after the undo").toBe(before);
});
