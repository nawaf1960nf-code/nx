import { RATE_RULES } from "@/lib/auth/rate-limit";
import { loginSchema } from "@/lib/auth/schemas";
import { clientIp, countFailure, fail, ok, peekLimit, rateLimited, readJson } from "@/lib/server/api";
import { captcha, publicRoute } from "@/lib/server/guards";
import { serverEnv } from "@/lib/env/server";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * الدخول. رد الفشل واحد لكل الأسباب (إيميل غير موجود، كلمة سر خطأ، إيميل غير مؤكد، حساب معطَّل)
 * حتى لا يُعرف من الرد هل الإيميل مسجل.
 *
 * حدود المحاولات (AUD-05) مصممة حتى لا يقدر طرف ثالث على قفل صاحب الحساب:
 * 1. لكل عنوان: 20 محاولة / 15 دقيقة (قبل قراءة الجسم).
 * 2. لكل زوج (إيميل + عنوان): 10 محاولات فاشلة / 15 دقيقة ثم رفض. يوقف المخمِّن من عنوانه، ولا يمس صاحب الحساب من عنوان آخر.
 * 3. لكل إيميل من كل العناوين: بعد 30 محاولة فاشلة يُطلب فحص الإنسان مع كل محاولة (لا رفض): الهجوم الموزع يتعطل وصاحب الحساب يدخل.
 */
export function POST(request: Request) {
  return publicRoute("auth/login", request, [{ rule: RATE_RULES.loginIp }], async () => {
    const body = await readJson(request, loginSchema);
    if ("response" in body) return body.response;
    const { email, password, turnstileToken } = body.data;
    const pair = `${email}\n${clientIp(request)}`;

    const pairState = await peekLimit(RATE_RULES.loginPairFail, pair);
    if (!pairState.allowed) return rateLimited(pairState);

    const emailState = await peekLimit(RATE_RULES.loginEmailFail, email);
    if (!emailState.allowed && serverEnv().turnstileSecret) {
      if (!turnstileToken) return fail("captcha_required", 401);
      const human = await captcha(request, turnstileToken);
      if ("response" in human) return human.response;
    }

    const supabase = await getServerSupabase();
    if (!supabase) return fail("not_configured", 503);

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      if (error?.code === "over_request_rate_limit") return fail("rate_limited", 429, { retryAfter: 300 });
      if (error && error.status !== undefined && error.status >= 500) return fail("server", 502);
      await Promise.all([countFailure(RATE_RULES.loginPairFail, pair), countFailure(RATE_RULES.loginEmailFail, email)]);
      return fail("invalid_credentials", 401);
    }
    const { data: profile } = await supabase.from("profiles").select("disabled_at").eq("id", data.user.id).maybeSingle<{ disabled_at: string | null }>();
    if (profile?.disabled_at) {
      await supabase.auth.signOut({ scope: "local" });
      return fail("invalid_credentials", 401);
    }
    return ok({ userId: data.user.id });
  });
}
