/**
 * حد المحاولات: نافذة ثابتة لكل مفتاح.
 *
 * الاختيار: الموقع يعمل على دوال بلا خادم (كل طلب قد يصل نسخة مختلفة)، فالعدّاد في الذاكرة لا يكفي.
 * العدّاد الحقيقي في بوستجرس (`public.rate_limit_hit`، supabase/migrations/…_accounts.sql) ويُستدعى بمفتاح الخدمة.
 * المنطق هنا نسخة مطابقة تُستخدم للاختبار وللتشغيل المحلي بلا قاعدة. وفوقه حدود سوبابيس نفسها على مسارات Auth.
 */

export interface RateRule {
  /** اسم الفعل: يدخل في المفتاح. */
  name: string;
  max: number;
  windowSeconds: number;
}

export interface RateDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateWindow {
  windowStart: number;
  hits: number;
}

/** الحدود المعتمدة. المفتاح = الفعل + بصمة العنوان، وللدخول والاسترجاع مفتاح ثانٍ ببصمة الإيميل. */
export const RATE_RULES = {
  signupIp: { name: "signup:ip", max: 5, windowSeconds: 3600 },
  loginIp: { name: "login:ip", max: 20, windowSeconds: 900 },
  // AUD-05: هذان العدّادان يحسبان المحاولات الفاشلة فقط، ولا يقفلان صاحب الحساب:
  // الزوج (إيميل + عنوان) يوقف من يخمّن من عنوانه هو؛ والعدّاد العام للإيميل يطلب فحص الإنسان بدل الرفض.
  loginPairFail: { name: "login:pair", max: 10, windowSeconds: 900 },
  loginEmailFail: { name: "login:email", max: 30, windowSeconds: 900 },
  confirmIp: { name: "confirm:ip", max: 20, windowSeconds: 900 },
  resetIp: { name: "reset:ip", max: 5, windowSeconds: 3600 },
  resetEmail: { name: "reset:email", max: 3, windowSeconds: 3600 },
  resendIp: { name: "resend:ip", max: 5, windowSeconds: 3600 },
  resendEmail: { name: "resend:email", max: 3, windowSeconds: 3600 },
  passwordUpdate: { name: "password:update", max: 10, windowSeconds: 3600 },
  accountRead: { name: "account:read", max: 120, windowSeconds: 60 },
  accountWrite: { name: "account:write", max: 30, windowSeconds: 600 },
  accountDelete: { name: "account:delete", max: 5, windowSeconds: 3600 },
  accountExport: { name: "account:export", max: 10, windowSeconds: 3600 },
  photoShare: { name: "photo:share", max: 10, windowSeconds: 3600 },
  adminRead: { name: "admin:read", max: 240, windowSeconds: 60 },
  adminWrite: { name: "admin:write", max: 60, windowSeconds: 600 },
  publicRead: { name: "public:read", max: 120, windowSeconds: 60 },
} as const satisfies Record<string, RateRule>;

/** خطوة واحدة: الحالة السابقة (أو null) + الآن → الحالة الجديدة والقرار. نفس منطق دالة القاعدة. */
export function hit(prev: RateWindow | null, rule: Pick<RateRule, "max" | "windowSeconds">, nowMs: number): { next: RateWindow; decision: RateDecision } {
  const windowMs = rule.windowSeconds * 1000;
  const expired = prev === null || prev.windowStart + windowMs <= nowMs;
  const next: RateWindow = expired ? { windowStart: nowMs, hits: 1 } : { windowStart: prev.windowStart, hits: prev.hits + 1 };
  const allowed = next.hits <= rule.max;
  return {
    next,
    decision: {
      allowed,
      remaining: Math.max(rule.max - next.hits, 0),
      retryAfterSeconds: allowed ? 0 : Math.max(Math.ceil((next.windowStart + windowMs - nowMs) / 1000), 1),
    },
  };
}

/** قراءة بلا زيادة: هل ما زال تحت الحد؟ نفس منطق `public.rate_limit_peek`. */
export function peek(prev: RateWindow | null, rule: Pick<RateRule, "max" | "windowSeconds">, nowMs: number): RateDecision {
  const windowMs = rule.windowSeconds * 1000;
  const hits = prev === null || prev.windowStart + windowMs <= nowMs ? 0 : prev.hits;
  const allowed = hits < rule.max;
  return {
    allowed,
    remaining: Math.max(rule.max - hits, 0),
    retryAfterSeconds: allowed || prev === null ? 0 : Math.max(Math.ceil((prev.windowStart + windowMs - nowMs) / 1000), 1),
  };
}

export interface RateStore {
  hit(key: string, rule: RateRule): Promise<RateDecision>;
  peek(key: string, rule: RateRule): Promise<RateDecision>;
}

/** مخزن في الذاكرة: للاختبارات والتشغيل المحلي بلا قاعدة فقط. */
export class MemoryRateStore implements RateStore {
  private readonly windows = new Map<string, RateWindow>();
  constructor(private readonly now: () => number = Date.now, private readonly maxKeys = 10_000) {}

  async hit(key: string, rule: RateRule): Promise<RateDecision> {
    const now = this.now();
    const { next, decision } = hit(this.windows.get(key) ?? null, rule, now);
    if (!this.windows.has(key) && this.windows.size >= this.maxKeys) {
      for (const [k, w] of this.windows) if (w.windowStart + 2 * 86_400_000 < now) this.windows.delete(k);
      if (this.windows.size >= this.maxKeys) this.windows.clear();
    }
    this.windows.set(key, next);
    return decision;
  }

  async peek(key: string, rule: RateRule): Promise<RateDecision> {
    return peek(this.windows.get(key) ?? null, rule, this.now());
  }
}

/**
 * «العنوان» الذي يتشاركه كل طلب وصل بلا ترويسة الوسيط الموثوق. في الإنتاج الترويسة إلزامية (lib/env/schema.ts)،
 * فلا يقع هنا إلا طلب تجاوز الوسيط؛ ومع ذلك هذا العدّاد المشترك لا يقفل الدخول ولا التسجيل على أحد:
 * عند امتلائه يُطلب فحص الإنسان بدل الرفض (RL-01، انظر `sharedBucketPolicy`).
 */
export const SHARED_ADDRESS = "untrusted";

/**
 * عنوان العميل من الترويسة التي يكتبها الوسيط الموثوق فقط (AUD-07). بلا ترويسة موثوقة: قيمة ثابتة،
 * فيتشارك الجميع عدّادًا واحدًا بدل أن يختار كل عميل «عنوانه» ويصفّر حدّه متى شاء.
 */
export function clientAddress(headers: { get(name: string): string | null }, trustedHeader: string | null): string {
  if (!trustedHeader) return SHARED_ADDRESS;
  const raw = headers.get(trustedHeader);
  if (!raw) return SHARED_ADDRESS;
  // x-forwarded-for قد يحمل سلسلة؛ الوسيط الموثوق يكتب عنوان العميل أولًا.
  const first = raw.split(",")[0].trim();
  return first !== "" && first.length <= 64 && /^[0-9a-fA-F:.]+$/.test(first) ? first.toLowerCase() : SHARED_ADDRESS;
}

/**
 * ماذا يحدث حين يمتلئ عدّاد «لكل عنوان» والعنوان هو المشترك؟ (RL-01)
 * - "refuse": العنوان حقيقي (أو لا فحص إنسان متاح): الرفض العادي.
 * - "human": العدّاد مشترك وفحص الإنسان متاح: لا رفض؛ المسار يطلب فحص الإنسان (أو هو يطلبه أصلًا مع كل طلب).
 * زائر واحد لا يقدر بهذا أن يقفل الباب على الباقين، ولا أن يصفّر حدّه باختيار ترويسته.
 */
export function sharedBucketPolicy(address: string, humanCheckAvailable: boolean): "refuse" | "human" {
  return address === SHARED_ADDRESS && humanCheckAvailable ? "human" : "refuse";
}

/** بصمة SHA-256 للمُعرِّف (عنوان أو إيميل) مع ملح سري: القاعدة لا ترى القيمة الخام. */
export async function rateKey(rule: RateRule, subject: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}\n${rule.name}\n${subject}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const hex = Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${rule.name}:${hex}`;
}

/** يفحص عدة قواعد معًا؛ أول رفض يكفي (لكن كل العدّادات تُحسب حتى لا يُستنزف مفتاح دون الآخر). */
export async function checkAll(store: RateStore, checks: readonly { key: string; rule: RateRule }[]): Promise<RateDecision> {
  let worst: RateDecision = { allowed: true, remaining: Number.MAX_SAFE_INTEGER, retryAfterSeconds: 0 };
  for (const c of checks) {
    const d = await store.hit(c.key, c.rule);
    if (!d.allowed && (worst.allowed || d.retryAfterSeconds > worst.retryAfterSeconds)) worst = d;
    else if (worst.allowed && d.remaining < worst.remaining) worst = d;
  }
  return worst;
}
