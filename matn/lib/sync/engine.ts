import type { ConflictRecord, OutboxEntry, SyncTableName } from "@/lib/domain/types";
import { SYNC_TABLES } from "@/lib/domain/types";
import type { MatnDB } from "@/lib/db/db";
import { newId, outboxKey, sameContent } from "@/lib/db/ids";
import { GUEST_USER_ID } from "@/lib/db/schema";
import {
  SyncAuthError,
  SyncNetworkError,
  type PullChange,
  type PushItem,
  type PushResult,
  type SyncReport,
  type SyncTransport,
  type WireRecord,
} from "./types";

/**
 * محرك المزامنة. مستقل عن وسيلة النقل، وكل حالته في القاعدة المحلية:
 * لو مات التطبيق في أي لحظة، محرك جديد يكمل من الصندوق الصادر بدون فقد ولا تكرار.
 *
 * القواعد التي لا تُكسر:
 * 1. بند الصندوق الصادر لا يُحذف إلا برد صريح من السيرفر لهذا السجل (ok أو conflict).
 * 2. التعارض لا يُحسم تلقائيًا: النسختان تُحفظان في `conflicts` والسجل المحلي يبقى كما هو.
 * 3. السحب لا يكتب فوق تعديل محلي لم يُرفع؛ يترك الحكم لرد السيرفر على رفع هذا التعديل.
 */

export interface SyncEngineOptions {
  db: MatnDB;
  transport: SyncTransport;
  /** معرّف الحساب. المحرك لا يرفع إلا سجلات هذا المستخدم. */
  userId: string;
  batchSize?: number;
  pullLimit?: number;
  now?: () => Date;
  random?: () => number;
  backoff?: { baseMs: number; maxMs: number };
  /** فترة المزامنة الدورية والتطبيق مفتوح. */
  intervalMs?: number;
}

type AnyRecord = WireRecord;

interface EngineState {
  lastSyncedAt?: string;
  lastError?: string | null;
  auth?: boolean;
}

const TABLE_ORDER = new Map<string, number>(SYNC_TABLES.map((t, i) => [t, i]));

export class SyncEngine {
  private readonly db: MatnDB;
  private readonly transport: SyncTransport;
  private readonly userId: string;
  private readonly batchSize: number;
  private readonly pullLimit: number;
  private readonly now: () => Date;
  private readonly random: () => number;
  private readonly backoff: { baseMs: number; maxMs: number };
  private readonly intervalMs: number;

  private disposed = false;
  private releaseOnDispose: (() => void) | null = null;
  private running: Promise<SyncReport> | null = null;
  private again = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private detach: (() => void) | null = null;

  constructor(opts: SyncEngineOptions) {
    if (!opts.userId || opts.userId === GUEST_USER_ID) throw new Error("SyncEngine needs a real account id; guests stay local");
    this.db = opts.db;
    this.transport = opts.transport;
    this.userId = opts.userId;
    this.batchSize = opts.batchSize ?? 50;
    this.pullLimit = opts.pullLimit ?? 500;
    this.now = opts.now ?? (() => new Date());
    this.random = opts.random ?? Math.random;
    this.backoff = opts.backoff ?? { baseMs: 2_000, maxMs: 5 * 60_000 };
    this.intervalMs = opts.intervalMs ?? 60_000;
  }

  /* ---------- التشغيل في المتصفح ---------- */

  /** يزامن الآن، وعند رجوع النت، وعند رجوع الصفحة للواجهة، وكل دقيقة. */
  start(): void {
    if (this.disposed || this.detach) return;
    const kick = () => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      void this.syncNow({ force: true });
    };
    const onVisible = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") kick();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("online", kick);
      window.addEventListener("pageshow", kick);
      window.addEventListener("focus", kick);
      document.addEventListener("visibilitychange", onVisible);
      this.detach = () => {
        window.removeEventListener("online", kick);
        window.removeEventListener("pageshow", kick);
        window.removeEventListener("focus", kick);
        document.removeEventListener("visibilitychange", onVisible);
      };
    } else {
      this.detach = () => {};
    }
    this.timer = setInterval(() => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      void this.syncNow();
    }, this.intervalMs);
    kick();
  }

  stop(): void {
    this.detach?.();
    this.detach = null;
    if (this.timer) clearInterval(this.timer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.timer = null;
    this.retryTimer = null;
  }

  /** يوقف المحرك نهائيًا: أي رد يصل بعدها يُتجاهل ولا يُكتب شيء (كأن التطبيق أُغلق). */
  dispose(): void {
    this.disposed = true;
    this.releaseOnDispose?.();
    this.stop();
  }

  /**
   * تبويبان مفتوحان لنفس الحساب: واحد فقط يزامن في اللحظة (Web Locks حيث يُدعم).
   * بدون القفل لا يضيع شيء (الرفع آمن للتكرار)، لكنه يوفر طلبات مكررة.
   */
  private async exclusive(fn: () => Promise<SyncReport>): Promise<SyncReport> {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (!locks?.request) return fn();
    const skipped: SyncReport = { pushed: 0, pulled: 0, conflicts: 0, rejected: 0, error: null, remaining: 0 };
    return locks.request(`matn-sync:${this.db.name}:${this.userId}`, { ifAvailable: true }, async (lock) => {
      if (!lock) return skipped; // تبويب آخر يزامن الآن
      // إذا أُوقف المحرك والطلب معلّق نحرر القفل فورًا ولا ننتظر الشبكة.
      const disposed = new Promise<SyncReport>((resolve) => {
        this.releaseOnDispose = () => resolve(skipped);
      });
      try {
        return await Promise.race([fn(), disposed]);
      } finally {
        this.releaseOnDispose = null;
      }
    });
  }

  /**
   * دورة كاملة: رفع ثم سحب. الاستدعاءات المتزامنة تتجمع في دورة واحدة.
   * `force` يتجاهل مهلة إعادة المحاولة (يُستخدم عند رجوع النت أو ضغط «زامن الآن»).
   */
  syncNow(o: { force?: boolean } = {}): Promise<SyncReport> {
    if (this.disposed) {
      return Promise.resolve({ pushed: 0, pulled: 0, conflicts: 0, rejected: 0, error: null, remaining: 0 });
    }
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      let report: SyncReport;
      try {
        do {
          this.again = false;
          report = await this.exclusive(() => this.cycle(o.force ?? false));
        } while (this.again && !this.disposed && report.error === null);
        return report;
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  /** يُستدعى بعد كل كتابة محلية (اختياري): يطلب مزامنة قريبة بدون انتظار الدقيقة. */
  notifyLocalWrite(): void {
    if (this.disposed) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    void this.syncNow();
  }

  /* ---------- الدورة ---------- */

  private async cycle(force: boolean): Promise<SyncReport> {
    const report: SyncReport = { pushed: 0, pulled: 0, conflicts: 0, rejected: 0, error: null, remaining: 0 };
    try {
      await this.pushAll(force, report);
      if (!this.disposed) await this.pullAll(report);
      // السحب قد يطلب إعادة رفع فورية لسجلات أجّل الحكم فيها.
      if (!this.disposed) await this.pushAll(false, report);
      if (!this.disposed) await this.saveState({ lastSyncedAt: this.now().toISOString(), lastError: null, auth: false });
    } catch (err) {
      report.error = err instanceof SyncAuthError ? "auth" : err instanceof SyncNetworkError ? "network" : "unknown";
      if (!this.disposed) {
        await this.saveState({ lastError: errorText(err), auth: report.error === "auth" }).catch(() => undefined);
        if (report.error !== "auth") this.scheduleRetry();
      }
    }
    if (!this.disposed) {
      report.remaining = await this.db.outbox.where("userId").equals(this.userId).count().catch(() => 0);
    }
    return report;
  }

  private scheduleRetry(): void {
    if (this.retryTimer || !this.detach) return; // فقط إذا المحرك شغّال بـ start()
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.syncNow();
    }, this.backoff.baseMs);
  }

  private async saveState(patch: EngineState): Promise<void> {
    const key = `sync:state:${this.userId}`;
    await this.db.transaction("rw", this.db.meta, async () => {
      const prev = ((await this.db.meta.get(key))?.value ?? {}) as EngineState;
      await this.db.meta.put({ key, value: { ...prev, ...patch } });
    });
  }

  private nextAttempt(attempts: number): number {
    const exp = Math.min(this.backoff.maxMs, this.backoff.baseMs * 2 ** Math.min(attempts, 20));
    return this.now().getTime() + Math.round(exp * (0.5 + this.random() * 0.5));
  }

  /* ---------- الرفع ---------- */

  private async pushAll(force: boolean, report: SyncReport): Promise<void> {
    const tried = new Set<string>();
    for (;;) {
      if (this.disposed) return;
      const nowMs = this.now().getTime();
      const all = await this.db.outbox.where("userId").equals(this.userId).toArray();
      const due = all
        .filter((e) => !tried.has(e.key) && (force || e.nextAttemptAt <= nowMs))
        .sort((a, b) => {
          // الجلسات قبل مجموعاتها، ثم الأقدم أولًا.
          const t = (TABLE_ORDER.get(a.table) ?? 99) - (TABLE_ORDER.get(b.table) ?? 99);
          return t !== 0 ? t : a.enqueuedAt < b.enqueuedAt ? -1 : a.enqueuedAt > b.enqueuedAt ? 1 : 0;
        })
        .slice(0, this.batchSize);
      if (due.length === 0) return;
      due.forEach((e) => tried.add(e.key));

      const { items, entries } = await this.buildBatch(due);
      if (items.length === 0) continue;

      let results: PushResult[];
      try {
        results = await this.transport.push(items);
      } catch (err) {
        if (this.disposed) return;
        await this.markFailed(entries, errorText(err));
        throw err;
      }
      if (this.disposed) return;
      await this.applyPushResults(items, entries, results, report);
    }
  }

  private async buildBatch(due: OutboxEntry[]): Promise<{ items: PushItem[]; entries: OutboxEntry[] }> {
    const items: PushItem[] = [];
    const entries: OutboxEntry[] = [];
    await this.db.transaction("rw", this.db.tables, async () => {
      for (const entry of due) {
        const rec = (await this.db.table<AnyRecord, string>(entry.table).get(entry.recordId)) ?? null;
        // بند بلا سجل (لا يوجد ما يُرفع) أو سجل متعارض (ينتظر اختيار المستخدم): لا يُرسل.
        if (!rec || rec.sync === "conflict" || rec.userId !== this.userId) {
          await this.db.outbox.delete(entry.key);
          continue;
        }
        items.push({ table: entry.table, record: rec, baseServerRev: rec.baseServerRev });
        entries.push(entry);
      }
    });
    return { items, entries };
  }

  private async markFailed(entries: OutboxEntry[], message: string): Promise<void> {
    await this.db.transaction("rw", this.db.outbox, async () => {
      for (const e of entries) {
        const cur = await this.db.outbox.get(e.key);
        if (!cur) continue;
        await this.db.outbox.put({ ...cur, attempts: cur.attempts + 1, nextAttemptAt: this.nextAttempt(cur.attempts), lastError: message });
      }
    });
  }

  private async applyPushResults(
    items: PushItem[],
    entries: OutboxEntry[],
    results: PushResult[],
    report: SyncReport,
  ): Promise<void> {
    const byKey = new Map(results.map((r) => [outboxKey(r.table, r.id), r]));
    await this.db.transaction("rw", this.db.tables, async () => {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const entry = entries[i];
        const result = byKey.get(entry.key);
        const table = this.db.table<AnyRecord, string>(item.table);
        const local = await table.get(item.record.id);
        const cur = await this.db.outbox.get(entry.key);

        if (!result) {
          // السيرفر لم يرد على هذا السجل بالذات: لا تأكيد، يبقى في الصندوق.
          if (cur) await this.db.outbox.put({ ...cur, attempts: cur.attempts + 1, nextAttemptAt: this.nextAttempt(cur.attempts), lastError: "no acknowledgement" });
          continue;
        }
        if (!local) {
          await this.db.outbox.delete(entry.key);
          continue;
        }
        if (local.sync === "conflict") continue;
        const untouched = local.rev === item.record.rev;

        if (result.status === "ok") {
          report.pushed++;
          if (result.current) {
            // نسختنا وصلت سابقًا ثم كتب جهاز آخر فوقها.
            if (untouched) {
              await table.put(adopt(result.current.record, result.current.serverRev, local.rev));
              await this.db.outbox.delete(entry.key);
            } else if (sameContent(local, result.current.record)) {
              await table.put({ ...local, sync: "synced", baseServerRev: result.current.serverRev });
              await this.db.outbox.delete(entry.key);
            } else {
              await this.recordConflict(item.table, local, result.current.record, result.current.serverRev);
              report.conflicts++;
            }
          } else if (untouched) {
            await table.put({ ...local, sync: "synced", baseServerRev: result.serverRev });
            await this.db.outbox.delete(entry.key);
          } else {
            // تعدّل السجل والطلب في الطريق: السيرفر عنده النسخة السابقة، والأحدث يبقى في الصندوق.
            await table.put({ ...local, baseServerRev: result.serverRev });
            if (cur) await this.db.outbox.put({ ...cur, attempts: 0, nextAttemptAt: 0, lastError: null });
          }
        } else if (result.status === "conflict") {
          if (sameContent(local, result.serverRecord)) {
            await table.put({ ...local, sync: "synced", baseServerRev: result.serverRev });
            await this.db.outbox.delete(entry.key);
          } else {
            await this.recordConflict(item.table, local, result.serverRecord, result.serverRev);
            report.conflicts++;
          }
        } else {
          report.rejected++;
          if (untouched) await table.put({ ...local, sync: "error" });
          if (cur) await this.db.outbox.put({ ...cur, attempts: cur.attempts + 1, nextAttemptAt: this.nextAttempt(cur.attempts + 2), lastError: result.error });
        }
      }
    });
  }

  /** يحفظ النسختين. السجل المحلي لا يتغير محتواه؛ يُعلَّم «متعارض» ويخرج من الصندوق إلى أن يختار المستخدم. */
  private async recordConflict(table: SyncTableName, local: AnyRecord, server: AnyRecord, serverRev: number): Promise<void> {
    const open = (await this.db.conflicts.where("[table+recordId]").equals([table, local.id]).toArray()).find(
      (c) => c.resolvedAt === null,
    );
    const conflict: ConflictRecord = {
      id: open?.id ?? newId(),
      table,
      recordId: local.id,
      userId: local.userId,
      detectedAt: open?.detectedAt ?? this.now().toISOString(),
      local: { ...local },
      server: { ...server, sync: "synced", baseServerRev: serverRev },
      serverRev,
      resolvedAt: null,
      resolution: null,
    };
    await this.db.conflicts.put(conflict);
    await this.db.table<AnyRecord, string>(table).put({ ...local, sync: "conflict" });
    await this.db.outbox.delete(outboxKey(table, local.id));
  }

  /* ---------- السحب ---------- */

  private async pullAll(report: SyncReport): Promise<void> {
    const cursorKey = `sync:cursor:${this.userId}`;
    for (;;) {
      if (this.disposed) return;
      const since = Number(((await this.db.meta.get(cursorKey))?.value as number | undefined) ?? 0);
      const page = await this.transport.pull(since, this.pullLimit);
      if (this.disposed) return;
      const deviceId = String((await this.db.meta.get("deviceId"))?.value ?? "");
      await this.db.transaction("rw", this.db.tables, async () => {
        for (const change of page.changes) {
          if (await this.mergePulled(change, deviceId)) report.pulled++;
        }
        // المؤشر يتقدم في نفس معاملة الدمج: إما الاثنان أو لا شيء.
        if (page.cursor > since) await this.db.meta.put({ key: cursorKey, value: page.cursor });
      });
      if (!page.hasMore || page.cursor <= since) return;
    }
  }

  private async mergePulled(change: PullChange, deviceId: string): Promise<boolean> {
    if (!TABLE_ORDER.has(change.table) || change.record.userId !== this.userId) return false;
    const table = this.db.table<AnyRecord, string>(change.table);
    const local = await table.get(change.record.id);
    const key = outboxKey(change.table, change.record.id);

    if (!local) {
      await table.put(adopt(change.record, change.serverRev, 0));
      return true;
    }
    if (local.sync === "synced") {
      if (change.serverRev <= (local.baseServerRev ?? -1)) return false;
      await table.put(adopt(change.record, change.serverRev, local.rev));
      return true;
    }
    if (local.sync === "conflict") {
      const open = (await this.db.conflicts.where("[table+recordId]").equals([change.table, local.id]).toArray()).find(
        (c) => c.resolvedAt === null,
      );
      if (open && change.serverRev > open.serverRev) {
        await this.db.conflicts.put({
          ...open,
          server: { ...change.record, sync: "synced", baseServerRev: change.serverRev },
          serverRev: change.serverRev,
        });
      }
      return false;
    }

    // تعديل محلي لم يُرفع بعد (local أو error): لا نكتب فوقه أبدًا.
    if (change.serverRev === local.baseServerRev) return false;
    if (change.record.deviceId === deviceId && change.record.rev === local.rev) {
      // هذه نسختنا نفسها وصلت السيرفر لكن ضاع التأكيد: السحب يقوم مقام التأكيد.
      await table.put({ ...local, sync: "synced", baseServerRev: change.serverRev });
      await this.db.outbox.delete(key);
      return false;
    }
    if (change.record.deviceId === deviceId && change.record.rev < local.rev) {
      // نسخة أقدم كتبها هذا الجهاز: تعديلنا الحالي مبني عليها.
      await table.put({ ...local, baseServerRev: change.serverRev });
      return false;
    }
    // تعديل من جهاز آخر على سجل عندنا له تعديل لم يُرفع: الحكم لرد السيرفر على رفعنا (فورًا).
    const entry = await this.db.outbox.get(key);
    if (entry) await this.db.outbox.put({ ...entry, nextAttemptAt: 0 });
    return false;
  }
}

/** يعتمد نسخة السيرفر محليًا. rev لا ينزل أبدًا حتى لا يعيد هذا الجهاز استخدام رقم نسخة. */
function adopt(server: AnyRecord, serverRev: number, localRev: number): AnyRecord {
  return { ...server, rev: Math.max(server.rev, localRev), baseServerRev: serverRev, sync: "synced" };
}

function errorText(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}`.slice(0, 300) : "unknown error";
}
