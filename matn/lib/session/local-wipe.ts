import type { MatnDB } from "@/lib/db/db";
import { GUEST_USER_ID } from "@/lib/db/schema";
import { SYNC_TABLES } from "@/lib/domain/types";

/**
 * يمسح نسخة هذا الجهاز لحساب محذوف. يُستدعى فقط بعد أن يؤكد السيرفر حذف الحساب
 * (قاعدة المشروع: لا حذف محلي قبل تأكيد السيرفر). بيانات الضيف وأي حساب آخر على الجهاز لا تُمس.
 */
export async function wipeLocalAccountData(db: MatnDB, userId: string): Promise<number> {
  if (!userId || userId === GUEST_USER_ID) throw new Error("wipeLocalAccountData needs a real account id");
  return db.transaction("rw", db.tables, async () => {
    let removed = 0;
    for (const name of SYNC_TABLES) removed += await db.table(name).where("userId").equals(userId).delete();
    removed += await db.outbox.where("userId").equals(userId).delete();
    removed += await db.conflicts.where("userId").equals(userId).delete();
    removed += await db.backups.where("userId").equals(userId).delete();
    const keys = (await db.meta.toCollection().primaryKeys()).filter((k) => typeof k === "string" && k.endsWith(`:${userId}`));
    await db.meta.bulkDelete(keys);
    return removed;
  });
}
