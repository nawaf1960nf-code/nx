import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { contentOf } from "@/lib/db/ids";
import { GUEST_USER_ID } from "@/lib/db/schema";
import { SYNC_TABLES, type Program } from "@/lib/domain/types";
import { getBuiltinPrograms } from "@/lib/programs";
import {
  applyImport,
  buildMatcher,
  commitCsv,
  CSV_BOM,
  CsvError,
  derivedId,
  detectDateOrder,
  dryRunCsv,
  getLastImport,
  ImportError,
  neutralizeCell,
  parseCsv,
  parseDate,
  parseImportText,
  parseUnit,
  planImport,
  repoLookup,
  suggestMapping,
  toCsv,
  undoLastImport,
  workoutRows,
  WORKOUT_CSV_COLUMNS,
  type LibraryLike,
} from "@/lib/data-io";
import { fakeClock, openDevice, uniqueDbName, USER_A, USER_B, type Device } from "./sync-helpers";

describe("CSV writer", () => {
  it("starts with a UTF-8 BOM, uses CRLF, and keeps Arabic as is", () => {
    const csv = toCsv([["التاريخ", "التمرين"], ["2026-12-01", "ضغط البار على المقعد"]]);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv).toBe("\uFEFFالتاريخ,التمرين\r\n2026-12-01,ضغط البار على المقعد\r\n");
    expect(Array.from(new TextEncoder().encode(csv).slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
  });

  it("neutralizes cells that a spreadsheet would run as a formula", () => {
    expect(neutralizeCell("=HYPERLINK(\"http://x\")")).toBe("'=HYPERLINK(\"http://x\")");
    expect(neutralizeCell("+1+1")).toBe("'+1+1");
    expect(neutralizeCell("-2+3")).toBe("'-2+3");
    expect(neutralizeCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutralizeCell("\t=1")).toBe("'\t=1");
    expect(neutralizeCell("-5")).toBe("-5");
    expect(neutralizeCell("-2.5")).toBe("-2.5");
    expect(neutralizeCell("عادي")).toBe("عادي");
    const csv = toCsv([["=cmd|' /C calc'!A0", "a,b", 'say "hi"', "line\nbreak", -3, null]]);
    expect(csv).toBe(`\uFEFF'=cmd|' /C calc'!A0,"a,b","say ""hi""","line\nbreak",-3,\r\n`);
  });

  it("a session title that is a formula is neutralized in the workouts export", () => {
    const meta = { userId: "u", createdAt: "", updatedAt: "", deviceId: "", rev: 1, baseServerRev: null, deletedAt: null, sync: "local" as const };
    const rows = workoutRows({
      sessions: [{ ...meta, id: "s1", programId: null, dayId: null, weekIndex: null, title: "=1+1", startedAt: "2026-12-01T10:00:00.000Z", endedAt: null, status: "done", gymId: null, readiness: null }],
      sets: [
        { ...meta, id: "x1", sessionId: "s1", exerciseId: "bench", itemId: null, blockId: null, setIndex: 0, kind: "work", loadType: "barbell_total", weightG: 82500, enteredValue: 82.5, enteredUnit: "kg", reps: 8, rir: 2, durationSec: null, distanceM: null, machineLabel: null, gymId: null, performedAt: "2026-12-01T10:05:00.000Z" },
        { ...meta, id: "x2", sessionId: "gone", exerciseId: "bench", itemId: null, blockId: null, setIndex: 0, kind: "work", loadType: "barbell_total", weightG: 1, enteredValue: 1, enteredUnit: "kg", reps: 1, rir: null, durationSec: null, distanceM: null, machineLabel: null, gymId: null, performedAt: "2026-12-01T10:06:00.000Z" },
      ],
      unit: "lb",
      headers: Object.fromEntries(WORKOUT_CSV_COLUMNS.map((c) => [c, c])) as Record<(typeof WORKOUT_CSV_COLUMNS)[number], string>,
      exerciseName: () => "ضغط",
      kindLabel: () => "عمل",
      localParts: (at) => [at.slice(0, 10), at.slice(11, 16)],
    });
    expect(rows).toHaveLength(2); // العنوان + مجموعة واحدة (الثانية جلستها غير موجودة)
    // 82500 جم = 181.88 رطل (82500 ÷ 453.59237 = 181.8815)
    expect(rows[1]).toEqual(["2026-12-01", "10:05", "=1+1", "ضغط", "bench", 1, "عمل", 181.88, "lb", 8, 2, null, null, 82500]);
    expect(toCsv(rows)).toContain("'=1+1");
  });
});

describe("CSV parser", () => {
  it("round-trips what the writer produced, including Arabic, quotes and line breaks", () => {
    const rows = [["التاريخ", "ملاحظة"], ["2026-12-01", 'قال "تمام"، وكمّل'], ["2026-12-02", "سطر\nثاني"], ["2026-12-03", "a,b;c"]];
    expect(parseCsv(toCsv(rows)).rows).toEqual(rows);
  });

  it("detects semicolon and tab delimiters and strips the BOM", () => {
    expect(parseCsv("\uFEFFdate;exercise;weight\r\n2026-12-01;Squat;100,5\r\n")).toEqual({ delimiter: ";", rows: [["date", "exercise", "weight"], ["2026-12-01", "Squat", "100,5"]] });
    expect(parseCsv("a\tb\n1\t2").rows).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("skips blank lines and accepts a missing final newline", () => {
    expect(parseCsv("a,b\n\n1,2\n , \n3,4").rows).toEqual([["a", "b"], ["1", "2"], ["3", "4"]]);
  });

  it("rejects malformed input with a clear code instead of guessing", () => {
    const code = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        return e instanceof CsvError ? `${e.code}:${e.line ?? ""}` : "other";
      }
      return "ok";
    };
    expect(code(() => parseCsv('a,b\n1,"open\n2,3'))).toBe("unterminated_quote:2");
    expect(code(() => parseCsv(""))).toBe("empty:");
    expect(code(() => parseCsv("\n\n  \n"))).toBe("empty:");
    expect(code(() => parseCsv("a\u0000b"))).toBe("binary:");
    expect(code(() => parseCsv("x".repeat(101), { maxBytes: 100 }))).toBe("too_large:");
    expect(code(() => parseCsv("a\nb\nc\n", { maxRows: 2 }))).toBe("too_many_rows:3");
    expect(code(() => parseCsv("a,b,c", { maxColumns: 2 }))).toBe("too_many_columns:1");
  });
});

const LIB_ENTRIES = [
  { id: "barbell-bench-press", loadType: "barbell_total" as const, name: { ar: "ضغط البار على المقعد", en: "Barbell Bench Press" }, aliases: ["bench press", "بنش"] },
  { id: "barbell-squat", loadType: "barbell_total" as const, name: { ar: "سكوات بالبار", en: "Barbell Squat" }, aliases: ["squat"] },
  { id: "pull-up", loadType: "bodyweight_plus" as const, name: { ar: "عقلة", en: "Pull-Up" }, aliases: ["chin"] },
  { id: "chin-up", loadType: "bodyweight_plus" as const, name: { ar: "عقلة بقبضة معكوسة", en: "Chin-Up" }, aliases: ["chin"] },
  { id: "plank", loadType: "time" as const, name: { ar: "بلانك", en: "Plank" } },
];
const LIB: LibraryLike = { get: (id) => LIB_ENTRIES.find((e) => e.id === id), all: () => LIB_ENTRIES };

describe("generic CSV import", () => {
  it("suggests a mapping from Arabic or English headers and leaves unknown columns unmapped", () => {
    expect(suggestMapping(["Date", "Exercise", "Weight", "Unit", "Reps"])).toEqual({ date: 0, exercise: 1, weight: 2, unit: 3, reps: 4 });
    expect(suggestMapping(["التمرين", "التاريخ", "التكرارات", "الوزن"])).toEqual({ date: 1, exercise: 0, weight: 3, unit: null, reps: 2 });
    expect(suggestMapping(["a", "b", "c"])).toEqual({ date: null, exercise: null, weight: null, unit: null, reps: null });
  });

  it("parses dates by the chosen order and rejects impossible ones", () => {
    expect(parseDate("2026-12-05", "dmy")).toBe("2026-12-05");
    expect(parseDate("05/12/2026", "dmy")).toBe("2026-12-05");
    expect(parseDate("05/12/2026", "mdy")).toBe("2026-05-12");
    expect(parseDate("٠٥/١٢/٢٠٢٦", "dmy")).toBe("2026-12-05");
    expect(parseDate("2026-12-05 18:30", "ymd")).toBe("2026-12-05");
    expect(parseDate("31/02/2026", "dmy")).toBeNull();
    expect(parseDate("05/12/26", "dmy")).toBeNull();
    expect(parseDate("tomorrow", "dmy")).toBeNull();
    expect(detectDateOrder(["2026-12-05"])).toBe("ymd");
    expect(detectDateOrder(["05/12/2026", "25/12/2026"])).toBe("dmy");
    expect(detectDateOrder(["12/25/2026"])).toBe("mdy");
    expect(detectDateOrder(["05/12/2026", "06/11/2026"])).toBeNull(); // غامض: المستخدم يختار
    expect(detectDateOrder(["2026-12-05", "not-a-date", "n/a"])).toBe("ymd"); // قيمة ليست تاريخًا لا تجعل العمود غامضًا
  });

  it("matches exercises exactly (id, Arabic, English, alias) and never guesses", () => {
    const match = buildMatcher(LIB);
    expect(match("barbell-bench-press")).toBe("barbell-bench-press");
    expect(match("  Barbell bench PRESS ")).toBe("barbell-bench-press");
    expect(match("ضَغط البار على المقعد")).toBe("barbell-bench-press");
    expect(match("بنش")).toBe("barbell-bench-press");
    expect(match("Bench")).toBeNull(); // جزء من اسم: لا تخمين
    expect(match("chin")).toBeNull(); // مرادف لتمرينين: غامض
    expect(match("Leg Press")).toBeNull();
  });

  it("units", () => {
    expect(parseUnit("KG")).toBe("kg");
    expect(parseUnit("كجم")).toBe("kg");
    expect(parseUnit("lbs.")).toBe("lb");
    expect(parseUnit("رطل")).toBe("lb");
    expect(parseUnit("stone")).toBeNull();
  });

  const rows = [
    ["Date", "Exercise", "Weight", "Unit", "Reps"],
    ["05/12/2026", "Barbell Bench Press", "82,5", "kg", "8"],
    ["05/12/2026", "Barbell Bench Press", "185", "lb", "5"],
    ["05/12/2026", "Leg Press", "200", "kg", "10"],
    ["06/12/2026", "squat", "100kg", "", "5"],
    ["06/12/2026", "Pull-Up", "", "", "12"],
    ["99/12/2026", "squat", "100", "kg", "5"],
    ["06/12/2026", "squat", "abc", "kg", "5"],
    ["06/12/2026", "squat", "100", "stone", "5"],
    ["06/12/2026", "squat", "100", "kg", "5.5"],
    ["06/12/2026", "", "100", "kg", "5"],
    ["06/12/2026", "Leg Press", "210", "kg", "8"],
  ];
  const opts = { mapping: { date: 0, exercise: 1, weight: 2, unit: 3, reps: 4 }, dateOrder: "dmy" as const, defaultUnit: "kg" as const, hasHeader: true, manual: {} };

  it("dry run: valid rows, skipped rows with reasons, unmatched names listed", () => {
    const dry = dryRunCsv(rows, LIB, opts);
    expect(dry.rows.map((r) => [r.line, r.date, r.exerciseId, r.weightG, r.reps])).toEqual([
      [2, "2026-12-05", "barbell-bench-press", 82500, 8],
      [3, "2026-12-05", "barbell-bench-press", 83915, 5], // 185 × 453.59237 = 83914.59 ← 83915
      [5, "2026-12-06", "barbell-squat", 100000, 5],
      [6, "2026-12-06", "pull-up", null, 12],
    ]);
    expect(dry.skipped).toEqual([
      { line: 4, problem: "exercise_unmatched" },
      { line: 7, problem: "date" },
      { line: 8, problem: "weight" },
      { line: 9, problem: "unit" },
      { line: 10, problem: "reps" },
      { line: 11, problem: "exercise_empty" },
      { line: 12, problem: "exercise_unmatched" },
    ]);
    expect(dry.unmatched).toEqual([{ name: "Leg Press", rows: 2 }]);
    expect(dry.sessions).toBe(2);
    expect(dry.dateRange).toEqual({ from: "2026-12-05", to: "2026-12-06" });
  });

  it("a manual choice for an unmatched name is honoured; a choice outside the library is not", () => {
    expect(dryRunCsv(rows, LIB, { ...opts, manual: { "Leg Press": "barbell-squat" } }).unmatched).toEqual([]);
    expect(dryRunCsv(rows, LIB, { ...opts, manual: { "Leg Press": "not-an-exercise" } }).unmatched).toEqual([{ name: "Leg Press", rows: 2 }]);
    expect(dryRunCsv(rows, LIB, { ...opts, manual: JSON.parse('{"__proto__":"barbell-squat"}') }).unmatched).toEqual([{ name: "Leg Press", rows: 2 }]);
  });

  describe("commit and undo", () => {
    let dev: Device;
    beforeEach(() => {
      dev = openDevice(uniqueDbName(), { now: fakeClock().now });
    });
    afterEach(async () => {
      dev.db.close();
      await dev.db.delete();
    });

    it("writes one done session per date with its sets, through the repo (outbox), then undo soft-deletes exactly those", async () => {
      const { session: mine } = await dev.repo.startSession({ userId: USER_A, title: "قديم" });
      await dev.repo.logSet({ sessionId: mine.id, exerciseId: "plank", loadType: "time", durationSec: 60 });
      await dev.repo.finishSession(mine.id);

      const dry = dryRunCsv(rows, LIB, opts);
      const res = await commitCsv(dev.repo, USER_A, dry, LIB, { title: "مستورد", fileName: "old.csv" });
      expect(res).toEqual({ sessions: 2, sets: 4 });
      const sessions = (await dev.repo.listRecords("sessions", USER_A)).filter((s) => s.title === "مستورد");
      expect(sessions.every((s) => s.status === "done" && s.userId === USER_A)).toBe(true);
      const sets = (await dev.repo.listRecords("sets", USER_A)).filter((s) => s.sessionId !== mine.id);
      expect(sets.map((s) => [s.exerciseId, s.setIndex, s.weightG, s.enteredValue, s.enteredUnit, s.reps, s.loadType]).sort()).toEqual(
        [
          ["barbell-bench-press", 0, 82500, 82.5, "kg", 8, "barbell_total"],
          ["barbell-bench-press", 1, 83915, 185, "lb", 5, "barbell_total"],
          ["barbell-squat", 0, 100000, 100, "kg", 5, "barbell_total"],
          ["pull-up", 0, null, null, null, 12, "bodyweight_plus"],
        ].sort(),
      );
      for (const s of sets) expect(await dev.db.outbox.get(`sets:${s.id}`)).toBeTruthy();
      expect(await getLastImport(dev.repo, USER_A)).toMatchObject({ source: "csv", fileName: "old.csv", count: 6, undoneAt: null });

      expect(await undoLastImport(dev.repo, USER_A)).toBe(2); // جلستان (ومجموعاتهما معهما)
      expect((await dev.repo.listRecords("sessions", USER_A)).map((s) => s.title)).toEqual(["قديم"]);
      expect((await dev.repo.listRecords("sets", USER_A)).map((s) => s.exerciseId)).toEqual(["plank"]);
      expect(await dev.db.sessions.count()).toBe(3); // حذف ناعم: السجلات باقية 30 يومًا
      expect(await undoLastImport(dev.repo, USER_A)).toBe(0); // مرة واحدة فقط
    });
  });
});

describe("JSON import", () => {
  let a: Device;
  let b: Device;
  let clock: ReturnType<typeof fakeClock>;
  beforeEach(() => {
    clock = fakeClock();
    a = openDevice(uniqueDbName(), { now: clock.now });
    b = openDevice(uniqueDbName(), { now: clock.now });
  });
  afterEach(async () => {
    for (const d of [a, b]) {
      d.db.close();
      await d.db.delete();
    }
  });

  async function seed(dev: Device, userId: string) {
    const { session } = await dev.repo.startSession({ userId, title: "صدر وظهر" });
    const set1 = await dev.repo.logSet({ sessionId: session.id, exerciseId: "barbell-bench-press", loadType: "barbell_total", weightG: 82500, enteredValue: 82.5, enteredUnit: "kg", reps: 8, rir: 2 });
    await dev.repo.logSet({ sessionId: session.id, exerciseId: "barbell-bench-press", loadType: "barbell_total", weightG: 85000, enteredValue: 85, enteredUnit: "kg", reps: 6 });
    await dev.repo.updateSet(set1.id, { reps: 9 });
    await dev.repo.finishSession(session.id, { note: "ملاحظة خاصة" });
    await dev.repo.createRecord("bodyMetrics", userId, { date: "2026-12-01", measuredAt: "2026-12-01T05:00:00.000Z", weightG: 80500, measurementsMm: { waist: 860 }, bodyFatPermille: 182 });
    await dev.repo.createRecord("fitnessTests", userId, { testId: "run_3km", performedAt: "2026-12-02T05:00:00.000Z", value: 912, unit: "sec", details: { sessionId: session.id } });
    await dev.repo.saveSettings(userId, { unit: "lb" });
    return { session, set1 };
  }
  const contents = async (dev: Device, userId: string) => {
    const out: Record<string, string[]> = {};
    for (const name of SYNC_TABLES) out[name] = (await dev.repo.listRecords(name, userId, { includeDeleted: true })).map((r) => contentOf(r)).sort();
    return out;
  };

  it("I-8: rev and baseServerRev written in the file are never trusted: every imported record starts as a fresh local edit", async () => {
    await seed(a, GUEST_USER_ID);
    const exported = JSON.parse(JSON.stringify(await a.repo.exportData(GUEST_USER_ID))) as { tables: Record<string, { rev: number; baseServerRev: number | null; sync: string }[]> };
    for (const rows of Object.values(exported.tables)) for (const r of rows) Object.assign(r, { rev: 999, baseServerRev: 123456, sync: "synced" });
    const bundle = parseImportText(JSON.stringify(exported));
    const plan = await planImport(bundle, GUEST_USER_ID, repoLookup(b.repo));
    const planned = SYNC_TABLES.flatMap((name) => plan.records[name]);
    expect(planned.length).toBe(7);
    for (const r of planned) expect([r.rev, r.baseServerRev, r.sync]).toEqual([0, null, "local"]);
    await applyImport(b.repo, GUEST_USER_ID, bundle, "keep_both", "matn.json");
    for (const name of SYNC_TABLES) {
      for (const r of await b.repo.listRecords(name, GUEST_USER_ID, { includeDeleted: true })) {
        // rev = 1 و baseServerRev = null: السيرفر يعامله كسجل جديد من هذا الجهاز؛ إن وُجد عنده سجل بنفس المعرّف فالنتيجة تعارض ظاهر لا كتابة فوقه.
        expect([name, r.rev, r.baseServerRev, r.sync]).toEqual([name, 1, null, "local"]);
      }
    }
    expect(await b.db.outbox.count()).toBe(7);
  });

  it("export → import into an empty device: identical counts and values, all re-queued for upload", async () => {
    await seed(a, GUEST_USER_ID);
    const text = JSON.stringify(await a.repo.exportData(GUEST_USER_ID));
    const bundle = parseImportText(text);
    const plan = await planImport(bundle, GUEST_USER_ID, repoLookup(b.repo));
    expect(plan.foreign).toBe(false);
    expect(plan.conflicts).toEqual([]);
    expect(plan.tables.sessions).toEqual({ add: 1, same: 0, conflict: 0 });
    expect(plan.tables.sets).toEqual({ add: 2, same: 0, conflict: 0 });
    expect(plan.tables.setRevisions.add).toBe(1);
    expect(plan.dateRange).toEqual({ from: "2026-01-01", to: "2026-12-02" });
    expect(await b.db.sessions.count()).toBe(0); // المعاينة لا تكتب

    const out = await applyImport(b.repo, GUEST_USER_ID, bundle, "keep_both", "matn.json");
    expect(out).toMatchObject({ added: 7, conflictsKept: 0 });
    expect(await contents(b, GUEST_USER_ID)).toEqual(await contents(a, GUEST_USER_ID));
    expect(await b.db.outbox.count()).toBe(7);

    // إعادة استيراد نفس الملف: لا شيء يتغير.
    const again = await applyImport(b.repo, GUEST_USER_ID, bundle, "keep_both", "matn.json");
    expect(again.added).toBe(0);
    expect(await contents(b, GUEST_USER_ID)).toEqual(await contents(a, GUEST_USER_ID));
  });

  it("a forged userId inside the file is ignored: every record is owned by the current user, with fresh ids", async () => {
    const { session } = await seed(a, USER_B);
    const text = JSON.stringify(await a.repo.exportData(USER_B)).replaceAll(USER_B, "victim-user-id");
    const bundle = parseImportText(text);
    const plan = await planImport(bundle, USER_A, repoLookup(b.repo));
    expect(plan.foreign).toBe(true);
    await applyImport(b.repo, USER_A, bundle, "keep_both", "x.json");
    for (const name of SYNC_TABLES) {
      const rows = await b.db.table(name).toArray();
      expect(rows.every((r) => r.userId === USER_A), name).toBe(true);
      expect(rows.every((r) => r.baseServerRev === null), name).toBe(true);
    }
    // المعرّفات جديدة (فريدة بين الحسابات على السيرفر) والروابط سليمة.
    const s = (await b.repo.listRecords("sessions", USER_A))[0];
    expect(s.id).not.toBe(session.id);
    expect((await b.repo.getSessionSets(s.id)).length).toBe(2);
    const revs = await b.db.setRevisions.toArray();
    expect((await b.db.sets.get(revs[0].setId))?.sessionId).toBe(s.id);
    expect((await b.repo.listRecords("fitnessTests", USER_A))[0].details?.sessionId).toBe(s.id);
    // ونفس الملف مرة ثانية لا يكرر (معرّفات مشتقة ثابتة).
    await applyImport(b.repo, USER_A, bundle, "keep_both", "x.json");
    expect(await b.db.sessions.count()).toBe(1);
    expect(await b.db.sets.count()).toBe(2);
  });

  it("never overwrites: same id with different content is kept as a second copy and reported", async () => {
    const { set1 } = await seed(a, USER_A);
    const text = JSON.stringify(await a.repo.exportData(USER_A));
    // نفس الجهاز: المستخدم عدّل المجموعة بعد التصدير.
    await a.repo.updateSet(set1.id, { weightG: 90000, enteredValue: 90 });
    const bundle = parseImportText(text);
    const plan = await planImport(bundle, USER_A, repoLookup(a.repo));
    expect(plan.conflicts).toEqual([{ table: "sets", id: set1.id, at: expect.any(String), reason: "content" }]);
    expect(plan.tables.sets).toEqual({ add: 0, same: 1, conflict: 1 });
    await applyImport(a.repo, USER_A, bundle, "keep_both", "x.json");
    expect((await a.db.sets.get(set1.id))?.weightG).toBe(90000); // نسختي لم تُمس
    const all = await a.db.sets.toArray();
    expect(all).toHaveLength(3);
    expect(all.filter((s) => s.weightG === 82500 && s.id !== set1.id)).toHaveLength(1); // نسخة الملف بجانبها

    // «أبقِ نسختي»: يتخطى المتعارض.
    const mine = await planImport(bundle, USER_A, repoLookup(b.repo), "keep_mine");
    expect(mine.conflicts).toEqual([]); // جهاز فارغ: لا تعارض أصلًا
  });

  it("an id that belongs to another local user is never touched", async () => {
    const { session } = await seed(a, USER_A);
    const text = JSON.stringify(await a.repo.exportData(USER_A)).replaceAll(`"userId":"${USER_A}"`, `"userId":"${GUEST_USER_ID}"`);
    const before = contentOf((await a.db.sessions.get(session.id)) as object);
    const plan = await planImport(parseImportText(text), GUEST_USER_ID, repoLookup(a.repo));
    expect(plan.conflicts.some((c) => c.reason === "owner_other" && c.id === session.id)).toBe(true);
    await applyImport(a.repo, GUEST_USER_ID, parseImportText(text), "keep_both", "x.json");
    expect(contentOf((await a.db.sessions.get(session.id)) as object)).toBe(before);
    expect((await a.db.sessions.get(session.id))?.userId).toBe(USER_A);
    expect((await a.repo.listRecords("sessions", GUEST_USER_ID)).length).toBe(1);
  });

  it("existing settings and the active program are not replaced", async () => {
    await seed(a, USER_A);
    await a.repo.createRecord("userPrograms", USER_A, { program: realProgram("p-file"), active: true, startedOn: "2026-11-01", weekOrder: null });
    const text = JSON.stringify(await a.repo.exportData(USER_A));
    await b.repo.saveSettings(USER_A, { unit: "kg" });
    const mineProgram = await b.repo.createRecord("userPrograms", USER_A, { program: realProgram("p-mine"), active: true, startedOn: "2026-12-01", weekOrder: null });
    const bundle = parseImportText(text);
    const plan = await planImport(bundle, USER_A, repoLookup(b.repo), "keep_both", { activeProgramIds: [mineProgram.id] });
    expect(plan.settingsSkipped).toBe(true);
    expect(plan.programsDeactivated).toBe(1);
    await applyImport(b.repo, USER_A, bundle, "keep_both", "x.json");
    expect((await b.repo.getSettings(USER_A)).unit).toBe("kg");
    const programs = await b.repo.listRecords("userPrograms", USER_A);
    expect(programs.filter((p) => p.active).map((p) => p.program.id)).toEqual(["p-mine"]);
    expect(programs).toHaveLength(2);
    // إعادة الاستيراد لا تكرر البرنامج المتوقف.
    await applyImport(b.repo, USER_A, bundle, "keep_both", "x.json");
    expect(await b.db.userPrograms.count()).toBe(2);
  });

  it("undo removes exactly what the last import added (soft delete)", async () => {
    await seed(a, GUEST_USER_ID);
    const { session: own } = await b.repo.startSession({ userId: GUEST_USER_ID, title: "حقي" });
    await b.repo.finishSession(own.id);
    await applyImport(b.repo, GUEST_USER_ID, parseImportText(JSON.stringify(await a.repo.exportData(GUEST_USER_ID))), "keep_both", "x.json");
    expect((await b.repo.listRecords("sessions", GUEST_USER_ID)).length).toBe(2);
    const removed = await undoLastImport(b.repo, GUEST_USER_ID);
    expect(removed).toBeGreaterThan(0);
    expect((await b.repo.listRecords("sessions", GUEST_USER_ID)).map((s) => s.title)).toEqual(["حقي"]);
    expect((await b.repo.listRecords("sets", GUEST_USER_ID)).length).toBe(0);
    expect((await b.repo.listRecords("bodyMetrics", GUEST_USER_ID)).length).toBe(0);
    expect(await b.db.sets.count()).toBe(2); // محذوفة ناعمًا، لا ممسوحة
    expect((await getLastImport(b.repo, GUEST_USER_ID))?.undoneAt).not.toBeNull();
  });

// D-01: الاستيراد يفحص شكل البرنامج كاملًا، فالاختبار يستخدم برنامجًا حقيقيًا بمعرّف مختلف.
const realProgram = (id: string): Program => ({ ...(JSON.parse(JSON.stringify(getBuiltinPrograms()[1])) as Program), id });

  describe("validation", () => {
    const base = () => ({ format: "matn-export", version: 1, schemaVersion: 1, exportedAt: "2026-12-01T00:00:00.000Z", userId: "u", tables: {} as Record<string, unknown[]> });
    const meta = { id: "s1", userId: "u", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", deviceId: "d", rev: 1, baseServerRev: null, deletedAt: null, sync: "local" };
    const session = { ...meta, programId: null, dayId: null, weekIndex: null, title: "x", startedAt: "2026-12-01T00:00:00.000Z", endedAt: null, status: "done", gymId: null, readiness: null };
    const code = (value: unknown) => {
      try {
        parseImportText(typeof value === "string" ? value : JSON.stringify(value));
      } catch (e) {
        return e instanceof ImportError ? e.code : "other";
      }
      return "ok";
    };

    it("accepts a minimal valid file and drops unknown fields", () => {
      const file = base();
      file.tables.sessions = [{ ...session, isAdmin: true, role: "owner" }];
      const parsed = parseImportText(JSON.stringify(file));
      expect(parsed.tables.sessions[0]).not.toHaveProperty("isAdmin");
      expect(parsed.tables.sets).toEqual([]);
    });

    it("rejects prototype-pollution keys anywhere, and nothing is polluted", () => {
      expect(code('{"format":"matn-export","version":1,"schemaVersion":1,"exportedAt":"2026-12-01T00:00:00.000Z","userId":"u","tables":{},"__proto__":{"polluted":1}}')).toBe("forbidden_key");
      const nested = `{"format":"matn-export","version":1,"schemaVersion":1,"exportedAt":"2026-12-01T00:00:00.000Z","userId":"u","tables":{"settings":[{"extra":{"a":{"constructor":{"prototype":{"polluted":1}}}}}]}}`;
      expect(code(nested)).toBe("forbidden_key");
      expect(code('{"tables":{"__proto__":{"sessions":[]}}}')).toBe("forbidden_key");
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(Object.prototype).not.toHaveProperty("polluted");
    });

    it("rejects wrong shapes, wrong types, out-of-range numbers and duplicates", () => {
      expect(code("not json")).toBe("not_json");
      expect(code({ ...base(), format: "other" })).toBe("not_export");
      expect(code({ ...base(), schemaVersion: 99 })).toBe("newer_version");
      expect(code({ ...base(), tables: { sessions: {} } })).toBe("not_export");
      expect(code({ ...base(), tables: { sessions: [{ ...session, status: "hacked" }] } })).toBe("invalid_record");
      expect(code({ ...base(), tables: { sessions: [{ ...session, id: "../../etc" }] } })).toBe("invalid_record");
      expect(code({ ...base(), tables: { sessions: [{ ...session, title: "x".repeat(201) }] } })).toBe("invalid_record");
      expect(code({ ...base(), tables: { sessions: [session, session] } })).toBe("invalid_record");
      const set = { ...meta, id: "x1", sessionId: "s1", exerciseId: "bench", itemId: null, blockId: null, setIndex: 0, kind: "work", loadType: "machine", weightG: 2_000_000, enteredValue: null, enteredUnit: null, reps: 5, rir: null, durationSec: null, distanceM: null, machineLabel: null, gymId: null, performedAt: "2026-12-01T00:00:00.000Z" };
      expect(code({ ...base(), tables: { sets: [set] } })).toBe("invalid_record");
      expect(code({ ...base(), tables: { sets: [{ ...set, weightG: 80000.5 }] } })).toBe("invalid_record");
      expect(code({ ...base(), tables: { sets: [{ ...set, weightG: 80000 }] } })).toBe("ok");
      expect(code({ ...base(), tables: { sets: [{ ...set, weightG: 80000, reps: -1 }] } })).toBe("invalid_record");
    });

    it("rejects an over-deep structure and an oversized file", () => {
      let deep: unknown = 1;
      for (let i = 0; i < 40; i++) deep = { a: deep };
      expect(code({ ...base(), junk: deep })).toBe("too_deep");
      expect(code(" ".repeat(20 * 1024 * 1024 + 1))).toBe("too_large");
    });

    it("derived ids are stable UUIDs", async () => {
      const x = await derivedId("seed");
      expect(x).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(await derivedId("seed")).toBe(x);
      expect(await derivedId("seed2")).not.toBe(x);
    });
  });
});

describe("local backups: restore", () => {
  let dev: Device;
  beforeEach(() => {
    dev = openDevice(uniqueDbName(), { now: fakeClock().now });
  });
  afterEach(async () => {
    dev.db.close();
    await dev.db.delete();
  });

  it("restore brings an edited set and a deleted set back to the backed-up values, keeps later records, and is itself undoable", async () => {
    const { session } = await dev.repo.startSession({ userId: USER_A, title: "صدر" });
    const a = await dev.repo.logSet({ sessionId: session.id, exerciseId: "barbell-bench-press", loadType: "barbell_total", weightG: 80_000, reps: 8 });
    const b = await dev.repo.logSet({ sessionId: session.id, exerciseId: "barbell-bench-press", loadType: "barbell_total", weightG: 82_500, reps: 6 });
    await dev.repo.finishSession(session.id);

    const backup = await dev.repo.createBackup(USER_A, "manual", 3);
    expect(backup.recordCount).toBe(3);
    expect((await dev.repo.listBackups(USER_A)).map((x) => [x.id, x.reason, x.recordCount])).toEqual([[backup.id, "manual", 3]]);

    // بعد النسخة: تعديل وزن، حذف مجموعة، وجلسة جديدة.
    await dev.repo.updateSet(a.id, { weightG: 20_000 });
    await dev.repo.softDelete("sets", b.id);
    const later = await dev.repo.startSession({ userId: USER_A, title: "بعد النسخة" }, { onExisting: "parallel" });
    await dev.repo.finishSession(later.session.id);
    expect((await dev.repo.getRecord("sets", a.id))?.weightG).toBe(20_000);
    expect((await dev.repo.listRecords("sets", USER_A)).map((s) => s.id)).toEqual([a.id]);

    await dev.repo.restoreBackup(backup.id);

    const sets = await dev.repo.listRecords("sets", USER_A);
    expect(sets.map((s) => [s.id, s.weightG, s.reps]).sort()).toEqual([[a.id, 80_000, 8], [b.id, 82_500, 6]].sort());
    // ما سُجّل بعد النسخة لا يُحذف.
    expect((await dev.repo.listRecords("sessions", USER_A)).map((s) => s.title).sort()).toEqual(["بعد النسخة", "صدر"].sort());
    // الاستعادة نفسها لها تراجع: نسخة «قبل الاستعادة» فيها الوزن المعدَّل.
    const list = await dev.repo.listBackups(USER_A);
    const pre = list.find((x) => x.reason === "pre-restore");
    expect(pre).toBeTruthy();
    await dev.repo.restoreBackup(pre!.id);
    expect((await dev.repo.getRecord("sets", a.id))?.weightG).toBe(20_000);
    // الاستعادة تعيد كتابة السجل كتعديل جديد يدخل الصندوق الصادر (لا كتابة صامتة خارج المزامنة).
    expect(await dev.db.outbox.get(`sets:${a.id}`)).toBeTruthy();
  });

  it("restoring an unknown backup fails without touching data", async () => {
    await expect(dev.repo.restoreBackup("00000000-0000-4000-8000-000000000000")).rejects.toThrow();
  });
});
