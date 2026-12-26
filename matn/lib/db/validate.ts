import { z } from "zod";
import type { ExportBundle } from "@/lib/domain/types";
import { SYNC_TABLES } from "@/lib/domain/types";
import { DataError } from "./errors";
import { SCHEMA_VERSION } from "./schema";

/** الحد الأدنى الذي يجب أن يحمله أي سجل مستورد؛ باقي الحقول تمر كما هي. */
const record = z.looseObject({
  id: z.string().min(1).max(64),
  userId: z.string().min(1).max(64),
  createdAt: z.string().min(10),
  updatedAt: z.string().min(10),
  rev: z.number().int().min(0),
  deletedAt: z.string().nullable(),
});

const tables = z.object(
  Object.fromEntries(SYNC_TABLES.map((name) => [name, z.array(record).default([])])) as Record<
    (typeof SYNC_TABLES)[number],
    z.ZodDefault<z.ZodArray<typeof record>>
  >,
);

const bundle = z.looseObject({
  format: z.literal("matn-export"),
  version: z.literal(1),
  schemaVersion: z.number().int().min(1),
  exportedAt: z.string(),
  userId: z.string(),
  tables,
});

/** يتحقق من ملف التصدير قبل لمس القاعدة. ملف من نسخة أحدث من التطبيق يُرفض بدل أن يُفسَد. */
export function parseExportBundle(input: unknown): ExportBundle {
  let value = input;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      throw new DataError("invalid_backup", "backup file is not valid JSON");
    }
  }
  const parsed = bundle.safeParse(value);
  if (!parsed.success) {
    throw new DataError("invalid_backup", `backup file is not a valid export: ${parsed.error.issues[0]?.path.join(".")}`);
  }
  if (parsed.data.schemaVersion > SCHEMA_VERSION) {
    throw new DataError("invalid_backup", "backup file was made by a newer version of the app; update the app first");
  }
  return parsed.data as unknown as ExportBundle;
}
