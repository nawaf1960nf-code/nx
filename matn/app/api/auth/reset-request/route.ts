import { cookies } from "next/headers";
import { linkIntentCookie, linkIntentValue } from "@/lib/auth/link-intent";
import { RATE_RULES } from "@/lib/auth/rate-limit";
import { emailOnlySchema } from "@/lib/auth/schemas";
import { isProduction, serverEnv } from "@/lib/env/server";
import { fail, limit, ok, readJson } from "@/lib/server/api";
import { captcha, publicRoute, siteOrigin } from "@/lib/server/guards";
import { getStatelessSupabase } from "@/lib/supabase/stateless";

/** طلب استرجاع كلمة السر. الرد واحد دائمًا: لا نقول هل الإيميل مسجل. */
export function POST(request: Request) {
  return publicRoute("auth/reset-request", request, [{ rule: RATE_RULES.resetIp }], async () => {
    const body = await readJson(request, emailOnlySchema);
    if ("response" in body) return body.response;
    const limited = await limit(request, [{ rule: RATE_RULES.resetEmail, subject: body.data.email }]);
    if (limited) return limited;
    const human = await captcha(request, body.data.turnstileToken);
    if ("response" in human) return human.response;
    const supabase = getStatelessSupabase();
    if (!supabase) return fail("not_configured", 503);
    const { error } = await supabase.auth.resetPasswordForEmail(body.data.email, { redirectTo: `${siteOrigin(request)}/auth/confirm` });
    if (error && error.status !== undefined && error.status >= 500) return fail("server", 502);
    // الرابط يُقبل في هذا المتصفح ولهذا الإيميل فقط (AUD-01). يوضع دائمًا، مسجلًا كان الإيميل أو لا.
    (await cookies()).set(linkIntentCookie(await linkIntentValue(body.data.email, serverEnv().rateLimitSalt), isProduction));
    return ok();
  });
}
