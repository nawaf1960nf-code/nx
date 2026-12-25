import type { SyncMeta, SyncTableName } from "@/lib/domain/types";

/** السجل كما يسافر بين الجهاز والسيرفر: نفس شكل السجل المحلي (حقلا sync وbaseServerRev يُتجاهلان). */
export type WireRecord = SyncMeta & Record<string, unknown>;

export interface PushItem {
  table: SyncTableName;
  record: WireRecord;
  /** نسخة السيرفر التي بُني عليها هذا التعديل، أو null إذا لم يُرفع السجل من قبل. */
  baseServerRev: number | null;
}

/**
 * تأكيد لكل سجل على حدة:
 * - ok: السيرفر عنده هذه النسخة (طُبقت الآن أو من محاولة سابقة). `current` يأتي فقط إذا جهاز آخر
 *   كتب فوقها بعدها؛ عندها نسخة السيرفر الحالية مرفقة.
 * - conflict: جهاز آخر عدّل السجل ولم يرَ هذا الجهاز تعديله. نسخة السيرفر مرفقة ولم يُكتب شيء.
 * - rejected: السيرفر رفض السجل (صلاحيات/بيانات غير صالحة). يبقى في الصندوق الصادر.
 */
export type PushResult =
  | { table: SyncTableName; id: string; status: "ok"; serverRev: number; current?: { record: WireRecord; serverRev: number } }
  | { table: SyncTableName; id: string; status: "conflict"; serverRev: number; serverRecord: WireRecord }
  | { table: SyncTableName; id: string; status: "rejected"; error: string };

export interface PullChange {
  table: SyncTableName;
  record: WireRecord;
  serverRev: number;
}

export interface PullResult {
  changes: PullChange[];
  /** أعلى نسخة سيرفر وصلت؛ تُمرَّر في السحب التالي. */
  cursor: number;
  hasMore: boolean;
}

/**
 * وسيلة النقل. العقد:
 * - push آمن للتكرار: إعادة إرسال نفس (id, deviceId, rev) لا تكرر ولا تغيّر شيئًا وترجع ok.
 * - إذا فشلت الشبكة ارمِ SyncNetworkError؛ المحرك يعتبر أن لا شيء تأكد ويعيد لاحقًا.
 * - إذا انتهت الجلسة ارمِ SyncAuthError.
 */
export interface SyncTransport {
  push(batch: PushItem[]): Promise<PushResult[]>;
  pull(since: number, limit?: number): Promise<PullResult>;
}

export class SyncNetworkError extends Error {
  constructor(message = "network unavailable") {
    super(message);
    this.name = "SyncNetworkError";
  }
}

export class SyncAuthError extends Error {
  constructor(message = "not authenticated") {
    super(message);
    this.name = "SyncAuthError";
  }
}

export interface SyncReport {
  pushed: number;
  pulled: number;
  conflicts: number;
  rejected: number;
  /** null = اكتملت الدورة. */
  error: "network" | "auth" | "unknown" | null;
  /** بنود بقيت في الصندوق الصادر بعد الدورة. */
  remaining: number;
}
