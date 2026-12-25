/**
 * سفاري يمسح بيانات المواقع التي لا تُفتح مدة. نطلب «تخزينًا دائمًا» حيث يُدعم،
 * لكن الضمان الحقيقي هو نسخة الحساب: لذلك نزامن فورًا ونحذّر من السجلات غير المرفوعة.
 */

export interface StorageInfo {
  /** null = المتصفح لا يدعم السؤال. */
  persisted: boolean | null;
  usageBytes: number | null;
  quotaBytes: number | null;
}

/** يطلب من المتصفح عدم مسح بيانات الموقع تلقائيًا. آمن للاستدعاء في أي متصفح. */
export async function requestPersistentStorage(): Promise<boolean | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.persist) return null;
    if (navigator.storage.persisted && (await navigator.storage.persisted())) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function getStorageInfo(): Promise<StorageInfo> {
  const info: StorageInfo = { persisted: null, usageBytes: null, quotaBytes: null };
  try {
    if (typeof navigator === "undefined" || !navigator.storage) return info;
    if (navigator.storage.persisted) info.persisted = await navigator.storage.persisted();
    if (navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      info.usageBytes = est.usage ?? null;
      info.quotaBytes = est.quota ?? null;
    }
  } catch {
    // بعض المتصفحات ترمي في التصفح الخاص؛ نرجع المجهول.
  }
  return info;
}
