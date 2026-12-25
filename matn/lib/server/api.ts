import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { checkAll, MemoryRateStore, rateKey, type RateDecision, type RateRule, type RateStore } from "@/lib/auth/rate-limit";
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

export async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<{ data: z.infer<S> } | { response: NextResponse }> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) return { response: fail("bad_request", 415) };
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { response: fail("bad_request", 400) };
  }
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return { response: fail("bad_request", 413) };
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

/** عنوان العميل كما يراه الوسيط الموثوق (فيرسل يكتب x-forwarded-for). يُستخدم لبصمة حد المحاولات فقط ولا يُخزَّن. */
export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return "unknown";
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
}

const memoryStore = new MemoryRateStore();
const pgStore = new PgRateStore();

/**
 * يطبق الحدود. المخزن: بوستجرس إذا مفتاح الخدمة موجود، وإلا الذاكرة (تشغيل محلي).
 * إذا تعطلت القاعدة: في الإنتاج نرفض (فشل مغلق) لمسارات الدخول؛ الذاكرة تبقى حاجزًا ثانيًا.
 */
export async function limit(request: Request, rules: readonly { rule: RateRule; subject?: string }[]): Promise<NextResponse | null> {
  const salt = serverEnv().rateLimitSalt;
  const ip = clientIp(request);
  const checks = await Promise.all(rules.map(async ({ rule, subject }) => ({ rule, key: await rateKey(rule, subject ?? ip, salt) })));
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
