/**
 * استيراد ملف التصدير على مرحلتين: خطة (معاينة بلا كتابة) ثم تنفيذ.
 *
 * القواعد:
 * - كل سجل يُنسب للمستخدم الحالي مهما كتب الملف في userId.
 * - لا شيء موجود يُكتب فوقه: سجل بنفس المعرّف والمحتوى يُترك؛ بنفس المعرّف ومحتوى مختلف (أو يملكه مستخدم
 *   آخر على هذا الجهاز) يُستورد بمعرّف جديد فتبقى النسختان، ويظهر في المعاينة كتعارض.
 * - ملف من حساب آخر: كل المعرّفات تُشتق من جديد (معرّفات السيرفر فريدة بين الحسابات).
 * - المعرّف الجديد مشتق من (المستخدم + المعرّف القديم + المحتوى) فإعادة استيراد نفس الملف لا تكرر شيئًا.
 * - الإعدادات: تُستورد فقط إذا لا توجد إعدادات محفوظة؛ غير ذلك تبقى إعداداتك.
 * - rev و baseServerRev من الملف يُهملان دائمًا (I-8): المستورَد يُرفع كسجل جديد، والتصادم مع السيرفر يظهر تعارضًا.
 * الكتابة نفسها عبر repo.importData (سجل + صندوق صادر في معاملة واحدة).
 */
import type { Repo } from "@/lib/db";
import { GUEST_USER_ID, SCHEMA_VERSION } from "@/lib/db/schema";
import { contentOf } from "@/lib/db/ids";
import { SYNC_TABLES, type SyncTableName } from "@/lib/domain/types";
import { parseJsonSafely, validateBundle, type AnyImportRecord, type ValidBundle } from "./schemas";

export type ConflictMode = "keep_both" | "keep_mine";

export interface TablePlan {
  /** سجلات جديدة ستُضاف بمعرّفها. */
  add: number;
  /** موجودة بنفس المحتوى: تُترك. */
  same: number;
  /** نفس المعرّف بمحتوى مختلف: تُضاف كنسخة ثانية (أو تُتخطى حسب الاختيار). */
  conflict: number;
}

export interface ImportConflict {
  table: SyncTableName;
  id: string;
  /** وصف قصير آمن للعرض: تاريخ السجل ونوعه. */
  at: string;
  /** owner_other = المعرّف يخص مستخدمًا آخر على هذا الجهاز. */
  reason: "content" | "owner_other";
}

export interface ImportPlan {
  fileUserId: string;
  /** الملف من حساب آخر غير الحالي (وليس من وضع الضيف): المعرّفات كلها تُجدَّد. */
  foreign: boolean;
  exportedAt: string;
  tables: Record<SyncTableName, TablePlan>;
  conflicts: ImportConflict[];
  /** أقدم وأحدث تاريخ في جلسات الملف وقياساته، أو null إذا لا يوجد. */
  dateRange: { from: string; to: string } | null;
  settingsSkipped: boolean;
  /** برامج نشطة في الملف استُوردت متوقفة لأن عندك برنامجًا نشطًا. */
  programsDeactivated: number;
  total: number;
  /** السجلات الجاهزة للكتابة (بعد النسبة للمستخدم وتجديد المعرّفات عند اللزوم). */
  records: Record<SyncTableName, AnyImportRecord[]>;
  /** معرّفات السجلات التي ستُضاف (للتراجع). */
  addedIds: Record<SyncTableName, string[]>;
}

async function sha256Hex(input: string): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** معرّف UUID ثابت مشتق من بذرة (شكل v4). بلا SubtleCrypto: معرّف عشوائي (يفقد منع التكرار فقط). */
export async function derivedId(seed: string): Promise<string> {
  const hex = (await sha256Hex(seed)) ?? Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  const h = hex.slice(0, 32).split("");
  h[12] = "4";
  h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

const DATE_FIELD: Partial<Record<SyncTableName, string>> = {
  sessions: "startedAt",
  sets: "performedAt",
  bodyMetrics: "date",
  cycleLogs: "date",
  nutritionLogs: "date",
  readinessLogs: "date",
  fitnessTests: "performedAt",
};

/** حقول تشير لسجل آخر: تُحدَّث إذا تغيّر معرّف المشار إليه. */
const REFS: Partial<Record<SyncTableName, { field: string; table: SyncTableName }[]>> = {
  sets: [{ field: "sessionId", table: "sessions" }, { field: "gymId", table: "gyms" }],
  sessions: [{ field: "gymId", table: "gyms" }],
  setRevisions: [{ field: "setId", table: "sets" }],
  readinessLogs: [{ field: "sessionId", table: "sessions" }],
};

/** مقارنة المحتوى بعد توحيد المالك (نفس دالة المستودع: حقول المزامنة خارج المقارنة). */
function comparable(rec: AnyImportRecord, userId: string): string {
  return contentOf({ ...rec, userId });
}

export function parseImportText(text: string): ValidBundle {
  return validateBundle(parseJsonSafely(text), SCHEMA_VERSION);
}

type Lookup = (table: SyncTableName, id: string) => Promise<AnyImportRecord | undefined>;

/** يبني الخطة بلا أي كتابة. `lookup` يقرأ أي سجل محلي بالمعرّف (أيًّا كان صاحبه). */
export async function planImport(
  bundle: ValidBundle,
  userId: string,
  lookup: Lookup,
  mode: ConflictMode = "keep_both",
  ctx: { activeProgramIds?: readonly string[] } = {},
): Promise<ImportPlan> {
  const activeIds = ctx.activeProgramIds ?? [];
  let programsDeactivated = 0;
  /** برنامج نشط في الملف لا يأخذ مكان برنامجك النشط بصمت: يُستورد متوقفًا وتفعّله أنت من صفحة البرنامج. */
  const demote = (name: SyncTableName, rec: AnyImportRecord, targetId: string): AnyImportRecord =>
    name === "userPrograms" && rec.active === true && rec.deletedAt === null && activeIds.some((x) => x !== targetId) ? { ...rec, active: false } : rec;
  const foreign = bundle.fileUserId !== userId && bundle.fileUserId !== GUEST_USER_ID;
  const tables = {} as Record<SyncTableName, TablePlan>;
  const records = {} as Record<SyncTableName, AnyImportRecord[]>;
  const addedIds = {} as Record<SyncTableName, string[]>;
  const conflicts: ImportConflict[] = [];
  const remap = new Map<string, string>(); // `${table}:${oldId}` → newId
  let from: string | null = null;
  let to: string | null = null;
  let settingsSkipped = false;
  let total = 0;

  /** ملف من حساب آخر: معرّف السجل وكل إشارة فيه تُشتق من جديد بنفس القاعدة، فتبقى الروابط سليمة. */
  const fresh = (table: SyncTableName, oldId: string) => derivedId(`${userId}|${table}|${oldId}`);
  const localize = async (name: SyncTableName, raw: AnyImportRecord): Promise<AnyImportRecord> => {
    const rec: AnyImportRecord = { ...raw, id: await fresh(name, raw.id), baseServerRev: null };
    for (const ref of REFS[name] ?? []) {
      const value = rec[ref.field];
      if (typeof value === "string") rec[ref.field] = await fresh(ref.table, value);
    }
    if (name === "fitnessTests" && rec.details && typeof rec.details === "object") {
      const details = { ...(rec.details as Record<string, unknown>) };
      if (typeof details.sessionId === "string") details.sessionId = await fresh("sessions", details.sessionId);
      rec.details = details;
    }
    return rec;
  };

  // الجولة 1: قرار كل سجل ومعرّفه النهائي.
  type Decision = { rec: AnyImportRecord; action: "add" | "same" | "conflict" | "skip"; newId: string };
  const decisions = {} as Record<SyncTableName, Decision[]>;
  for (const name of SYNC_TABLES) {
    const list: Decision[] = [];
    for (const raw of bundle.tables[name]) {
      total++;
      const dateField = DATE_FIELD[name];
      const at = dateField && typeof raw[dateField] === "string" ? (raw[dateField] as string).slice(0, 10) : raw.createdAt.slice(0, 10);
      if (dateField && raw.deletedAt === null) {
        if (from === null || at < from) from = at;
        if (to === null || at > to) to = at;
      }
      if (name === "settings") {
        // سجل الإعدادات واحد ومعرّفه = المستخدم: لا يُكتب فوق إعدادات موجودة.
        const mine = await lookup("settings", userId);
        if (mine) {
          settingsSkipped = true;
          list.push({ rec: raw, action: "skip", newId: userId });
        } else list.push({ rec: raw, action: "add", newId: userId });
        continue;
      }
      const local = foreign ? await localize(name, raw) : raw;
      const targetId = local.id;
      const existing = await lookup(name, targetId);
      const demoted = demote(name, local, targetId);
      if (!existing) {
        if (demoted !== raw) programsDeactivated++;
        list.push({ rec: demoted, action: "add", newId: targetId });
      } else if (
        existing.userId === userId &&
        (comparable(existing, userId) === comparable(local, userId) || comparable(existing, userId) === comparable(demoted, userId))
      ) {
        list.push({ rec: local, action: "same", newId: targetId });
      } else {
        const reason = existing.userId === userId ? "content" : "owner_other";
        conflicts.push({ table: name, id: raw.id, at, reason });
        const copyId = await derivedId(`${userId}|${name}|${raw.id}|${comparable(local, userId)}`);
        const copy = await lookup(name, copyId);
        // نسخة ثانية سبق استيرادها بنفس المحتوى: لا تتكرر.
        if (copy && copy.userId === userId) list.push({ rec: local, action: "same", newId: copyId });
        else {
          const copyRec = demote(name, local, copyId);
          if (copyRec !== local && mode !== "keep_mine") programsDeactivated++;
          list.push({ rec: copyRec, action: mode === "keep_mine" ? "skip" : "conflict", newId: copyId });
        }
      }
      const last = list[list.length - 1];
      // إشارات السجلات الأخرى لنسخة التعارض تتبعها (المعرّفات المشتقة للملف الأجنبي حُدِّثت في localize).
      if (last.action === "conflict") remap.set(`${name}:${local.id}`, last.newId);
    }
    decisions[name] = list;
  }

  // الجولة 2: السجلات النهائية مع تحديث الإشارات.
  for (const name of SYNC_TABLES) {
    const plan: TablePlan = { add: 0, same: 0, conflict: 0 };
    const out: AnyImportRecord[] = [];
    const ids: string[] = [];
    for (const d of decisions[name]) {
      if (d.action === "same") {
        plan.same++;
        continue;
      }
      if (d.action === "skip") {
        if (name !== "settings") plan.conflict++;
        continue;
      }
      // I-8: رقم النسخة ونسخة السيرفر في الملف لا يُصدَّقان أبدًا، حتى لملفنا نحن: السجل يدخل كسجل جديد من هذا الجهاز
      // (rev يبدأ من 1 وبلا أساس سيرفر)، فإن كان عند السيرفر سجل بنفس المعرّف يظهر تعارض بدل كتابة صامتة فوقه.
      const rec: AnyImportRecord = { ...d.rec, id: d.newId, userId, rev: 0, baseServerRev: null, sync: "local" };
      for (const ref of REFS[name] ?? []) {
        const value = rec[ref.field];
        if (typeof value === "string") rec[ref.field] = remap.get(`${ref.table}:${value}`) ?? value;
      }
      if (name === "fitnessTests" && rec.details && typeof rec.details === "object") {
        const details = { ...(rec.details as Record<string, unknown>) };
        if (typeof details.sessionId === "string") details.sessionId = remap.get(`sessions:${details.sessionId}`) ?? details.sessionId;
        rec.details = details;
      }
      if (d.action === "conflict") plan.conflict++;
      else plan.add++;
      out.push(rec);
      ids.push(rec.id);
    }
    tables[name] = plan;
    records[name] = out;
    addedIds[name] = ids;
  }

  return { fileUserId: bundle.fileUserId, foreign, exportedAt: bundle.exportedAt, tables, conflicts, dateRange: from !== null && to !== null ? { from, to } : null, settingsSkipped, programsDeactivated, total, records, addedIds };
}

export async function activeProgramIds(repo: Repo, userId: string): Promise<string[]> {
  return (await repo.listRecords("userPrograms", userId)).filter((p) => p.active && p.startedOn).map((p) => p.id);
}

export function repoLookup(repo: Repo): Lookup {
  return async (table, id) => (await repo.db.table(table).get(id)) as AnyImportRecord | undefined;
}

export interface LastImport {
  at: string;
  source: "json" | "csv";
  fileName: string;
  ids: Partial<Record<SyncTableName, string[]>>;
  count: number;
  undoneAt: string | null;
}

const lastImportKey = (userId: string) => `dataio:lastImport:${userId}`;

export async function getLastImport(repo: Repo, userId: string): Promise<LastImport | null> {
  const row = await repo.db.meta.get(lastImportKey(userId));
  const v = row?.value as LastImport | undefined;
  return v && typeof v === "object" && typeof v.at === "string" ? v : null;
}

export async function rememberImport(repo: Repo, userId: string, entry: LastImport): Promise<void> {
  await repo.db.meta.put({ key: lastImportKey(userId), value: entry });
}

export interface ImportOutcome {
  added: number;
  unchanged: number;
  conflictsKept: number;
}

/**
 * ينفّذ الخطة: نسخة احتياطية «قبل الاستعادة» أولًا، ثم الكتابة، ثم تذكّر ما أُضيف للتراجع.
 * الخطة تُعاد من الملف لحظة التنفيذ (لا نثق بمعاينة قديمة).
 */
export async function applyImport(repo: Repo, userId: string, bundle: ValidBundle, mode: ConflictMode, fileName: string, now: () => Date = () => new Date()): Promise<ImportOutcome> {
  await repo.createBackup(userId, "pre-restore", 2);
  const plan = await planImport(bundle, userId, repoLookup(repo), mode, { activeProgramIds: await activeProgramIds(repo, userId) });
  const payload = {
    format: "matn-export" as const,
    version: 1 as const,
    schemaVersion: bundle.schemaVersion,
    exportedAt: bundle.exportedAt,
    userId,
    deviceId: "",
    tables: plan.records,
    conflicts: [],
  };
  const result = await repo.importData(payload, { userId });
  const count = SYNC_TABLES.reduce((sum, name) => sum + plan.addedIds[name].length, 0);
  const ids: Partial<Record<SyncTableName, string[]>> = {};
  for (const name of SYNC_TABLES) if (name !== "settings" && plan.addedIds[name].length) ids[name] = plan.addedIds[name];
  if (count > 0) await rememberImport(repo, userId, { at: now().toISOString(), source: "json", fileName: fileName.slice(0, 120), ids, count, undoneAt: null });
  const conflictsKept = SYNC_TABLES.reduce((sum, name) => sum + (mode === "keep_both" ? plan.tables[name].conflict : 0), 0);
  return { added: result.added - conflictsKept, unchanged: SYNC_TABLES.reduce((s, n) => s + plan.tables[n].same, 0) + result.unchanged, conflictsKept };
}

/**
 * التراجع عن آخر استيراد: حذف ناعم لكل سجل أضافه (يبقى 30 يومًا ويُسترجع من النسخة الاحتياطية).
 * سجل عُدِّل بعد الاستيراد يُحذف أيضًا (هو من الاستيراد)؛ سجل حُذف من قبل يُترك.
 */
export async function undoLastImport(repo: Repo, userId: string, now: () => Date = () => new Date()): Promise<number> {
  const last = await getLastImport(repo, userId);
  if (!last || last.undoneAt) return 0;
  let removed = 0;
  await repo.db.transaction("rw", repo.db.tables, async () => {
    // الجلسات أولًا: حذفها يحذف مجموعاتها بنفس الطابع.
    const order: SyncTableName[] = ["sessions", ...SYNC_TABLES.filter((t) => t !== "sessions" && t !== "settings" && t !== "setRevisions")];
    for (const name of order) {
      for (const id of last.ids[name] ?? []) {
        const rec = await repo.getRecord(name, id);
        if (!rec || rec.userId !== userId || rec.deletedAt !== null) continue;
        await repo.softDelete(name, id);
        removed++;
      }
    }
    await rememberImport(repo, userId, { ...last, undoneAt: now().toISOString() });
  });
  return removed;
}
