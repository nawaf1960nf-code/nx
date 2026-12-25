import "server-only";
import { unstable_rethrow } from "next/navigation";
import type { NextResponse } from "next/server";
import type { RateRule } from "@/lib/auth/rate-limit";
import { verifyTurnstile } from "@/lib/auth/turnstile";
import { publicEnv } from "@/lib/env/public";
import { isProduction, serverEnv } from "@/lib/env/server";
import { clientIp, fail, gate, limit, logServerError } from "./api";
import { getSessionContext, type SessionContext } from "./session";

/**
 * أغلفة المسارات: كل مسار بيانات يمر من هنا، فلا يُنسى فحص.
 * الترتيب: الإعداد والأصل ← حد المحاولات ← الجلسة (من السيرفر) ← الصلاحية ← المنطق.
 */

type Handler<C> = (ctx: C) => Promise<NextResponse>;

async function guarded(route: string, fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await fn();
  } catch (err) {
    // أخطاء نكست الداخلية (مثل «هذا المسار يحتاج طلبًا حقيقيًا» وقت البناء) ليست أخطاء: تُعاد كما هي.
    unstable_rethrow(err);
    // لا رسالة ولا بيانات: اسم نوع الخطأ فقط.
    logServerError(route, err instanceof Error ? err.name : "unknown");
    return fail("server", 500);
  }
}

/** مسار عام (بلا جلسة): تسجيل، دخول، استرجاع. */
export function publicRoute(route: string, request: Request, rules: readonly { rule: RateRule; subject?: string }[], fn: () => Promise<NextResponse>): Promise<NextResponse> {
  return guarded(route, async () => {
    const blocked = gate(request) ?? (await limit(request, rules));
    return blocked ?? fn();
  });
}

/** مسار يحتاج مستخدمًا مسجلًا. حد المحاولات بمعرّف الحساب بعد التحقق منه. */
export function userRoute(route: string, request: Request, rule: RateRule, fn: Handler<SessionContext>): Promise<NextResponse> {
  return guarded(route, async () => {
    const blocked = gate(request);
    if (blocked) return blocked;
    const ctx = await getSessionContext();
    if (!ctx) return fail("unauthenticated", 401);
    const limited = await limit(request, [{ rule, subject: ctx.user.id }]);
    return limited ?? fn(ctx);
  });
}

/** مسار المالك. غير المالك يحصل على 404 (لا نكشف وجود اللوحة). */
export function ownerRoute(route: string, request: Request, rule: RateRule, fn: Handler<SessionContext>): Promise<NextResponse> {
  return guarded(route, async () => {
    const blocked = gate(request);
    if (blocked) return blocked;
    const ctx = await getSessionContext();
    if (!ctx || !ctx.isOwner) return fail("not_found", 404);
    const limited = await limit(request, [{ rule, subject: ctx.user.id }]);
    return limited ?? fn(ctx);
  });
}

/**
 * فحص الإنسان (Turnstile): موقعنا يتحقق من الرمز عند كلاودفلير، والفشل مغلق.
 * يرجع { response } إذا رُفض، أو {} إذا نجح.
 * خارج الإنتاج وبلا مفتاح سري: الفحص معطّل (والواجهة تخفي المربع).
 * لا نمرر الرمز لسوبابيس: خيار CAPTCHA في لوحة سوبابيس يجب أن يبقى مطفأ (الرمز يُستخدم مرة واحدة،
 * ولو فُعّل هناك لطُلب رمز عند الدخول أيضًا ونموذج الدخول لا يحمل مربعًا).
 */
export async function captcha(request: Request, token: string | undefined): Promise<{ response: NextResponse } | Record<string, never>> {
  const env = serverEnv();
  if (!env.turnstileSecret) return isProduction ? { response: fail("not_configured", 503) } : {};
  const expectedHostname = publicEnv.siteUrl ? new URL(publicEnv.siteUrl).hostname : null;
  const result = await verifyTurnstile({ secret: env.turnstileSecret, token, remoteIp: clientIp(request), expectedHostname });
  return result.ok ? {} : { response: fail("captcha", 400) };
}

export function siteOrigin(request: Request): string {
  return publicEnv.siteUrl ?? new URL(request.url).origin;
}
