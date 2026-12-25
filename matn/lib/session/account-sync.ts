import type { MatnDB } from "@/lib/db/db";
import { GUEST_USER_ID } from "@/lib/db/schema";
import { SyncEngine, type SyncEngineOptions } from "@/lib/sync/engine";
import type { SyncReport, SyncTransport } from "@/lib/sync/types";

/**
 * ربط الحساب بالقاعدة المحلية ومحرك المزامنة (منطق صافٍ بلا رياكت ليُختبر مع النقل التجريبي في lib/sync).
 *
 * عند الدخول:
 * 1. سجلات الضيف على هذا الجهاز تنتقل للحساب (`reownGuestData`): نفس المعرّفات، تدخل الصندوق الصادر، لا يضيع ولا يتكرر شيء.
 * 2. محرك المزامنة يبدأ بهوية الحساب.
 * عند الخروج: المحرك يتوقف نهائيًا، ونسخة الجهاز تبقى كما هي تحت معرّف الحساب (docs/data-safety.md §8).
 */

export interface AccountSyncDeps {
  db: MatnDB;
  reownGuestData: (newUserId: string) => Promise<number>;
  createTransport: (userId: string) => SyncTransport;
  /** start = يشغّل المزامنة الدورية (المتصفح). الاختبارات تعطّله وتستدعي syncNow بنفسها. */
  autoStart?: boolean;
  engineOptions?: Partial<Omit<SyncEngineOptions, "db" | "transport" | "userId">>;
}

export interface SignInResult {
  userId: string;
  /** عدد سجلات الضيف التي انتقلت للحساب في هذا الدخول. */
  moved: number;
}

export class AccountSync {
  private current: { userId: string; engine: SyncEngine } | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly deps: AccountSyncDeps) {}

  get userId(): string | null {
    return this.current?.userId ?? null;
  }

  /** آمن للتكرار: نفس الحساب مرتين = لا شيء. حساب مختلف = يوقف الأول ثم يبدأ الثاني. */
  signIn(userId: string): Promise<SignInResult> {
    return this.serial(async () => {
      if (!userId || userId === GUEST_USER_ID) throw new Error("signIn needs a real account id");
      if (this.current?.userId === userId) return { userId, moved: 0 };
      this.stopEngine();
      const moved = await this.deps.reownGuestData(userId);
      const engine = new SyncEngine({ ...this.deps.engineOptions, db: this.deps.db, userId, transport: this.deps.createTransport(userId) });
      this.current = { userId, engine };
      if (this.deps.autoStart !== false) engine.start();
      return { userId, moved };
    });
  }

  /** يوقف المزامنة. لا يمسح ولا ينقل أي سجل. */
  signOut(): Promise<void> {
    return this.serial(async () => {
      this.stopEngine();
    });
  }

  syncNow(): Promise<SyncReport | null> {
    return this.current ? this.current.engine.syncNow({ force: true }) : Promise.resolve(null);
  }

  private stopEngine(): void {
    this.current?.engine.dispose();
    this.current = null;
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }
}
