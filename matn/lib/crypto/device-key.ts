/**
 * المفتاح المفكوك على هذا الجهاز: كائن CryptoKey غير قابل للتصدير في قاعدة IndexedDB صغيرة مستقلة
 * (ليست قاعدة التمارين، فلا تدخل النسخ الاحتياطي ولا التصدير). يُمسح عند الخروج من الحساب.
 * `fingerprint` = نص المفتاح الملفوف على السيرفر وقت الفك: إذا تغيّر هناك (عبارة سر جديدة) يُطلب إدخالها هنا من جديد.
 */

export interface DeviceKey {
  key: CryptoKey;
  fingerprint: string;
}

export interface DeviceKeyStore {
  load(userId: string): Promise<DeviceKey | null>;
  save(userId: string, value: DeviceKey): Promise<void>;
  remove(userId: string): Promise<void>;
}

const DB_NAME = "matn-vault";
const STORE = "keys";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("indexeddb"));
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error("indexeddb"));
      tx.onabort = () => reject(tx.error ?? new Error("indexeddb"));
    });
  } finally {
    db.close();
  }
}

/** مخزن المتصفح. إذا IndexedDB محجوبة يبقى المفتاح في الذاكرة لهذه الجلسة فقط. */
export function browserDeviceKeyStore(): DeviceKeyStore {
  const memory = new Map<string, DeviceKey>();
  return {
    async load(userId) {
      try {
        return ((await run<DeviceKey | undefined>("readonly", (s) => s.get(userId) as IDBRequest<DeviceKey | undefined>)) ?? memory.get(userId)) ?? null;
      } catch {
        return memory.get(userId) ?? null;
      }
    },
    async save(userId, value) {
      memory.set(userId, value);
      try {
        await run("readwrite", (s) => s.put(value, userId));
      } catch {
        /* في الذاكرة فقط */
      }
    },
    async remove(userId) {
      memory.delete(userId);
      try {
        await run("readwrite", (s) => s.delete(userId));
      } catch {
        /* لا شيء محفوظ */
      }
    },
  };
}

export function memoryDeviceKeyStore(): DeviceKeyStore {
  const memory = new Map<string, DeviceKey>();
  return {
    load: async (userId) => memory.get(userId) ?? null,
    save: async (userId, value) => void memory.set(userId, value),
    remove: async (userId) => void memory.delete(userId),
  };
}
