/**
 * استيراد تمارين من جدول CSV عام (تاريخ، تمرين، وزن، وحدة، تكرارات) على مراحل:
 * ربط الأعمدة ← مطابقة التمارين مع المكتبة ← ملخص تجريبي ← حفظ.
 * التمرين غير المطابق لا يُخمَّن: يظهر في قائمة، والمستخدم يختار له تمرينًا أو يتركه فتُتخطى صفوفه.
 */
import type { Repo } from "@/lib/db";
import type { LoadType, Unit } from "@/lib/domain/types";
import { normalizeSearchText } from "@/lib/exercises/normalize";
import { normalizeDigits, parseDecimal, toGrams } from "@/lib/units";
import { rememberImport } from "./import-json";

export const CSV_FIELDS = ["date", "exercise", "weight", "unit", "reps"] as const;
export type CsvField = (typeof CSV_FIELDS)[number];
/** رقم العمود لكل حقل، أو null (الوزن والوحدة اختياريان). */
export type ColumnMapping = Record<CsvField, number | null>;

const HEADER_WORDS: Record<CsvField, string[]> = {
  date: ["date", "day", "التاريخ", "تاريخ", "اليوم"],
  exercise: ["exercise", "exercise name", "movement", "lift", "name", "التمرين", "تمرين", "اسم التمرين"],
  weight: ["weight", "load", "kg", "lbs", "lb", "الوزن", "وزن"],
  unit: ["unit", "units", "الوحده", "وحده"],
  reps: ["reps", "rep", "repetitions", "التكرارات", "تكرارات", "تكرار", "العدات", "عدات"],
};

/** اقتراح ربط من عناوين الأعمدة (مطابقة تامة بعد التوحيد). ما لا يُعرف يبقى null ليختاره المستخدم. */
export function suggestMapping(header: readonly string[]): ColumnMapping {
  const norm = header.map((h) => normalizeSearchText(h));
  const used = new Set<number>();
  const out = { date: null, exercise: null, weight: null, unit: null, reps: null } as ColumnMapping;
  for (const field of CSV_FIELDS) {
    const words = HEADER_WORDS[field].map(normalizeSearchText);
    const index = norm.findIndex((h, i) => !used.has(i) && words.includes(h));
    if (index >= 0) {
      out[field] = index;
      used.add(index);
    }
  }
  return out;
}

export type DateOrder = "ymd" | "dmy" | "mdy";

function validDate(y: number, m: number, d: number): string | null {
  if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** تاريخ ← YYYY-MM-DD حسب الترتيب المختار. يقبل - / . كفواصل والأرقام العربية؛ الوقت بعد التاريخ يُهمل. */
export function parseDate(raw: string, order: DateOrder): string | null {
  const s = normalizeDigits(raw).trim().split(/[ T]/)[0];
  const parts = s.split(/[-/.]/).map((p) => p.trim());
  if (parts.length !== 3 || !parts.every((p) => /^\d{1,4}$/.test(p))) return null;
  const n = parts.map(Number);
  if (parts[0].length === 4) return validDate(n[0], n[1], n[2]);
  if (parts[2].length !== 4) return null;
  if (order === "mdy") return validDate(n[2], n[0], n[1]);
  if (order === "dmy") return validDate(n[2], n[1], n[0]);
  return null;
}

/** يخمّن ترتيب اليوم/الشهر من العمود كله: رقم أول أكبر من 12 = يوم أولًا. غامض = null والمستخدم يختار. */
export function detectDateOrder(values: readonly string[]): DateOrder | null {
  let firstOver12 = false;
  let secondOver12 = false;
  let iso = 0;
  let other = 0;
  for (const v of values) {
    const parts = normalizeDigits(v).trim().split(/[ T]/)[0].split(/[-/.]/);
    // قيمة ليست تاريخًا أصلًا (ستُتخطى لاحقًا بسببها) لا تجعل العمود غامضًا.
    if (parts.length !== 3 || !parts.every((p) => /^\d{1,4}$/.test(p.trim()))) continue;
    if (parts[0].trim().length === 4) {
      iso++;
      continue;
    }
    other++;
    if (Number(parts[0]) > 12) firstOver12 = true;
    if (Number(parts[1]) > 12) secondOver12 = true;
  }
  if (other === 0) return iso > 0 ? "ymd" : null;
  if (firstOver12 && !secondOver12) return "dmy";
  if (secondOver12 && !firstOver12) return "mdy";
  return null;
}

const UNIT_WORDS: Record<string, Unit> = { kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", "كجم": "kg", "كغ": "kg", "كغم": "kg", "كيلو": "kg", lb: "lb", lbs: "lb", pound: "lb", pounds: "lb", "رطل": "lb", "باوند": "lb" };

export function parseUnit(raw: string): Unit | null {
  const key = raw.trim().toLowerCase().replace(/\./g, "");
  return UNIT_WORDS[key] ?? null;
}

export interface LibraryLike {
  get(id: string): { id: string; loadType: LoadType; name: { ar: string; en: string }; aliases?: string[] } | undefined;
  all(): readonly { id: string; loadType: LoadType; name: { ar: string; en: string }; aliases?: string[] }[];
}

/** فهرس مطابقة تامة: المعرّف، الاسم العربي، الاسم الإنجليزي، المرادفات (بعد التوحيد). اسم يطابق تمرينين مختلفين = غامض. */
export function buildMatcher(library: LibraryLike): (name: string) => string | null {
  const index = new Map<string, string | null>();
  const put = (key: string, id: string) => {
    if (!key) return;
    const cur = index.get(key);
    if (cur === undefined) index.set(key, id);
    else if (cur !== id) index.set(key, null);
  };
  for (const e of library.all()) {
    put(normalizeSearchText(e.name.ar), e.id);
    put(normalizeSearchText(e.name.en), e.id);
  }
  // المرادفات بعد الأسماء: لا تغلب اسمًا صريحًا، ومرادف لتمرينين مختلفين غامض.
  const names = new Set(index.keys());
  for (const e of library.all()) for (const a of e.aliases ?? []) if (!names.has(normalizeSearchText(a))) put(normalizeSearchText(a), e.id);
  return (name) => {
    const trimmed = name.trim();
    if (library.get(trimmed)) return trimmed;
    return index.get(normalizeSearchText(trimmed)) ?? null;
  };
}

export type RowProblem = "date" | "exercise_empty" | "exercise_unmatched" | "weight" | "reps" | "unit";

export interface ParsedRow {
  line: number;
  date: string;
  exerciseId: string;
  weightG: number | null;
  enteredValue: number | null;
  enteredUnit: Unit | null;
  reps: number;
}

export interface CsvDryRun {
  rows: ParsedRow[];
  skipped: { line: number; problem: RowProblem }[];
  /** أسماء لم تطابق المكتبة، مع عدد صفوف كل اسم. */
  unmatched: { name: string; rows: number }[];
  sessions: number;
  dateRange: { from: string; to: string } | null;
}

export interface CsvImportOptions {
  mapping: ColumnMapping;
  dateOrder: DateOrder;
  defaultUnit: Unit;
  hasHeader: boolean;
  /** اختيارات المستخدم للأسماء غير المطابقة: الاسم كما في الملف ← معرّف تمرين. */
  manual: Readonly<Record<string, string>>;
}

/** الملخص التجريبي: لا يكتب شيئًا. كل صف إما صالح أو متخطى بسبب مذكور. */
export function dryRunCsv(rows: readonly (readonly string[])[], library: LibraryLike, opts: CsvImportOptions): CsvDryRun {
  const match = buildMatcher(library);
  const out: ParsedRow[] = [];
  const skipped: CsvDryRun["skipped"] = [];
  const unmatched = new Map<string, number>();
  const { mapping } = opts;
  const cell = (row: readonly string[], field: CsvField) => (mapping[field] === null ? "" : (row[mapping[field] as number] ?? "").trim());
  for (let i = opts.hasHeader ? 1 : 0; i < rows.length; i++) {
    const row = rows[i];
    const line = i + 1;
    const date = parseDate(cell(row, "date"), opts.dateOrder);
    if (!date) {
      skipped.push({ line, problem: "date" });
      continue;
    }
    const name = cell(row, "exercise");
    if (!name) {
      skipped.push({ line, problem: "exercise_empty" });
      continue;
    }
    const manual = Object.hasOwn(opts.manual, name) ? opts.manual[name] : null;
    const exerciseId = manual && library.get(manual) ? manual : match(name);
    if (!exerciseId) {
      unmatched.set(name, (unmatched.get(name) ?? 0) + 1);
      skipped.push({ line, problem: "exercise_unmatched" });
      continue;
    }
    const repsRaw = cell(row, "reps");
    const reps = repsRaw === "" ? null : parseDecimal(repsRaw);
    if (reps === null || !Number.isInteger(reps) || reps < 0 || reps > 10_000) {
      skipped.push({ line, problem: "reps" });
      continue;
    }
    const weightRaw = cell(row, "weight");
    let weightG: number | null = null;
    let enteredValue: number | null = null;
    let enteredUnit: Unit | null = null;
    if (weightRaw !== "") {
      // "80kg" أو "80 kg": الوحدة الملتصقة بالرقم تُقرأ منه.
      const m = /^([0-9٠-٩۰-۹.,٫٬]+)\s*([^\d\s].*)?$/.exec(weightRaw);
      const value = m ? parseDecimal(m[1]) : null;
      const unitRaw = cell(row, "unit") || (m?.[2] ?? "");
      const unit = unitRaw === "" ? opts.defaultUnit : parseUnit(unitRaw);
      if (unit === null) {
        skipped.push({ line, problem: "unit" });
        continue;
      }
      if (value === null || value < 0) {
        skipped.push({ line, problem: "weight" });
        continue;
      }
      const grams = toGrams(value, unit);
      if (grams > 1_000_000) {
        skipped.push({ line, problem: "weight" });
        continue;
      }
      weightG = grams;
      enteredValue = value;
      enteredUnit = unit;
    }
    out.push({ line, date, exerciseId, weightG, enteredValue, enteredUnit, reps });
  }
  const dates = [...new Set(out.map((r) => r.date))].sort();
  return {
    rows: out,
    skipped,
    unmatched: [...unmatched].map(([name, n]) => ({ name, rows: n })).sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name)),
    sessions: dates.length,
    dateRange: dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null,
  };
}

const WEIGHTED: readonly LoadType[] = ["barbell_total", "dumbbell_each", "machine", "cable", "bodyweight", "bodyweight_plus", "assisted", "band"];

/**
 * يحفظ الصفوف الصالحة: جلسة منتهية لكل تاريخ (منتصف نهار ذلك اليوم محليًا) ومجموعاتها، في معاملة واحدة،
 * ويسجّل ما أضافه للتراجع. الملف لا يحمل أوقاتًا، فترتيب المجموعات هو ترتيب الصفوف.
 */
export async function commitCsv(
  repo: Repo,
  userId: string,
  dry: CsvDryRun,
  library: LibraryLike,
  o: { title: string; fileName: string; now?: () => Date },
): Promise<{ sessions: number; sets: number }> {
  const now = o.now ?? (() => new Date());
  const byDate = new Map<string, ParsedRow[]>();
  for (const r of dry.rows) {
    const list = byDate.get(r.date);
    if (list) list.push(r);
    else byDate.set(r.date, [r]);
  }
  const sessionIds: string[] = [];
  const setIds: string[] = [];
  await repo.db.transaction("rw", repo.db.tables, async () => {
    for (const [date, list] of [...byDate].sort((a, b) => a[0].localeCompare(b[0]))) {
      const [y, m, d] = date.split("-").map(Number);
      const start = new Date(y, m - 1, d, 12, 0, 0);
      const session = await repo.createRecord("sessions", userId, {
        programId: null,
        dayId: null,
        weekIndex: null,
        title: o.title,
        startedAt: start.toISOString(),
        endedAt: new Date(start.getTime() + list.length * 60_000).toISOString(),
        status: "done",
        gymId: null,
        readiness: null,
      });
      sessionIds.push(session.id);
      const counters = new Map<string, number>();
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        const entryType = library.get(r.exerciseId)?.loadType ?? "machine";
        const index = counters.get(r.exerciseId) ?? 0;
        counters.set(r.exerciseId, index + 1);
        const set = await repo.logSet({
          sessionId: session.id,
          exerciseId: r.exerciseId,
          setIndex: index,
          kind: "work",
          loadType: WEIGHTED.includes(entryType) ? entryType : "machine",
          weightG: r.weightG,
          enteredValue: r.enteredValue,
          enteredUnit: r.enteredUnit,
          reps: r.reps,
          gymId: null,
          performedAt: new Date(start.getTime() + i * 60_000).toISOString(),
        });
        setIds.push(set.id);
      }
    }
    if (sessionIds.length) {
      await rememberImport(repo, userId, { at: now().toISOString(), source: "csv", fileName: o.fileName.slice(0, 120), ids: { sessions: sessionIds, sets: setIds }, count: sessionIds.length + setIds.length, undoneAt: null });
    }
  });
  return { sessions: sessionIds.length, sets: setIds.length };
}
