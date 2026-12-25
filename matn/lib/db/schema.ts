import type { Transaction } from "dexie";

/**
 * مخطط القاعدة المحلية كترحيلات مرقّمة. القاعدة:
 * - لا تعدّل ترحيلًا نُشر؛ أضف رقمًا جديدًا في آخر القائمة.
 * - أي ترحيل يغيّر شكل السجلات لازم له `upgrade` واختبار يثبت أن الأعداد والقيم لم تتغير
 *   (انظر tests/unit/db-migration.test.ts).
 * - `stores` يذكر الجداول المتغيرة فقط؛ الباقي يبقى كما هو.
 */
export interface Migration {
  version: number;
  note: string;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => PromiseLike<unknown> | void;
}

/** فهارس مشتركة لكل جدول قابل للمزامنة. */
const SYNCABLE = "id, userId, [userId+sync], deletedAt";

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    note: "المخطط الأول: الجلسات والمجموعات وسجل التعديلات والصندوق الصادر والتعارضات",
    stores: {
      sessions: `${SYNCABLE}, [userId+status], [userId+startedAt]`,
      sets: `${SYNCABLE}, sessionId, [userId+exerciseId+performedAt]`,
      setRevisions: `${SYNCABLE}, setId`,
      bodyMetrics: `${SYNCABLE}, [userId+date]`,
      cycleLogs: `${SYNCABLE}, [userId+date]`,
      gyms: SYNCABLE,
      userPrograms: SYNCABLE,
      nutritionLogs: `${SYNCABLE}, [userId+date]`,
      readinessLogs: `${SYNCABLE}, [userId+date]`,
      fitnessTests: `${SYNCABLE}, [userId+testId]`,
      settings: SYNCABLE,
      outbox: "key, userId, [userId+nextAttemptAt]",
      conflicts: "id, userId, [table+recordId]",
      meta: "key",
      backups: "id, userId, [userId+createdAt]",
    },
  },
];

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
export const DEFAULT_DB_NAME = "matn";
export const GUEST_USER_ID = "guest";
