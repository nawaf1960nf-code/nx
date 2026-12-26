import type { SyncTableName } from "@/lib/domain/types";
import {
  SyncNetworkError,
  type PullResult,
  type PushItem,
  type PushResult,
  type SyncTransport,
  type WireRecord,
} from "./types";

/**
 * سيرفر وهمي في الذاكرة بنفس قواعد السيرفر الحقيقي (دالة sync_push في ترحيلات سوبابيس):
 * معرّف فريد لكل سجل، رقم نسخة يزيد مع كل كتابة، سجل للعمليات المطبقة يجعل إعادة الإرسال بلا أثر،
 * وفحص baseServerRev لكشف التعارض. يُستخدم في الاختبارات وفي التشغيل التجريبي بدون حساب.
 */

interface ServerRow {
  table: SyncTableName;
  userId: string;
  record: WireRecord;
  serverRev: number;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export class MemoryServer {
  private seq = 0;
  private readonly rows = new Map<string, ServerRow>();
  /** `${table}:${id}:${deviceId}:${rev}` → نسخة السيرفر التي طُبقت عندها العملية. */
  private readonly ops = new Map<string, number>();
  /** عدد مرات تطبيق كل عملية فعليًا (للاختبار: يجب ألا يتجاوز 1). */
  readonly applyCount = new Map<string, number>();
  /** طلبات تأخرت في الشبكة وستصل لاحقًا (إعادة ترتيب). */
  private delayed: { userId: string; batch: PushItem[] }[] = [];

  push(userId: string, batch: PushItem[]): PushResult[] {
    return batch.map((item) => this.pushOne(userId, clone(item)));
  }

  private pushOne(userId: string, item: PushItem): PushResult {
    const { table, record } = item;
    const id = record.id;
    const key = `${table}:${id}`;
    if (record.userId !== userId) return { table, id, status: "rejected", error: "forbidden: record belongs to another user" };
    const opKey = `${key}:${record.deviceId}:${record.rev}`;
    const cur = this.rows.get(key);
    if (cur && cur.userId !== userId) return { table, id, status: "rejected", error: "23505: id already used" };

    const appliedAt = this.ops.get(opKey);
    if (appliedAt !== undefined) {
      if (!cur || cur.serverRev === appliedAt) return { table, id, status: "ok", serverRev: appliedAt };
      return { table, id, status: "ok", serverRev: appliedAt, current: { record: clone(cur.record), serverRev: cur.serverRev } };
    }

    const sameDeviceNewer = cur !== undefined && cur.record.deviceId === record.deviceId && record.rev > cur.record.rev;
    if (!cur || sameDeviceNewer || item.baseServerRev === cur.serverRev) {
      if (cur && table === "setRevisions") {
        return { table, id, status: "conflict", serverRev: cur.serverRev, serverRecord: clone(cur.record) };
      }
      const serverRev = ++this.seq;
      const stored: WireRecord = { ...record, sync: "synced", baseServerRev: serverRev };
      this.rows.set(key, { table, userId, record: stored, serverRev });
      this.ops.set(opKey, serverRev);
      this.applyCount.set(opKey, (this.applyCount.get(opKey) ?? 0) + 1);
      return { table, id, status: "ok", serverRev };
    }
    return { table, id, status: "conflict", serverRev: cur.serverRev, serverRecord: clone(cur.record) };
  }

  pull(userId: string, since: number, limit = 500): PullResult {
    const all = [...this.rows.values()]
      .filter((r) => r.userId === userId && r.serverRev > since)
      .sort((a, b) => a.serverRev - b.serverRev);
    const page = all.slice(0, limit);
    return {
      changes: page.map((r) => ({ table: r.table, record: clone(r.record), serverRev: r.serverRev })),
      cursor: page.length ? page[page.length - 1].serverRev : since,
      hasMore: all.length > page.length,
    };
  }

  delay(userId: string, batch: PushItem[]): void {
    this.delayed.push({ userId, batch: clone(batch) });
  }

  /** يوصل الطلبات المتأخرة الآن (بعد طلبات أحدث منها). */
  deliverDelayed(): number {
    const pending = this.delayed;
    this.delayed = [];
    for (const d of pending) this.push(d.userId, d.batch);
    return pending.length;
  }

  get delayedCount(): number {
    return this.delayed.length;
  }

  /* ---------- للاختبارات ---------- */

  get(table: SyncTableName, id: string): WireRecord | undefined {
    const row = this.rows.get(`${table}:${id}`);
    return row ? clone(row.record) : undefined;
  }

  list(table: SyncTableName, userId?: string): WireRecord[] {
    return [...this.rows.values()].filter((r) => r.table === table && (!userId || r.userId === userId)).map((r) => clone(r.record));
  }

  get size(): number {
    return this.rows.size;
  }
}

/**
 * أعطال الشبكة التي يمكن حقنها:
 * - drop_before: الطلب لم يصل السيرفر.
 * - drop_after: السيرفر طبّق الكتابة لكن الرد ضاع (أخطر حالة: العميل لا يعرف).
 * - timeout: العميل استسلم؛ الطلب قد يكون وصل أو لا.
 * - duplicate: الشبكة سلّمت الطلب مرتين.
 * - reorder: الطلب تأخر وسيصل بعد طلبات أحدث منه؛ العميل يرى فشلًا الآن.
 * - hang: الطلب معلّق بلا رد (يُستخدم لمحاكاة إغلاق التطبيق وسط الرفع). `applied` يحدد هل وصل السيرفر.
 */
export type Fault =
  | "none"
  | "drop_before"
  | "drop_after"
  | "timeout_before"
  | "timeout_after"
  | "duplicate"
  | "reorder"
  | "hang_before"
  | "hang_after";

export interface MemoryTransportOptions {
  /** يُستدعى قبل كل طلب ليقرر العطل. الافتراضي: لا أعطال. */
  nextFault?: (op: "push" | "pull") => Fault;
}

export class MemoryServerTransport implements SyncTransport {
  online = true;
  private hanging: ((err: Error) => void)[] = [];
  private hangWaiters: (() => void)[] = [];

  constructor(
    private readonly server: MemoryServer,
    private readonly userId: string,
    private readonly opts: MemoryTransportOptions = {},
  ) {}

  private fault(op: "push" | "pull"): Fault {
    if (!this.online) return "drop_before";
    return this.opts.nextFault?.(op) ?? "none";
  }

  private hang<T>(): Promise<T> {
    return new Promise<T>((_, reject) => {
      this.hanging.push(reject);
      this.hangWaiters.splice(0).forEach((w) => w());
    });
  }

  /** عدد الطلبات المعلقة الآن. */
  get hangingCount(): number {
    return this.hanging.length;
  }

  /** ينتظر إلى أن يتعلق طلب (للاختبار: «اقتل التطبيق الآن»). */
  whenHanging(): Promise<void> {
    if (this.hanging.length > 0) return Promise.resolve();
    return new Promise((resolve) => this.hangWaiters.push(resolve));
  }

  /** يفشل كل الطلبات المعلقة (انقطع الاتصال). */
  abortHanging(): void {
    this.hanging.splice(0).forEach((reject) => reject(new SyncNetworkError("connection aborted")));
  }

  async push(batch: PushItem[]): Promise<PushResult[]> {
    await Promise.resolve();
    const fault = this.fault("push");
    switch (fault) {
      case "drop_before":
        throw new SyncNetworkError("request never reached the server");
      case "timeout_before":
        throw new SyncNetworkError("timeout");
      case "drop_after":
        this.server.push(this.userId, batch);
        throw new SyncNetworkError("response lost");
      case "timeout_after":
        this.server.push(this.userId, batch);
        throw new SyncNetworkError("timeout");
      case "reorder":
        this.server.delay(this.userId, batch);
        throw new SyncNetworkError("timeout (request still in flight)");
      case "duplicate": {
        const first = this.server.push(this.userId, batch);
        this.server.push(this.userId, batch);
        return first;
      }
      case "hang_before":
        return this.hang();
      case "hang_after":
        this.server.push(this.userId, batch);
        return this.hang();
      default:
        return this.server.push(this.userId, batch);
    }
  }

  async pull(since: number, limit?: number): Promise<PullResult> {
    await Promise.resolve();
    const fault = this.fault("pull");
    if (fault !== "none" && fault !== "duplicate") {
      if (fault === "hang_before" || fault === "hang_after") return this.hang();
      throw new SyncNetworkError(fault);
    }
    return this.server.pull(this.userId, since, limit);
  }
}
