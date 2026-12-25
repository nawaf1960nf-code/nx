import Dexie, { type Table } from "dexie";
import type {
  BackupSnapshot,
  ConflictRecord,
  MetaRow,
  OutboxEntry,
  SyncRecordMap,
  SyncTableName,
} from "@/lib/domain/types";
import { DEFAULT_DB_NAME, MIGRATIONS, type Migration } from "./schema";

/** القاعدة المحلية. لا تكتب فيها مباشرة من الواجهة؛ الكتابة كلها عبر `createRepo`. */
export class MatnDB extends Dexie {
  sessions!: Table<SyncRecordMap["sessions"], string>;
  sets!: Table<SyncRecordMap["sets"], string>;
  setRevisions!: Table<SyncRecordMap["setRevisions"], string>;
  bodyMetrics!: Table<SyncRecordMap["bodyMetrics"], string>;
  cycleLogs!: Table<SyncRecordMap["cycleLogs"], string>;
  gyms!: Table<SyncRecordMap["gyms"], string>;
  userPrograms!: Table<SyncRecordMap["userPrograms"], string>;
  nutritionLogs!: Table<SyncRecordMap["nutritionLogs"], string>;
  readinessLogs!: Table<SyncRecordMap["readinessLogs"], string>;
  fitnessTests!: Table<SyncRecordMap["fitnessTests"], string>;
  settings!: Table<SyncRecordMap["settings"], string>;
  outbox!: Table<OutboxEntry, string>;
  conflicts!: Table<ConflictRecord, string>;
  meta!: Table<MetaRow, string>;
  backups!: Table<BackupSnapshot, string>;

  constructor(name: string = DEFAULT_DB_NAME, migrations: readonly Migration[] = MIGRATIONS) {
    super(name);
    for (const m of migrations) {
      const v = this.version(m.version).stores(m.stores);
      if (m.upgrade) v.upgrade(m.upgrade);
    }
  }

  /** وصول مكتوب النوع لجدول قابل للمزامنة باسمه. */
  syncTable<K extends SyncTableName>(name: K): Table<SyncRecordMap[K], string> {
    return this.table(name) as Table<SyncRecordMap[K], string>;
  }
}

let singleton: MatnDB | null = null;

/** القاعدة الوحيدة للتطبيق (في المتصفح فقط). */
export function getDb(): MatnDB {
  if (typeof indexedDB === "undefined") {
    throw new Error("IndexedDB is not available (getDb must run in the browser)");
  }
  singleton ??= new MatnDB();
  return singleton;
}
