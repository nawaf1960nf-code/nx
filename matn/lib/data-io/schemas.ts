/**
 * تحقق صارم من ملف التصدير قبل أن يلمس القاعدة. كل جدول له مخطط بحقوله المعروفة فقط:
 * أي حقل غير معروف يُسقط، وأي قيمة خارج نوعها أو حدّها ترفض الملف كله (لا استيراد جزئي لملف فاسد).
 * الأجزاء الحرة (البرنامج، extra، details، قبل/بعد) تمر من «JSON آمن»: عمق وحجم محدودان وبلا مفاتيح
 * __proto__ / constructor / prototype.
 */
import { z } from "zod";
import { SYNC_TABLES, type SyncTableName } from "@/lib/domain/types";

export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
export const MAX_RECORDS_PER_TABLE = 200_000;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_DEPTH = 24;

export type ImportErrorCode = "too_large" | "not_json" | "forbidden_key" | "too_deep" | "not_export" | "newer_version" | "invalid_record" | "too_many";

export class ImportError extends Error {
  constructor(
    public readonly code: ImportErrorCode,
    /** مسار أول مشكلة (اسم الجدول ورقم السجل والحقل) بلا أي قيمة من الملف. */
    public readonly where: string = "",
  ) {
    super(`import: ${code}${where ? ` at ${where}` : ""}`);
    this.name = "ImportError";
  }
}

/** يمشي على القيمة كلها: يرفض المفاتيح الخطرة والعمق الزائد. يرجع القيمة نفسها. */
export function assertSafeJson(value: unknown, depth = 0, path = ""): void {
  if (depth > MAX_DEPTH) throw new ImportError("too_deep", path);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) assertSafeJson(value[i], depth + 1, `${path}[${i}]`);
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) throw new ImportError("forbidden_key", path);
      assertSafeJson((value as Record<string, unknown>)[key], depth + 1, path ? `${path}.${key.slice(0, 40)}` : key.slice(0, 40));
    }
  }
}

/** يقرأ نص الملف: حد الحجم ثم JSON ثم فحص المفاتيح. المفتاح __proto__ في JSON.parse خاصية عادية، ونرفضه قبل أي نسخ. */
export function parseJsonSafely(text: string): unknown {
  if (text.length > MAX_IMPORT_BYTES) throw new ImportError("too_large");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ImportError("not_json");
  }
  assertSafeJson(value);
  return value;
}

const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_.:-]+$/);
const isoTime = z.string().min(10).max(40).refine((s) => !Number.isNaN(Date.parse(s)));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().max(max);
const nullable = <T extends z.ZodType>(s: T) => s.nullable();
const optNullable = <T extends z.ZodType>(s: T) => s.nullable().optional();
const safeJson = z.unknown().superRefine((v, ctx) => {
  try {
    assertSafeJson(v);
  } catch {
    ctx.addIssue({ code: "custom", message: "unsafe" });
  }
});
const jsonObject = z.record(z.string().max(120), safeJson);

const meta = {
  id,
  userId: text(64),
  createdAt: isoTime,
  updatedAt: isoTime,
  deviceId: text(64).default(""),
  rev: z.number().int().min(0).max(1_000_000_000),
  baseServerRev: z.number().int().min(0).nullable().default(null),
  deletedAt: nullable(isoTime),
  sync: z.enum(["local", "synced", "conflict", "error"]).default("local"),
};

const loadType = z.enum(["barbell_total", "dumbbell_each", "machine", "cable", "bodyweight", "bodyweight_plus", "assisted", "band", "time", "distance"]);
const unit = z.enum(["kg", "lb"]);
const score = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const readiness = z.object({ sleep: score, fatigue: score, soreness: score });
const nonNeg = z.number().finite().min(0).max(1_000_000_000);

export const TABLE_SCHEMAS = {
  sessions: z.object({
    ...meta,
    programId: nullable(text(120)),
    dayId: nullable(text(120)),
    weekIndex: nullable(z.number().int().min(0).max(1000)),
    title: text(200),
    startedAt: isoTime,
    endedAt: nullable(isoTime),
    status: z.enum(["active", "done", "abandoned"]),
    gymId: nullable(id),
    readiness: nullable(readiness),
    note: text(2000).optional(),
  }),
  sets: z.object({
    ...meta,
    sessionId: id,
    exerciseId: text(120).min(1),
    itemId: nullable(text(120)),
    blockId: nullable(text(120)),
    setIndex: z.number().int().min(0).max(100_000),
    kind: z.enum(["warmup", "work"]),
    loadType,
    weightG: nullable(z.number().int().min(0).max(1_000_000)),
    enteredValue: nullable(z.number().finite().min(0).max(1_000_000)),
    enteredUnit: nullable(unit),
    reps: nullable(z.number().int().min(0).max(10_000)),
    rir: nullable(nonNeg),
    durationSec: nullable(nonNeg),
    distanceM: nullable(nonNeg),
    machineLabel: nullable(text(120)),
    gymId: nullable(id),
    performedAt: isoTime,
    isPR: z.boolean().optional(),
  }),
  setRevisions: z.object({ ...meta, setId: id, at: isoTime, before: jsonObject, after: jsonObject }),
  bodyMetrics: z.object({
    ...meta,
    date: isoDate,
    measuredAt: isoTime,
    weightG: nullable(z.number().int().min(0).max(500_000)),
    measurementsMm: z.partialRecord(z.enum(["chest", "waist", "hips", "thigh", "arm", "calf", "neck", "shoulders"]), z.number().finite().min(0).max(5000)),
    bodyFatPermille: nullable(z.number().int().min(0).max(1000)),
    note: text(2000).optional(),
  }),
  cycleLogs: z.object({ ...meta, date: isoDate, kind: z.enum(["period_start", "period_end", "symptom", "note"]), flow: score.optional(), note: text(2000).optional() }),
  gyms: z.object({
    ...meta,
    name: text(120),
    unit: nullable(unit),
    barWeightsG: z.array(z.number().int().min(0).max(1_000_000)).max(50),
    platesG: z.array(z.number().int().min(0).max(1_000_000)).max(100),
    note: text(2000).optional(),
  }),
  userPrograms: z.object({
    ...meta,
    // البرنامج بنية عميقة يتحقق منها المحرك عند العرض؛ هنا نضمن شكله العام وحجمه وأنه JSON آمن.
    program: z
      .looseObject({ id: text(120).min(1), title: z.object({ ar: text(200), en: text(200) }), days: z.array(safeJson).max(60), phases: z.array(safeJson).max(60), weeks: z.number().int().min(1).max(520) })
      .superRefine((v, ctx) => {
        try {
          assertSafeJson(v);
          if (JSON.stringify(v).length > 600_000) ctx.addIssue({ code: "custom", message: "too large" });
        } catch {
          ctx.addIssue({ code: "custom", message: "unsafe" });
        }
      }),
    active: z.boolean(),
    startedOn: nullable(isoDate),
    weekOrder: nullable(z.array(nullable(text(120))).max(14)),
  }),
  nutritionLogs: z.object({
    ...meta,
    date: isoDate,
    loggedAt: isoTime,
    kind: z.enum(["protein", "water", "calories", "meal"]),
    amount: z.number().finite().min(0).max(1_000_000),
    unit: z.enum(["g", "ml", "kcal", "count"]),
    note: text(2000).optional(),
  }),
  readinessLogs: z.object({ ...meta, date: isoDate, readiness, sessionId: nullable(id) }),
  fitnessTests: z.object({
    ...meta,
    testId: text(60).min(1),
    performedAt: isoTime,
    value: z.number().finite().min(0).max(1_000_000_000),
    unit: text(20),
    details: z.record(z.string().max(60), z.union([z.number().finite(), text(200)])).optional(),
  }),
  settings: z.object({
    ...meta,
    unit,
    locale: z.enum(["ar", "en"]),
    sex: nullable(z.enum(["male", "female"])),
    digits: z.enum(["latin", "arab"]),
    kgDisplayStep: z.union([z.literal(0.25), z.literal(0.5)]),
    barWeightG: z.number().int().min(0).max(1_000_000),
    platesG: z.array(z.number().int().min(0).max(1_000_000)).max(100),
    defaultGymId: optNullable(id).transform((v) => v ?? null),
    extra: jsonObject.refine((v) => JSON.stringify(v).length <= 200_000),
  }),
} satisfies Record<SyncTableName, z.ZodType>;

const header = z.looseObject({
  format: z.literal("matn-export"),
  version: z.literal(1),
  schemaVersion: z.number().int().min(1).max(10_000),
  exportedAt: isoTime,
  userId: text(64),
  tables: z.looseObject({}),
});

export type AnyImportRecord = { id: string; userId: string; createdAt: string; updatedAt: string; deviceId: string; rev: number; baseServerRev: number | null; deletedAt: string | null; sync: string } & Record<string, unknown>;

export interface ValidBundle {
  schemaVersion: number;
  exportedAt: string;
  /** صاحب الملف كما كُتب فيه. للمعلومية فقط: السجلات تُنسب دائمًا للمستخدم الحالي. */
  fileUserId: string;
  tables: Record<SyncTableName, AnyImportRecord[]>;
}

/** يتحقق من الملف كله. `currentSchema` رقم مخطط القاعدة المحلية: ملف أحدث منه يُرفض. */
export function validateBundle(value: unknown, currentSchema: number): ValidBundle {
  const head = header.safeParse(value);
  if (!head.success) throw new ImportError("not_export", head.error.issues[0]?.path.join(".") ?? "");
  if (head.data.schemaVersion > currentSchema) throw new ImportError("newer_version");
  const rawTables = head.data.tables as Record<string, unknown>;
  const tables = {} as Record<SyncTableName, AnyImportRecord[]>;
  for (const name of SYNC_TABLES) {
    // لا نقرأ إلا المفاتيح المعروفة، وبـ hasOwn حتى لا يمر شيء من السلسلة الأولية.
    const rows = Object.hasOwn(rawTables, name) ? rawTables[name] : [];
    if (!Array.isArray(rows)) throw new ImportError("not_export", `tables.${name}`);
    if (rows.length > MAX_RECORDS_PER_TABLE) throw new ImportError("too_many", `tables.${name}`);
    const schema = TABLE_SCHEMAS[name] as z.ZodType;
    const seen = new Set<string>();
    const out: AnyImportRecord[] = [];
    for (let i = 0; i < rows.length; i++) {
      const parsed = schema.safeParse(rows[i]);
      if (!parsed.success) throw new ImportError("invalid_record", `tables.${name}[${i}].${parsed.error.issues[0]?.path.join(".") ?? ""}`);
      const rec = parsed.data as AnyImportRecord;
      if (seen.has(rec.id)) throw new ImportError("invalid_record", `tables.${name}[${i}].id`);
      seen.add(rec.id);
      out.push(rec);
    }
    tables[name] = out;
  }
  return { schemaVersion: head.data.schemaVersion, exportedAt: head.data.exportedAt, fileUserId: head.data.userId, tables };
}
