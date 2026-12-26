import type {
  BackupSnapshot,
  ConflictRecord,
  ExportBundle,
  ISODateTime,
  LoadType,
  OutboxEntry,
  Readiness,
  SessionDraft,
  SetLog,
  SetRevisionRow,
  SyncMeta,
  SyncRecordMap,
  SyncStatus,
  SyncTableName,
  Unit,
  UserSettings,
  WorkoutSession,
} from "@/lib/domain/types";
import { SYNC_TABLES } from "@/lib/domain/types";
import type { MatnDB } from "./db";
import { newId, outboxKey, sameContent } from "./ids";
import { GUEST_USER_ID, SCHEMA_VERSION } from "./schema";
import { DataError } from "./errors";
import { parseExportBundle } from "./validate";

/**
 * المستودع: طريق الكتابة الوحيد للقاعدة المحلية.
 *
 * كل كتابة = معاملة واحدة تكتب السجل وبند الصندوق الصادر معًا؛ إما يُحفظان كلاهما أو لا شيء.
 * لا شيء هنا ينتظر الشبكة.
 */

export interface RepoOptions {
  now?: () => Date;
  uuid?: () => string;
}

export interface StartSessionInput {
  userId: string;
  title: string;
  programId?: string | null;
  dayId?: string | null;
  weekIndex?: number | null;
  gymId?: string | null;
  readiness?: Readiness | null;
  startedAt?: ISODateTime;
  id?: string;
}

export interface LogSetInput {
  /** مرّر معرّفًا من الواجهة حتى لا تتكرر المجموعة لو انضغط الزر مرتين. */
  id?: string;
  sessionId: string;
  exerciseId: string;
  itemId?: string | null;
  blockId?: string | null;
  setIndex?: number;
  kind?: "warmup" | "work";
  loadType: LoadType;
  weightG?: number | null;
  enteredValue?: number | null;
  enteredUnit?: Unit | null;
  reps?: number | null;
  rir?: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
  machineLabel?: string | null;
  /** الافتراضي: نادي الجلسة. */
  gymId?: string | null;
  performedAt?: ISODateTime;
  isPR?: boolean;
}

export type SetEdit = Partial<
  Pick<
    SetLog,
    | "weightG"
    | "enteredValue"
    | "enteredUnit"
    | "reps"
    | "rir"
    | "durationSec"
    | "distanceM"
    | "kind"
    | "machineLabel"
    | "gymId"
    | "setIndex"
    | "exerciseId"
    | "loadType"
    | "isPR"
    | "performedAt"
  >
>;

export interface Performance {
  sessionId: string;
  /** وقت أول مجموعة في تلك الجلسة. */
  performedAt: ISODateTime;
  /** كل مجموعات التمرين في الجلسة مرتبة. */
  sets: SetLog[];
  /** أثقل مجموعة عمل (وعند التعادل الأكثر تكرارًا). */
  top: SetLog | null;
}

export interface LastPerformanceOptions {
  /** جلسة تُستثنى (الجلسة الحالية). */
  excludeSessionId?: string;
  /** إذا مُرِّر (حتى null) تُحسب مجموعات هذا النادي فقط: أوزان الأجهزة لا تُقارن بين النوادي. */
  gymId?: string | null;
  /** إذا مُرِّر تُحسب مجموعات هذا الجهاز فقط. */
  machineLabel?: string | null;
  includeWarmups?: boolean;
}

export interface ImportResult {
  added: number;
  updated: number;
  unchanged: number;
}

const DEFAULT_SETTINGS: Omit<UserSettings, keyof SyncMeta> = {
  unit: "kg",
  locale: "ar",
  sex: null,
  digits: "latin",
  kgDisplayStep: 0.25,
  barWeightG: 20000,
  platesG: [25000, 20000, 15000, 10000, 5000, 2500, 1250],
  defaultGymId: null,
  extra: {},
};

const DAY_MS = 86_400_000;
export const SOFT_DELETE_DAYS = 30;

type AnyRecord = SyncMeta & Record<string, unknown>;

function normLabel(label: string | null | undefined): string | null {
  const t = (label ?? "").trim().toLowerCase();
  return t === "" ? null : t;
}

export function createRepo(db: MatnDB, opts: RepoOptions = {}) {
  const now = opts.now ?? (() => new Date());
  const uuid = opts.uuid ?? newId;
  const nowIso = (): ISODateTime => now().toISOString();
  const tx = <T>(fn: () => Promise<T>): Promise<T> => db.transaction("rw", db.tables, fn);
  const table = (name: SyncTableName) => db.table<AnyRecord, string>(name);

  async function getDeviceId(): Promise<string> {
    return tx(async () => {
      const row = await db.meta.get("deviceId");
      if (row && typeof row.value === "string") return row.value;
      const id = uuid();
      await db.meta.put({ key: "deviceId", value: id });
      return id;
    });
  }

  async function enqueue(name: SyncTableName, rec: SyncMeta): Promise<void> {
    const key = outboxKey(name, rec.id);
    const existing = await db.outbox.get(key);
    const entry: OutboxEntry = {
      key,
      table: name,
      recordId: rec.id,
      userId: rec.userId,
      enqueuedAt: existing?.enqueuedAt ?? nowIso(),
      attempts: 0,
      nextAttemptAt: 0,
      lastError: null,
    };
    await db.outbox.put(entry);
  }

  /** يكتب سجلًا جديدًا مع بند الصندوق الصادر. لو المعرّف موجود يرجّع الموجود (لا تكرار). */
  async function createRecord<K extends SyncTableName>(
    name: K,
    userId: string,
    data: Omit<SyncRecordMap[K], keyof SyncMeta>,
    id?: string,
  ): Promise<SyncRecordMap[K]> {
    return tx(async () => {
      const recordId = id ?? uuid();
      const existing = await table(name).get(recordId);
      if (existing) return existing as unknown as SyncRecordMap[K];
      const at = nowIso();
      const rec: AnyRecord = {
        ...(data as Record<string, unknown>),
        id: recordId,
        userId,
        createdAt: at,
        updatedAt: at,
        deviceId: await getDeviceId(),
        rev: 1,
        baseServerRev: null,
        deletedAt: null,
        sync: "local",
      };
      await table(name).put(rec);
      await enqueue(name, rec);
      return rec as unknown as SyncRecordMap[K];
    });
  }

  /**
   * يعدّل سجلًا موجودًا: rev يزيد، والسجل يرجع «على الجوال فقط» إلى أن يؤكده السيرفر.
   * السجل المتعارض يُعدَّل محليًا لكن لا يُرسل إلى أن يُحل التعارض.
   */
  async function updateRecord<K extends SyncTableName>(
    name: K,
    id: string,
    changes: Partial<Omit<SyncRecordMap[K], "id" | "userId" | "createdAt" | "rev" | "sync" | "baseServerRev" | "deviceId">>,
  ): Promise<SyncRecordMap[K]> {
    return tx(async () => {
      const existing = await table(name).get(id);
      if (!existing) throw new DataError("not_found", `${name}:${id} not found`);
      const next: AnyRecord = {
        ...existing,
        ...(changes as Record<string, unknown>),
        updatedAt: nowIso(),
        deviceId: await getDeviceId(),
        rev: existing.rev + 1,
        sync: existing.sync === "conflict" ? "conflict" : "local",
      };
      await table(name).put(next);
      if (next.sync !== "conflict") await enqueue(name, next);
      return next as unknown as SyncRecordMap[K];
    });
  }

  async function getRecord<K extends SyncTableName>(name: K, id: string): Promise<SyncRecordMap[K] | undefined> {
    return (await table(name).get(id)) as unknown as SyncRecordMap[K] | undefined;
  }

  async function listRecords<K extends SyncTableName>(
    name: K,
    userId: string,
    o: { includeDeleted?: boolean } = {},
  ): Promise<SyncRecordMap[K][]> {
    const rows = await table(name).where("userId").equals(userId).toArray();
    return (o.includeDeleted ? rows : rows.filter((r) => r.deletedAt === null)) as unknown as SyncRecordMap[K][];
  }

  /* ---------- الجلسات ---------- */

  async function getActiveSession(userId: string): Promise<WorkoutSession | null> {
    const active = await db.sessions.where("[userId+status]").equals([userId, "active"]).toArray();
    const alive = active.filter((s) => s.deletedAt === null).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
    return alive[0] ?? null;
  }

  /**
   * يبدأ جلسة. إذا فيه جلسة نشطة (رجوع بعد إغلاق مفاجئ) يرجّعها هي بدل إنشاء ثانية،
   * إلا إذا طُلب `onExisting: "abandon"` فتُعلَّم القديمة «متروكة» ومجموعاتها تبقى،
   * أو `"parallel"` فتُنشأ جلسة جديدة وتُترك النشطة كما هي (جهاز آخر يتمرن الآن بنفس الحساب).
   */
  async function startSession(
    input: StartSessionInput,
    o: { onExisting?: "resume" | "abandon" | "parallel" } = {},
  ): Promise<{ session: WorkoutSession; resumed: boolean }> {
    return tx(async () => {
      if (input.id) {
        const same = await db.sessions.get(input.id);
        if (same) return { session: same, resumed: true };
      }
      const mode = o.onExisting ?? "resume";
      const existing = mode === "parallel" ? null : await getActiveSession(input.userId);
      if (existing) {
        if (mode === "resume") return { session: existing, resumed: true };
        const all = await db.sessions.where("[userId+status]").equals([input.userId, "active"]).toArray();
        for (const s of all) await updateRecord("sessions", s.id, { status: "abandoned", endedAt: nowIso() });
      }
      const session = await createRecord(
        "sessions",
        input.userId,
        {
          programId: input.programId ?? null,
          dayId: input.dayId ?? null,
          weekIndex: input.weekIndex ?? null,
          title: input.title,
          startedAt: input.startedAt ?? nowIso(),
          endedAt: null,
          status: "active",
          gymId: input.gymId ?? null,
          readiness: input.readiness ?? null,
        },
        input.id,
      );
      return { session, resumed: false };
    });
  }

  async function finishSession(
    id: string,
    o: { status?: "done" | "abandoned"; endedAt?: ISODateTime; note?: string } = {},
  ): Promise<WorkoutSession> {
    return tx(async () => {
      const changes: Partial<WorkoutSession> = { status: o.status ?? "done", endedAt: o.endedAt ?? nowIso() };
      if (o.note !== undefined) changes.note = o.note;
      const session = await updateRecord("sessions", id, changes);
      const draft = await getDraft(session.userId);
      if (draft?.sessionId === id) await clearDraft(session.userId);
      return session;
    });
  }

  /* ---------- المجموعات ---------- */

  function validateSetNumbers(v: SetEdit | LogSetInput): void {
    const { weightG, reps, rir, durationSec, distanceM } = v;
    if (weightG !== undefined && weightG !== null && !(Number.isInteger(weightG) && weightG >= 0 && weightG <= 1_000_000)) {
      throw new DataError("invalid_weight", "weightG must be an integer number of grams between 0 and 1,000,000");
    }
    if (reps !== undefined && reps !== null && !(Number.isInteger(reps) && reps >= 0 && reps <= 10_000)) {
      throw new DataError("invalid_reps", "reps must be a whole number between 0 and 10,000");
    }
    for (const n of [rir, durationSec, distanceM]) {
      if (n !== undefined && n !== null && !(Number.isFinite(n) && n >= 0)) {
        throw new DataError("invalid_value", "rir/durationSec/distanceM must be non-negative numbers");
      }
    }
  }

  /** يحفظ مجموعة: السجل + بند الصندوق الصادر في معاملة واحدة، فورًا وبدون نت. */
  async function logSet(input: LogSetInput): Promise<SetLog> {
    validateSetNumbers(input);
    return tx(async () => {
      if (input.id) {
        const dup = await db.sets.get(input.id);
        if (dup) return dup;
      }
      const session = await db.sessions.get(input.sessionId);
      if (!session) throw new DataError("not_found", `session ${input.sessionId} not found`);
      if (session.deletedAt !== null) throw new DataError("session_deleted", "cannot log a set into a deleted session");
      let setIndex = input.setIndex;
      if (setIndex === undefined) {
        const siblings = await db.sets.where("sessionId").equals(session.id).toArray();
        const mine = siblings.filter((s) => s.exerciseId === input.exerciseId && s.deletedAt === null);
        setIndex = mine.reduce((max, s) => Math.max(max, s.setIndex + 1), 0);
      }
      const data: Omit<SetLog, keyof SyncMeta> = {
        sessionId: session.id,
        exerciseId: input.exerciseId,
        itemId: input.itemId ?? null,
        blockId: input.blockId ?? null,
        setIndex,
        kind: input.kind ?? "work",
        loadType: input.loadType,
        weightG: input.weightG ?? null,
        enteredValue: input.enteredValue ?? null,
        enteredUnit: input.enteredUnit ?? null,
        reps: input.reps ?? null,
        rir: input.rir ?? null,
        durationSec: input.durationSec ?? null,
        distanceM: input.distanceM ?? null,
        machineLabel: input.machineLabel ?? null,
        gymId: input.gymId === undefined ? session.gymId : input.gymId,
        performedAt: input.performedAt ?? nowIso(),
      };
      if (input.isPR !== undefined) data.isPR = input.isPR;
      return createRecord("sets", session.userId, data, input.id);
    });
  }

  /** يعدّل مجموعة قديمة ويكتب سجل تعديل (قبل/بعد) لا يُمسح. */
  async function updateSet(id: string, changes: SetEdit): Promise<SetLog> {
    validateSetNumbers(changes);
    return tx(async () => {
      const existing = await db.sets.get(id);
      if (!existing) throw new DataError("not_found", `set ${id} not found`);
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined) continue;
        const old = (existing as unknown as Record<string, unknown>)[key];
        if (old !== value) {
          before[key] = old ?? null;
          after[key] = value;
        }
      }
      if (Object.keys(after).length === 0) return existing;
      await writeRevision(existing, before, after);
      return updateRecord("sets", id, after as Partial<SetLog>);
    });
  }

  async function writeRevision(set: SetLog, before: Partial<SetLog>, after: Partial<SetLog>): Promise<SetRevisionRow> {
    const at = nowIso();
    const rev: SetRevisionRow = {
      id: uuid(),
      setId: set.id,
      userId: set.userId,
      at,
      deviceId: await getDeviceId(),
      before,
      after,
      createdAt: at,
      updatedAt: at,
      rev: 1,
      baseServerRev: null,
      deletedAt: null,
      sync: "local",
    };
    await db.setRevisions.put(rev);
    await enqueue("setRevisions", rev);
    return rev;
  }

  async function getSetHistory(setId: string): Promise<SetRevisionRow[]> {
    const rows = await db.setRevisions.where("setId").equals(setId).toArray();
    return rows.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  }

  async function getSessionSets(sessionId: string, o: { includeDeleted?: boolean } = {}): Promise<SetLog[]> {
    const rows = await db.sets.where("sessionId").equals(sessionId).toArray();
    return rows
      .filter((s) => o.includeDeleted || s.deletedAt === null)
      .sort((a, b) => (a.performedAt < b.performedAt ? -1 : a.performedAt > b.performedAt ? 1 : a.setIndex - b.setIndex));
  }

  /**
   * آخر n مرات أُدّي فيها التمرين (الأحدث أولًا)، كل مرة بمجموعاتها.
   * `result[0].top` = وزن وتكرارات آخر مرة.
   */
  async function getLastPerformances(
    userId: string,
    exerciseId: string,
    n = 5,
    o: LastPerformanceOptions = {},
  ): Promise<Performance[]> {
    const wantLabel = o.machineLabel === undefined ? undefined : normLabel(o.machineLabel);
    const keep = (s: SetLog): boolean =>
      s.deletedAt === null &&
      s.sessionId !== o.excludeSessionId &&
      (o.includeWarmups || s.kind === "work") &&
      (o.gymId === undefined || s.gymId === o.gymId) &&
      (wantLabel === undefined || normLabel(s.machineLabel) === wantLabel);

    const bySession = new Map<string, SetLog[]>();
    const order: string[] = [];
    const PAGE = 200;
    for (let offset = 0; ; offset += PAGE) {
      const page = await db.sets
        .where("[userId+exerciseId+performedAt]")
        .between([userId, exerciseId, ""], [userId, exerciseId, "\uffff"])
        .reverse()
        .offset(offset)
        .limit(PAGE)
        .toArray();
      for (const s of page) {
        if (!keep(s)) continue;
        let list = bySession.get(s.sessionId);
        if (!list) {
          // جلسة جديدة بعد اكتمال العدد: كل ما بعدها أقدم، نتوقف.
          if (order.length >= n) continue;
          list = [];
          bySession.set(s.sessionId, list);
          order.push(s.sessionId);
        }
        list.push(s);
      }
      if (page.length < PAGE) break;
    }

    const result: Performance[] = [];
    for (const sessionId of order) {
      const session = await db.sessions.get(sessionId);
      if (session && session.deletedAt !== null) continue;
      const sets = (bySession.get(sessionId) as SetLog[]).sort((a, b) =>
        a.setIndex !== b.setIndex ? a.setIndex - b.setIndex : a.performedAt < b.performedAt ? -1 : 1,
      );
      const work = sets.filter((s) => s.kind === "work");
      const top = work.reduce<SetLog | null>((best, s) => {
        if (!best) return s;
        const bw = best.weightG ?? -1;
        const sw = s.weightG ?? -1;
        if (sw !== bw) return sw > bw ? s : best;
        return (s.reps ?? -1) > (best.reps ?? -1) ? s : best;
      }, null);
      const first = sets.reduce((min, s) => (s.performedAt < min ? s.performedAt : min), sets[0].performedAt);
      result.push({ sessionId, performedAt: first, sets, top });
    }
    return result.slice(0, n);
  }

  /* ---------- الحذف الناعم ---------- */

  /** حذف ناعم. حذف جلسة يحذف مجموعاتها بنفس الطابع الزمني حتى يرجّعها التراجع معها. */
  async function softDelete<K extends SyncTableName>(name: K, id: string): Promise<SyncRecordMap[K]> {
    return tx(async () => {
      const at = nowIso();
      const rec = await updateRecord(name, id, { deletedAt: at } as Partial<SyncMeta> as never);
      if (name === "sessions") {
        const sets = await db.sets.where("sessionId").equals(id).toArray();
        for (const s of sets) if (s.deletedAt === null) await updateRecord("sets", s.id, { deletedAt: at });
      }
      return rec;
    });
  }

  async function undoDelete<K extends SyncTableName>(name: K, id: string): Promise<SyncRecordMap[K]> {
    return tx(async () => {
      const existing = await table(name).get(id);
      if (!existing) throw new DataError("not_found", `${name}:${id} not found (purged after ${SOFT_DELETE_DAYS} days?)`);
      const stamp = existing.deletedAt;
      const rec = await updateRecord(name, id, { deletedAt: null } as Partial<SyncMeta> as never);
      if (name === "sessions" && stamp !== null) {
        const sets = await db.sets.where("sessionId").equals(id).toArray();
        for (const s of sets) if (s.deletedAt === stamp) await updateRecord("sets", s.id, { deletedAt: null });
      }
      return rec;
    });
  }

  async function listDeleted<K extends SyncTableName>(name: K, userId: string): Promise<SyncRecordMap[K][]> {
    const rows = await table(name).where("userId").equals(userId).toArray();
    return rows.filter((r) => r.deletedAt !== null) as unknown as SyncRecordMap[K][];
  }

  /**
   * يمسح نهائيًا ما حُذف قبل أكثر من 30 يومًا، وفقط إذا السيرفر أكّد استلام الحذف
   * (sync = synced ولا يوجد بند صادر). سجلات الضيف لا تُمسح أبدًا لأنها غير مرفوعة.
   */
  async function purgeDeleted(o: { olderThanDays?: number } = {}): Promise<number> {
    const cutoff = new Date(now().getTime() - (o.olderThanDays ?? SOFT_DELETE_DAYS) * DAY_MS).toISOString();
    return tx(async () => {
      let purged = 0;
      const purgedSets: string[] = [];
      for (const name of SYNC_TABLES) {
        const old = await table(name).where("deletedAt").below(cutoff).toArray();
        for (const rec of old) {
          if (rec.sync !== "synced" || rec.userId === GUEST_USER_ID) continue;
          if (await db.outbox.get(outboxKey(name, rec.id))) continue;
          await table(name).delete(rec.id);
          if (name === "sets") purgedSets.push(rec.id);
          purged++;
        }
      }
      for (const setId of purgedSets) {
        const revs = await db.setRevisions.where("setId").equals(setId).toArray();
        for (const r of revs) {
          if (r.sync === "synced" && !(await db.outbox.get(outboxKey("setRevisions", r.id)))) {
            await db.setRevisions.delete(r.id);
            purged++;
          }
        }
      }
      const resolved = await db.conflicts.filter((c) => c.resolvedAt !== null && c.resolvedAt < cutoff).toArray();
      await db.conflicts.bulkDelete(resolved.map((c) => c.id));
      return purged;
    });
  }

  /* ---------- المسودة (استعادة المكان بعد إغلاق مفاجئ) ---------- */

  async function saveDraft(userId: string, draft: Omit<SessionDraft, "updatedAt">): Promise<void> {
    await db.meta.put({ key: `draft:${userId}`, value: { ...draft, updatedAt: nowIso() } satisfies SessionDraft });
  }

  async function getDraft(userId: string): Promise<SessionDraft | null> {
    const row = await db.meta.get(`draft:${userId}`);
    return (row?.value as SessionDraft | undefined) ?? null;
  }

  async function clearDraft(userId: string): Promise<void> {
    await db.meta.delete(`draft:${userId}`);
  }

  /** كل ما يلزم لإرجاع المستخدم لنفس المكان: الجلسة النشطة ومجموعاتها وما كان يكتبه. */
  async function recoverActiveSession(
    userId: string,
  ): Promise<{ session: WorkoutSession; sets: SetLog[]; draft: SessionDraft | null } | null> {
    const session = await getActiveSession(userId);
    if (!session) return null;
    const draft = await getDraft(userId);
    return { session, sets: await getSessionSets(session.id), draft: draft?.sessionId === session.id ? draft : null };
  }

  /* ---------- الإعدادات ---------- */

  async function getSettings(userId: string): Promise<UserSettings> {
    const row = await db.settings.get(userId);
    if (row && row.deletedAt === null) return row;
    const at = nowIso();
    return {
      ...DEFAULT_SETTINGS,
      id: userId,
      userId,
      createdAt: at,
      updatedAt: at,
      deviceId: "",
      rev: 0,
      baseServerRev: null,
      deletedAt: null,
      sync: "local",
    };
  }

  async function saveSettings(userId: string, changes: Partial<Omit<UserSettings, keyof SyncMeta>>): Promise<UserSettings> {
    return tx(async () => {
      const existing = await db.settings.get(userId);
      if (!existing) return createRecord("settings", userId, { ...DEFAULT_SETTINGS, ...changes }, userId);
      return updateRecord("settings", userId, { ...changes, deletedAt: null });
    });
  }

  /* ---------- التصدير والاستيراد والنسخ الاحتياطي ---------- */

  async function exportData(userId: string): Promise<ExportBundle> {
    return db.transaction("r", db.tables, async () => {
      const tables = {} as Record<SyncTableName, AnyRecord[]>;
      for (const name of SYNC_TABLES) tables[name] = await table(name).where("userId").equals(userId).toArray();
      const conflicts = (await db.conflicts.where("userId").equals(userId).toArray()).filter((c) => c.resolvedAt === null);
      const device = await db.meta.get("deviceId");
      return {
        format: "matn-export",
        version: 1,
        schemaVersion: SCHEMA_VERSION,
        exportedAt: nowIso(),
        userId,
        deviceId: typeof device?.value === "string" ? device.value : "",
        tables: tables as unknown as ExportBundle["tables"],
        conflicts,
      } satisfies ExportBundle;
    });
  }

  /**
   * يستورد ملف تصدير أو نسخة احتياطية إلى حساب `userId` (دمج، لا يمسح شيئًا):
   * - سجل غير موجود → يُضاف.
   * - موجود بنفس المحتوى → يُترك.
   * - موجود بمحتوى مختلف → يرجع لمحتوى الملف كتعديل جديد من هذا الجهاز (rev يزيد)،
   *   وللمجموعات يُكتب سجل تعديل. السجلات الأحدث غير الموجودة في الملف تبقى.
   */
  async function importData(input: unknown, o: { userId: string }): Promise<ImportResult> {
    const bundle = parseExportBundle(input);
    return tx(async () => {
      const result: ImportResult = { added: 0, updated: 0, unchanged: 0 };
      const deviceId = await getDeviceId();
      const at = nowIso();
      for (const name of SYNC_TABLES) {
        for (const raw of bundle.tables[name] as unknown as AnyRecord[]) {
          // الإعدادات معرّفها = معرّف المستخدم.
          const id = name === "settings" ? o.userId : raw.id;
          const incoming: AnyRecord = { ...raw, id, userId: o.userId };
          const existing = await table(name).get(id);
          if (existing && sameContent(existing, incoming)) {
            result.unchanged++;
            continue;
          }
          const next: AnyRecord = {
            ...incoming,
            deviceId,
            updatedAt: at,
            rev: Math.max(existing?.rev ?? 0, incoming.rev ?? 0) + 1,
            baseServerRev: existing ? existing.baseServerRev : (incoming.baseServerRev ?? null),
            sync: existing?.sync === "conflict" ? "conflict" : "local",
          };
          if (name === "setRevisions") next.rev = 1; // سجل التعديل لا يتغير: إما موجود أو يُضاف
          if (existing && name === "sets") {
            const before: Record<string, unknown> = {};
            const after: Record<string, unknown> = {};
            for (const key of new Set([...Object.keys(existing), ...Object.keys(incoming)])) {
              if (["rev", "deviceId", "updatedAt", "baseServerRev", "sync", "userId"].includes(key)) continue;
              const a = existing[key] ?? null;
              const b = incoming[key] ?? null;
              if (JSON.stringify(a) !== JSON.stringify(b)) {
                before[key] = a;
                after[key] = b;
              }
            }
            await writeRevision(existing as unknown as SetLog, before, after);
          }
          await table(name).put(next);
          if (next.sync !== "conflict") await enqueue(name, next);
          if (existing) result.updated++;
          else result.added++;
        }
      }
      return result;
    });
  }

  async function createBackup(userId: string, reason: BackupSnapshot["reason"] = "manual", keep = 3): Promise<BackupSnapshot> {
    const bundle = await exportData(userId);
    const recordCount = SYNC_TABLES.reduce((sum, name) => sum + bundle.tables[name].length, 0);
    const snapshot: BackupSnapshot = { id: uuid(), userId, createdAt: nowIso(), reason, recordCount, bundle };
    await tx(async () => {
      await db.backups.put(snapshot);
      await db.meta.put({ key: `lastBackupAt:${userId}`, value: snapshot.createdAt });
      // نحتفظ بآخر `keep` نسخ يومية؛ نسخ «قبل الاستعادة» واليدوية لها حدها الخاص.
      const same = (await db.backups.where("userId").equals(userId).toArray())
        .filter((b) => b.reason === reason)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      await db.backups.bulkDelete(same.slice(keep).map((b) => b.id));
    });
    return snapshot;
  }

  /** نسخة يومية تلقائية: تُؤخذ إذا مر 20 ساعة على آخر نسخة. ترجع null إذا لا حاجة. */
  async function runDailyBackup(userId: string, o: { minHours?: number; keep?: number } = {}): Promise<BackupSnapshot | null> {
    const last = await db.meta.get(`lastBackupAt:${userId}`);
    const minMs = (o.minHours ?? 20) * 3_600_000;
    if (typeof last?.value === "string" && now().getTime() - new Date(last.value).getTime() < minMs) return null;
    const hasData = (await db.sessions.where("userId").equals(userId).count()) > 0;
    if (!hasData && (await db.bodyMetrics.where("userId").equals(userId).count()) === 0) return null;
    return createBackup(userId, "daily", o.keep ?? 3);
  }

  async function listBackups(userId: string): Promise<Omit<BackupSnapshot, "bundle">[]> {
    const rows = await db.backups.where("userId").equals(userId).toArray();
    return rows
      .map((b) => ({ id: b.id, userId: b.userId, createdAt: b.createdAt, reason: b.reason, recordCount: b.recordCount }))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  /** يستعيد نسخة احتياطية. يأخذ نسخة «قبل الاستعادة» أولًا حتى يكون للاستعادة نفسها تراجع. */
  async function restoreBackup(backupId: string): Promise<ImportResult> {
    const snapshot = await db.backups.get(backupId);
    if (!snapshot) throw new DataError("not_found", `backup ${backupId} not found`);
    await createBackup(snapshot.userId, "pre-restore", 2);
    return importData(snapshot.bundle, { userId: snapshot.userId });
  }

  /* ---------- الضيف → حساب ---------- */

  /**
   * عند التسجيل: كل بيانات الضيف تصير ملك الحساب الجديد وتدخل الصندوق الصادر للرفع.
   * المعرّفات لا تتغير (إلا سجل الإعدادات لأن معرّفه = معرّف المستخدم).
   */
  async function reownGuestData(newUserId: string): Promise<number> {
    if (!newUserId || newUserId === GUEST_USER_ID) throw new DataError("guest_target", "target user must be a real account id");
    return tx(async () => {
      let moved = 0;
      const deviceId = await getDeviceId();
      const at = nowIso();
      for (const name of SYNC_TABLES) {
        const rows = await table(name).where("userId").equals(GUEST_USER_ID).toArray();
        for (const rec of rows) {
          const next: AnyRecord = {
            ...rec,
            userId: newUserId,
            deviceId,
            updatedAt: at,
            rev: name === "setRevisions" ? 1 : rec.rev + 1,
            baseServerRev: null,
            sync: "local",
          };
          if (name === "settings") {
            // الحساب له إعدادات محفوظة من قبل → تبقى إعدادات الحساب، وإعدادات الضيف تُترك كما هي.
            if (await db.settings.get(newUserId)) continue;
            next.id = newUserId;
            await table(name).delete(rec.id);
          }
          await db.outbox.delete(outboxKey(name, rec.id));
          await table(name).put(next);
          await enqueue(name, next);
          moved++;
        }
      }
      const draft = await db.meta.get(`draft:${GUEST_USER_ID}`);
      if (draft) {
        await db.meta.put({ key: `draft:${newUserId}`, value: draft.value });
        await db.meta.delete(`draft:${GUEST_USER_ID}`);
      }
      await db.backups.where("userId").equals(GUEST_USER_ID).modify((b) => {
        b.userId = newUserId;
      });
      return moved;
    });
  }

  /* ---------- حالة الحفظ والتعارضات ---------- */

  async function getSyncStatus(userId: string): Promise<SyncStatus> {
    return db.transaction("r", db.tables, async () => {
      const outbox = await db.outbox.where("userId").equals(userId).toArray();
      let errors = 0;
      for (const name of SYNC_TABLES) errors += await table(name).where("[userId+sync]").equals([userId, "error"]).count();
      const conflicts = (await db.conflicts.where("userId").equals(userId).toArray()).filter((c) => c.resolvedAt === null).length;
      const state = ((await db.meta.get(`sync:state:${userId}`))?.value ?? {}) as {
        lastSyncedAt?: string;
        lastError?: string | null;
        auth?: boolean;
      };
      const isGuest = userId === GUEST_USER_ID;
      const problem: SyncStatus["problem"] = conflicts > 0 ? "conflict" : errors > 0 ? "rejected" : state.auth ? "auth" : null;
      const oldest = outbox.reduce<string | null>((min, e) => (min === null || e.enqueuedAt < min ? e.enqueuedAt : min), null);
      return {
        level: problem ? "problem" : isGuest || outbox.length > 0 ? "device" : "account",
        problem,
        isGuest,
        pending: outbox.length,
        conflicts,
        errors,
        oldestPendingAt: oldest,
        lastSyncedAt: state.lastSyncedAt ?? null,
        lastError: state.lastError ?? null,
      };
    });
  }

  async function listConflicts(userId: string): Promise<ConflictRecord[]> {
    const rows = await db.conflicts.where("userId").equals(userId).toArray();
    return rows.filter((c) => c.resolvedAt === null).sort((a, b) => (a.detectedAt < b.detectedAt ? -1 : 1));
  }

  /**
   * يحل تعارضًا باختيار المستخدم. النسخة الخاسرة تبقى محفوظة داخل سجل التعارض 30 يومًا.
   * - "local": نسخة هذا الجهاز تُرفع فوق نسخة الحساب.
   * - "server": نسخة الحساب تحل محل نسخة هذا الجهاز.
   */
  async function resolveConflict(conflictId: string, choice: "local" | "server"): Promise<void> {
    await tx(async () => {
      const conflict = await db.conflicts.get(conflictId);
      if (!conflict) throw new DataError("not_found", `conflict ${conflictId} not found`);
      if (conflict.resolvedAt !== null) return;
      const t = table(conflict.table);
      const local = await t.get(conflict.recordId);
      const at = nowIso();
      if (choice === "local" && local) {
        const next: AnyRecord = {
          ...local,
          rev: Math.max(local.rev, conflict.server.rev) + 1,
          baseServerRev: conflict.serverRev,
          deviceId: await getDeviceId(),
          updatedAt: at,
          sync: "local",
        };
        await t.put(next);
        await enqueue(conflict.table, next);
      } else {
        const next: AnyRecord = {
          ...conflict.server,
          rev: Math.max(local?.rev ?? 0, conflict.server.rev),
          baseServerRev: conflict.serverRev,
          sync: "synced",
        };
        await t.put(next);
        await db.outbox.delete(outboxKey(conflict.table, conflict.recordId));
      }
      await db.conflicts.put({ ...conflict, local: local ?? conflict.local, resolvedAt: at, resolution: choice });
    });
  }

  return {
    db,
    getDeviceId,
    // عام
    createRecord,
    updateRecord,
    getRecord,
    listRecords,
    // الجلسات والمجموعات
    startSession,
    finishSession,
    getActiveSession,
    recoverActiveSession,
    logSet,
    updateSet,
    getSetHistory,
    getSessionSets,
    getLastPerformances,
    // الحذف
    softDelete,
    undoDelete,
    listDeleted,
    purgeDeleted,
    // المسودة
    saveDraft,
    getDraft,
    clearDraft,
    // الإعدادات
    getSettings,
    saveSettings,
    // النسخ
    exportData,
    importData,
    createBackup,
    runDailyBackup,
    listBackups,
    restoreBackup,
    // الحساب
    reownGuestData,
    // المزامنة
    getSyncStatus,
    listConflicts,
    resolveConflict,
  };
}

export type Repo = ReturnType<typeof createRepo>;
