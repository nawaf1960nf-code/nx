import type { Page } from "@playwright/test";

/**
 * يمنع فتح دليل التثبيت تلقائيًا (مشروع الجوال يستخدم هوية آيفون) حتى لا يغطي الشاشة،
 * ويتخطى تحويل الزائر الجديد إلى أسئلة البداية (اختباراتها في onboarding.spec.ts تمرّر onboarding: true).
 */
export async function quiet(page: Page, opts: { onboarding?: boolean } = {}): Promise<void> {
  await page.addInitScript((skipOnboarding) => {
    try {
      window.localStorage.setItem("matn-install-dismissed", "1");
      if (skipOnboarding) window.localStorage.setItem("matn-onboarding-skip", "1");
    } catch {
      /* لا تخزين */
    }
  }, !opts.onboarding);
}

const NOW = () => new Date().toISOString();

export function syncMeta(id: string, extra: Record<string, unknown> = {}) {
  return { id, userId: "guest", createdAt: NOW(), updatedAt: NOW(), deviceId: "e2e-device", rev: 1, baseServerRev: null, deletedAt: null, sync: "local", ...extra };
}

export function setRecord(id: string, exerciseId: string, weightG: number, reps: number, performedAt: string, extra: Record<string, unknown> = {}) {
  return {
    ...syncMeta(id),
    sessionId: `session-${performedAt.slice(0, 10)}`,
    exerciseId,
    itemId: null,
    blockId: null,
    setIndex: 0,
    kind: "work",
    loadType: "machine",
    weightG,
    enteredValue: weightG / 1000,
    enteredUnit: "kg",
    reps,
    rir: 2,
    durationSec: null,
    distanceM: null,
    machineLabel: null,
    gymId: null,
    performedAt,
    ...extra,
  };
}

/** يكتب صفوفًا في قاعدة التطبيق المحلية مباشرة (IndexedDB «matn») بعد أن يفتحها التطبيق. */
export async function putRows(page: Page, table: string, rows: readonly Record<string, unknown>[]): Promise<void> {
  await page.evaluate(
    async ({ table, rows }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("matn");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(table, "readwrite");
        for (const row of rows) tx.objectStore(table).put(row);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { table, rows: rows as Record<string, unknown>[] },
  );
}

export async function readRow(page: Page, table: string, key: string): Promise<Record<string, unknown> | undefined> {
  return page.evaluate(
    async ({ table, key }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("matn");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const row = await new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const request = db.transaction(table).objectStore(table).get(key);
        request.onsuccess = () => resolve(request.result as Record<string, unknown> | undefined);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return row;
    },
    { table, key },
  );
}

/** ينتظر أن تُفتح القاعدة المحلية (مزوّد البيانات يفتحها عند التركيب). */
export async function dbReady(page: Page): Promise<void> {
  await page.waitForFunction(async () => (await indexedDB.databases()).some((db) => db.name === "matn"));
  await page.waitForTimeout(300);
}
