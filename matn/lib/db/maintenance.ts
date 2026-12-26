import type { Repo } from "./repo";
import { GUEST_USER_ID } from "./schema";
import { requestPersistentStorage } from "./storage";

export interface MaintenanceReport {
  persisted: boolean | null;
  backedUp: boolean;
  purged: number;
}

/**
 * يُستدعى مرة عند فتح التطبيق (وبعد تسجيل الدخول):
 * يطلب تخزينًا دائمًا، يأخذ النسخة الاحتياطية اليومية، ويمسح المحذوفات الأقدم من 30 يومًا المؤكدة من السيرفر.
 * كل خطوة مستقلة: فشل واحدة لا يوقف الباقي ولا يوقف التطبيق.
 */
export async function runStartupMaintenance(repo: Repo, userId: string): Promise<MaintenanceReport> {
  const report: MaintenanceReport = { persisted: null, backedUp: false, purged: 0 };
  report.persisted = await requestPersistentStorage();
  try {
    report.backedUp = (await repo.runDailyBackup(userId)) !== null;
  } catch {
    // مساحة التخزين ممتلئة مثلًا: التطبيق يكمل، والنسخة تُحاول غدًا.
  }
  if (userId !== GUEST_USER_ID) {
    try {
      report.purged = await repo.purgeDeleted();
    } catch {
      // لا شيء يُمسح؛ لا ضرر.
    }
  }
  return report;
}
