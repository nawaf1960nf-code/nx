import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { checkAll, clientAddress, MemoryRateStore, rateKey, SHARED_ADDRESS, sharedBucketPolicy, type RateDecision, type RateRule, type RateStore } from "@/lib/auth/rate-limit";
import { fieldErrors } from "@/lib/auth/schemas";
import { publicEnv } from "@/lib/env/public";
import { assertServerEnv, isProduction, serverEnv } from "@/lib/env/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { API_CSP, isAllowedOrigin } from "./security-headers";

/**
 * أدوات مشتركة لكل مسارات /api: شكل الرد، فحص الأصل (CORS/CSRF)، قراءة JSON بحد حجم، حد المحاولات.
 * الردود لا تحمل أبدًا نص خطأ داخلي؛ فقط رمز قصير يترجمه المتصفح.
 */

export type ApiErrorCode =
  | "not_configured"
  | "bad_origin"
  | "bad_request"
  | "validation"
  | "rate_limited"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "captcha"
  | "captcha_required"
  | "link_invalid"
  | "link_other_browser"
  | "invalid_credentials"
  | "email_not_confirmed"
  | "signup_closed"
  | "phone_taken"
  | "confirm_mismatch"
  | "share_exists"
  | "server";

const BASE_HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": API_CSP,
  "X-Content-Type-Options": "nosniff",
} as const;

export function ok<T extends Record<string, unknown>>(data: T = {} as T, init: { status?: number; headers?: Record<string, string> } = {}): NextResponse {
  return NextResponse.json({ ok: true, ...data }, { status: init.status ?? 200, headers: { ...BASE_HEADERS, ...init.headers } });
}

export function fail(code: ApiErrorCode, status: number, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json({ ok: false, error: code, ...extra }, { status, headers: { ...BASE_HEADERS, ...headers } });
}

export function rateLimited(decision: RateDecision): NextResponse {
  return fail("rate_limited", 429, { retryAfter: decision.retryAfterSeconds }, { "Retry-After": String(decision.retryAfterSeconds) });
}

/** الأصول المسموحة: أصل الموقع المعلن + أصل الطلب نفسه (نفس الخادم). لا نجمة أبدًا. */
export function allowedOrigins(request: Request): string[] {
  const out = new Set<string>();
  if (publicEnv.siteUrl) out.add(publicEnv.siteUrl);
  // بدون أصل معلن (تشغيل محلي): الأصل الذي وصل عليه الطلب فقط.
  if (!publicEnv.siteUrl || !isProduction) out.add(new URL(request.url).origin);
  const host = request.headers.get("host");
  if (!publicEnv.siteUrl && host) {
    out.add(`http://${host}`);
    out.add(`https://${host}`);
  }
  return [...out];
}

/**
 * كل طلب يغيّر شيئًا يجب أن يأتي من صفحات الموقع نفسه:
 * ترويسة Origin مطابقة، وSec-Fetch-Site ليست cross-site، والمحتوى JSON (لا يُرسل من نموذج HTML عابر للمواقع).
 */
export function checkOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  const mutating = !["GET", "HEAD"].includes(request.method);
  if (!isAllowedOrigin(origin, allowedOrigins(request))) return fail("bad_origin", 403);
  if (site === "cross-site") return fail("bad_origin", 403);
  if (mutating && origin === null && site !== "same-origin") return fail("bad_origin", 403);
  return null;
}

const MAX_BODY_BYTES = 32 * 1024;

/** يقرأ الجسم بسقف: يتوقف عند تجاوزه بدل تحميل طلب كبير كله في الذاكرة. */
async function readCapped(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

export async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<{ data: z.infer<S> } | { response: NextResponse }> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) return { response: fail("bad_request", 415) };
  let text: string | null;
  try {
    text = await readCapped(request, MAX_BODY_BYTES);
  } catch {
    return { response: fail("bad_request", 400) };
  }
  if (text === null) return { response: fail("bad_request", 413) };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { response: fail("bad_request", 400) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { response: fail("validation", 422, { fields: fieldErrors(parsed.error) }) };
  return { data: parsed.data };
}

let missingHeaderLogged = false;

/**
 * عنوان العميل لبصمة حد المحاولات فقط (لا يُخزَّن). يُقرأ من ترويسة الوسيط الموثوق وحدها (TRUSTED_IP_HEADER،
 * أو ترويسة فيرسل تلقائيًا على فيرسل). بلا هذه الترويسة في الطلب: العنوان المشترك (SHARED_ADDRESS).
 * في الإنتاج الضبط إلزامي (RL-01)؛ طلب بلا الترويسة هناك تجاوز الوسيط، أو الوسيط لا يكتبها (خطأ إعداد: يُسجَّل مرة).
 * ⚠ سلوك فيرسل (أنه يكتب هذه الترويسة فوق ما يرسله العميل) من توثيقهم ولم يُجرَّب على نشر حقيقي.
 */
export function clientIp(request: Request): string {
  const header = serverEnv().trustedIpHeader;
  const address = clientAddress(request.headers, header);
  if (address === SHARED_ADDRESS && header && isProduction && !missingHeaderLogged) {
    missingHeaderLogged = true;
    logServerError("rate-limit", "trusted_ip_header_missing_in_request");
  }
  return address;
}

/** هل هذا الطلب في العدّاد المشترك وفحص الإنسان متاح؟ عندها حدود «لكل عنوان» لا ترفض، والمسار يطلب فحص الإنسان (RL-01). */
export function sharedBucketNeedsHuman(request: Request): boolean {
  return sharedBucketPolicy(clientIp(request), Boolean(serverEnv().turnstileSecret)) === "human";
}

class PgRateStore implements RateStore {
  async hit(key: string, rule: RateRule): Promise<RateDecision> {
    const admin = getAdminSupabase();
    if (!admin) throw new Error("rate store unavailable");
    const { data, error } = await admin.rpc("rate_limit_hit", { p_key: key, p_max: rule.max, p_window_seconds: rule.windowSeconds });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) throw new Error("rate store error");
    return { allowed: row.allowed === true, remaining: Number(row.remaining ?? 0), retryAfterSeconds: Number(row.retry_after_seconds ?? 0) };
  }

  async peek(key: string, rule: RateRule): Promise<RateDecision> {
    const admin = getAdminSupabase();
    if (!admin) throw new Error("rate store unavailable");
    const { data, error } = await admin.rpc("rate_limit_peek", { p_key: key, p_max: rule.max, p_window_seconds: rule.windowSeconds });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) throw new Error("rate store error");
    return { allowed: row.allowed === true, remaining: Number(row.remaining ?? 0), retryAfterSeconds: Number(row.retry_after_seconds ?? 0) };
  }
}

const memoryStore = new MemoryRateStore();
const pgStore = new PgRateStore();

/**
 * قاعدة حد: بلا subject المفتاح هو عنوان العميل. قواعد «لكل عنوان» لا تُطبَّق على العدّاد المشترك في الإنتاج (RL-01):
 * هناك لا يوجد عنوان يُحاسَب، وأي حد عليه يعني أن زائرًا واحدًا يقفل المسار على الجميع.
 */
export interface LimitRule {
  rule: RateRule;
  subject?: string;
}

/**
 * عدّاد واحد يُزاد ويرجع القرار بلا رد جاهز (للمسار الذي يقرر بنفسه ماذا يفعل عند الامتلاء).
 * تعطّل القاعدة في الإنتاج = مرفوض (فشل مغلق)، مثل `limit`.
 */
export async function hitLimit(rule: RateRule, subject: string): Promise<RateDecision> {
  const key = await rateKey(rule, subject, serverEnv().rateLimitSalt);
  const local = await memoryStore.hit(key, rule);
  if (!local.allowed || !serverEnv().serviceRoleKey) return local;
  try {
    return await pgStore.hit(key, rule);
  } catch {
    return isProduction ? { allowed: false, remaining: 0, retryAfterSeconds: 60 } : local;
  }
}

/**
 * يطبق الحدود. المخزن: بوستجرس إذا مفتاح الخدمة موجود، وإلا الذاكرة (تشغيل محلي).
 * إذا تعطلت القاعدة: في الإنتاج نرفض (فشل مغلق) لمسارات الدخول؛ الذاكرة تبقى حاجزًا ثانيًا.
 */
export async function limit(request: Request, rules: readonly LimitRule[]): Promise<NextResponse | null> {
  const salt = serverEnv().rateLimitSalt;
  const ip = clientIp(request);
  // RL-01: العدّاد المشترك (طلب بلا ترويسة الوسيط الموثوق) لا يُحاسَب بقواعد «لكل عنوان»: زائر واحد لا يقفل الباب على الجميع.
  // التسجيل والاسترجاع وإعادة الإرسال تفحص الإنسان مع كل طلب، والدخول يطلبه عند الامتلاء، ورابط البريد يحمل رمزًا لا يُخمَّن.
  const shared = sharedBucketNeedsHuman(request) || (isProduction && ip === SHARED_ADDRESS);
  const active = rules.filter((r) => !(shared && r.subject === undefined));
  const checks = await Promise.all(active.map(async ({ rule, subject }) => ({ rule, key: await rateKey(rule, subject ?? ip, salt) })));
  const local = await checkAll(memoryStore, checks);
  if (!local.allowed) return rateLimited(local);
  if (!serverEnv().serviceRoleKey) return null;
  try {
    const decision = await checkAll(pgStore, checks);
    return decision.allowed ? null : rateLimited(decision);
  } catch {
    return isProduction ? fail("server", 503) : null;
  }
}

/**
 * عدّاد يُقرأ بلا زيادة (للمحاولات الفاشلة فقط). يرجع القرار؛ تعطّل القاعدة في الإنتاج = مرفوض (فشل مغلق).
 */
export async function peekLimit(rule: RateRule, subject: string): Promise<RateDecision> {
  const key = await rateKey(rule, subject, serverEnv().rateLimitSalt);
  const local = await memoryStore.peek(key, rule);
  if (!local.allowed || !serverEnv().serviceRoleKey) return local;
  try {
    return await pgStore.peek(key, rule);
  } catch {
    return isProduction ? { allowed: false, remaining: 0, retryAfterSeconds: 60 } : local;
  }
}

/** يسجّل محاولة فاشلة في العدّادين (الذاكرة والقاعدة). لا يرمي: فشل التسجيل لا يغيّر رد الطلب. */
export async function countFailure(rule: RateRule, subject: string): Promise<void> {
  const key = await rateKey(rule, subject, serverEnv().rateLimitSalt);
  await memoryStore.hit(key, rule);
  if (!serverEnv().serviceRoleKey) return;
  try {
    await pgStore.hit(key, rule);
  } catch {
    /* العدّاد المحلي سُجّل */
  }
}

/** بوابة كل مسار حسابات: الإعداد مكتمل + الأصل صحيح. */
export function gate(request: Request): NextResponse | null {
  if (!publicEnv.accountsConfigured) return fail("not_configured", 503);
  try {
    assertServerEnv();
  } catch {
    // الرسالة التفصيلية (أسماء المتغيرات) تظهر في سجل السيرفر عند الإقلاع، لا للعميل.
    return fail("not_configured", 503);
  }
  return checkOrigin(request);
}

/** يسجل حدثًا بلا بيانات مستخدم: اسم المسار ورمز الخطأ فقط. */
export function logServerError(route: string, code: string): void {
  console.error(`[matn] ${route}: ${code}`);
}
