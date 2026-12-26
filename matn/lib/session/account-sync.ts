import type { MatnDB } from "@/lib/db/db";
import { GUEST_USER_ID } from "@/lib/db/schema";
import { SYNC_TABLES } from "@/lib/domain/types";
import { SyncEngine, type SyncEngineOptions } from "@/lib/sync/engine";
import type { SyncReport, SyncTransport } from "@/lib/sync/types";

/**
 * ربط الحساب بالقاعدة المحلية ومحرك المزامنة (منطق صافٍ بلا رياكت ليُختبر مع النقل التجريبي في lib/sync).
 *
 * عند الدخول (AUD-01):
 * 1. إذا على هذا الجهاز بيانات ضيف ولم يقرر صاحب الجهاز مصيرها مع هذا الحساب: **لا يُنقل شيء ولا تبدأ المزامنة**.
 *    الواجهة تسأل سؤالًا صريحًا يسمّي الحساب، ثم تستدعي `resolveGuest`.
 *    - "move": سجلات الضيف تنتقل للحساب (`reownGuestData`: نفس المعرّفات، تدخل الصندوق الصادر، لا يضيع ولا يتكرر شيء).
 *    - "keep": تبقى تحت هوية الضيف على الجهاز، لا تُرفع، ويُتذكر القرار لهذا الحساب على هذا الجهاز.
 *    من اختار النقل سابقًا ثم ظهرت بيانات ضيف جديدة (جهاز مشترك) يُسأل من جديد؛ لا نقل صامت أبدًا.
 * 2. بعد القرار (أو إذا لا بيانات ضيف): محرك المزامنة يبدأ بهوية الحساب.
 * عند الخروج: المحرك يتوقف نهائيًا، ونسخة الجهاز تبقى كما هي تحت معرّف الحساب (docs/data-safety.md §8).
 */

export type GuestDecision = "moved" | "kept";
export type GuestChoice = "move" | "keep";

/** قرار صاحب الجهاز لكل حساب، محفوظ على الجهاز نفسه. */
export interface GuestDecisionStore {
  get(userId: string): GuestDecision | null;
  set(userId: string, decision: GuestDecision): void;
}

export interface AccountSyncDeps {
  db: MatnDB;
  reownGuestData: (newUserId: string) => Promise<number>;
  createTransport: (userId: string) => SyncTransport;
  decisions: GuestDecisionStore;
  /** start = يشغّل المزامنة الدورية (المتصفح). الاختبارات تعطّله وتستدعي syncNow بنفسها. */
  autoStart?: boolean;
  engineOptions?: Partial<Omit<SyncEngineOptions, "db" | "transport" | "userId">>;
}

export interface SignInResult {
  userId: string;
  /** سجلات ضيف تنتظر قرار صاحب الجهاز. أكبر من صفر = المزامنة لم تبدأ. */
  pendingGuest: number;
  /** سجلات ضيف باقية على الجهاز بقرار سابق «أبقها على الجهاز». */
  keptGuest: number;
}

export function memoryGuestDecisions(): GuestDecisionStore {
  const map = new Map<string, GuestDecision>();
  return { get: (id) => map.get(id) ?? null, set: (id, d) => void map.set(id, d) };
}

/** عدد سجلات الضيف على هذا الجهاز (كل جداول المزامنة). */
export async function countGuestRecords(db: MatnDB): Promise<number> {
  let total = 0;
  for (const name of SYNC_TABLES) total += await db.table(name).where("userId").equals(GUEST_USER_ID).count();
  return total;
}

export class AccountSync {
  private current: { userId: string; engine: SyncEngine | null } | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: AccountSyncDeps) {}

  get userId(): string | null {
    return this.current?.userId ?? null;
  }

  /** هل المزامنة تعمل؟ (false ما دام قرار بيانات الضيف معلّقًا) */
  get syncing(): boolean {
    return Boolean(this.current?.engine);
  }

  /** آمن للتكرار: نفس الحساب مرتين = لا شيء. حساب مختلف = يوقف الأول ثم يبدأ الثاني. */
  signIn(userId: string): Promise<SignInResult> {
    return this.serial(async () => {
      if (!userId || userId === GUEST_USER_ID) throw new Error("signIn needs a real account id");
      if (this.current?.userId !== userId) {
        this.stopEngine();
        this.current = { userId, engine: null };
      }
      const guest = await countGuestRecords(this.deps.db);
      const decision = this.deps.decisions.get(userId);
      if (guest > 0 && decision !== "kept") return { userId, pendingGuest: this.current?.engine ? 0 : guest, keptGuest: 0 };
      this.startEngine(userId);
      return { userId, pendingGuest: 0, keptGuest: guest };
    });
  }

  /**
   * قرار صاحب الجهاز الصريح. يرجع عدد السجلات التي انتقلت (صفر عند "keep").
   * يصلح أيضًا لاحقًا من صفحة الحساب: من اختار الإبقاء يقدر ينقل متى شاء.
   */
  resolveGuest(choice: GuestChoice): Promise<number> {
    return this.serial(async () => {
      const userId = this.current?.userId;
      if (!userId) throw new Error("resolveGuest needs a signed-in account");
      let moved = 0;
      if (choice === "move") {
        moved = await this.deps.reownGuestData(userId);
        this.deps.decisions.set(userId, "moved");
      } else {
        this.deps.decisions.set(userId, "kept");
      }
      const engine = this.startEngine(userId);
      if (moved > 0 && this.deps.autoStart !== false) void engine.syncNow({ force: true }).catch(() => undefined);
      return moved;
    });
  }

  /** يوقف المزامنة. لا يمسح ولا ينقل أي سجل. */
  signOut(): Promise<void> {
    return this.serial(async () => {
      this.stopEngine();
      this.current = null;
    });
  }

  syncNow(): Promise<SyncReport | null> {
    return this.current?.engine ? this.current.engine.syncNow({ force: true }) : Promise.resolve(null);
  }

  /**
   * بعد إدخال عبارة السر على هذا الجهاز: السجلات الخاصة التي تجاوزها السحب وهي مقفلة تُسحب من جديد.
   * إعادة السحب من البداية آمنة: المحرك يتجاهل ما عنده نسخته ولا يكتب فوق تعديل محلي.
   */
  async pullAgain(): Promise<SyncReport | null> {
    const userId = this.current?.userId;
    if (!userId || !this.current?.engine) return null;
    await this.deps.db.meta.delete(`sync:cursor:${userId}`);
    return this.syncNow();
  }

  private startEngine(userId: string): SyncEngine {
    if (this.current?.userId === userId && this.current.engine) return this.current.engine;
    const engine = new SyncEngine({ ...this.deps.engineOptions, db: this.deps.db, userId, transport: this.deps.createTransport(userId) });
    this.current = { userId, engine };
    if (this.deps.autoStart !== false) engine.start();
    return engine;
  }

  private stopEngine(): void {
    this.current?.engine?.dispose();
    if (this.current) this.current.engine = null;
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }
}
