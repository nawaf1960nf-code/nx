import type { SyncTableName } from "@/lib/domain/types";
import type { WireRecord } from "./types";

/**
 * التحويل بين شكل السجل المحلي (camelCase) وصف جدول السيرفر (snake_case).
 * الجداول المهمة لها أعمدة حقيقية؛ الباقي يُخزَّن في `user_records` كـ JSON تحت `kind`.
 * دوال صافية حتى تُختبر بدون سيرفر.
 */

export type ServerRow = Record<string, unknown>;

interface TableSpec {
  serverTable: string;
  /** للجداول العامة: اسم الجدول المحلي يُخزن في عمود kind. */
  kind?: string;
  /** حقل محلي → عمود. */
  columns?: Record<string, string>;
  /** حقول وقت تُوحَّد صيغتها عند القراءة (بوستجرس يرجع +00:00 بدل Z). */
  timestamps?: string[];
  /** حقول اختيارية: null من السيرفر = غير موجود محليًا. */
  optional?: string[];
}

const META_COLUMNS: Record<string, string> = {
  id: "id",
  userId: "user_id",
  deviceId: "device_id",
  rev: "client_rev",
  createdAt: "created_at",
  updatedAt: "updated_at",
  deletedAt: "deleted_at",
};
const META_TIMESTAMPS = ["createdAt", "updatedAt", "deletedAt"];
const LOCAL_ONLY = new Set(["sync", "baseServerRev"]);

const generic = (kind: SyncTableName): TableSpec => ({ serverTable: "user_records", kind });

export const TABLE_SPECS: Record<SyncTableName, TableSpec> = {
  sessions: {
    serverTable: "workout_sessions",
    columns: {
      programId: "program_id",
      dayId: "day_id",
      weekIndex: "week_index",
      title: "title",
      startedAt: "started_at",
      endedAt: "ended_at",
      status: "status",
      gymId: "gym_id",
      readiness: "readiness",
      note: "note",
    },
    timestamps: ["startedAt", "endedAt"],
    optional: ["note"],
  },
  sets: {
    serverTable: "set_logs",
    columns: {
      sessionId: "session_id",
      exerciseId: "exercise_id",
      itemId: "item_id",
      blockId: "block_id",
      setIndex: "set_index",
      kind: "kind",
      loadType: "load_type",
      weightG: "weight_g",
      enteredValue: "entered_value",
      enteredUnit: "entered_unit",
      reps: "reps",
      rir: "rir",
      durationSec: "duration_sec",
      distanceM: "distance_m",
      machineLabel: "machine_label",
      gymId: "gym_id",
      performedAt: "performed_at",
      isPR: "is_pr",
    },
    timestamps: ["performedAt"],
    optional: ["isPR"],
  },
  setRevisions: {
    serverTable: "set_revisions",
    columns: { setId: "set_id", at: "at", before: "before_values", after: "after_values" },
    timestamps: ["at"],
  },
  bodyMetrics: {
    serverTable: "body_metrics",
    columns: {
      date: "measured_on",
      measuredAt: "measured_at",
      weightG: "weight_g",
      measurementsMm: "measurements_mm",
      bodyFatPermille: "body_fat_permille",
      note: "note",
    },
    timestamps: ["measuredAt"],
    optional: ["note"],
  },
  cycleLogs: {
    serverTable: "cycle_logs",
    columns: { date: "logged_on", kind: "kind", flow: "flow", note: "note" },
    optional: ["flow", "note"],
  },
  gyms: generic("gyms"),
  userPrograms: generic("userPrograms"),
  nutritionLogs: generic("nutritionLogs"),
  readinessLogs: generic("readinessLogs"),
  fitnessTests: generic("fitnessTests"),
  settings: generic("settings"),
};

function iso(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const t = Date.parse(value);
  return Number.isNaN(t) ? value : new Date(t).toISOString();
}

/** سجل محلي → صف السيرفر (بدون server_rev؛ السيرفر هو من يحدده). */
export function toServerRow(table: SyncTableName, record: WireRecord): ServerRow {
  const spec = TABLE_SPECS[table];
  const row: ServerRow = {};
  for (const [field, column] of Object.entries(META_COLUMNS)) row[column] = record[field] ?? null;
  if (spec.kind) {
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      if (key in META_COLUMNS || LOCAL_ONLY.has(key) || value === undefined) continue;
      data[key] = value;
    }
    row.kind = spec.kind;
    row.data = data;
    return row;
  }
  for (const [field, column] of Object.entries(spec.columns ?? {})) row[column] = record[field] ?? null;
  return row;
}

/** اسم الجدول المحلي لصف قادم من السيرفر، أو null إذا لا نعرفه (نسخة تطبيق أقدم من السيرفر). */
export function localTableOf(serverTable: string, row: ServerRow): SyncTableName | null {
  for (const [name, spec] of Object.entries(TABLE_SPECS) as [SyncTableName, TableSpec][]) {
    if (spec.serverTable !== serverTable) continue;
    if (!spec.kind || spec.kind === row.kind) return name;
  }
  return null;
}

/** صف السيرفر → سجل محلي. */
export function fromServerRow(table: SyncTableName, row: ServerRow): WireRecord {
  const spec = TABLE_SPECS[table];
  const serverRev = Number(row.server_rev ?? 0);
  const rec: Record<string, unknown> = {};
  if (spec.kind) Object.assign(rec, (row.data as Record<string, unknown> | null) ?? {});
  for (const [field, column] of Object.entries(META_COLUMNS)) rec[field] = row[column] ?? null;
  for (const [field, column] of Object.entries(spec.columns ?? {})) {
    const value = row[column] ?? null;
    if (value === null && spec.optional?.includes(field)) continue;
    rec[field] = value;
  }
  for (const field of [...META_TIMESTAMPS, ...(spec.timestamps ?? [])]) {
    if (rec[field] !== null && rec[field] !== undefined) rec[field] = iso(rec[field]);
  }
  rec.rev = Number(rec.rev ?? 0);
  rec.sync = "synced";
  rec.baseServerRev = serverRev;
  return rec as WireRecord;
}
