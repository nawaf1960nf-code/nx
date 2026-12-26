import { RATE_RULES } from "@/lib/auth/rate-limit";
import { emailOnlySchema } from "@/lib/auth/schemas";
import { fail, limit, ok, readJson } from "@/lib/server/api";
import { captcha, publicRoute, siteOrigin } from "@/lib/server/guards";
import { getStatelessSupabase } from "@/lib/supabase/stateless";

/** إعادة إرسال رسالة التأكيد. الرد واحد دائمًا. */
export function POST(request: Request) {
  return publicRoute("auth/resend", request, [{ rule: RATE_RULES.resendIp }], async () => {
    const body = await readJson(request, emailOnlySchema);
    if ("response" in body) return body.response;
    const limited = await limit(request, [{ rule: RATE_RULES.resendEmail, subject: body.data.email }]);
    if (limited) return limited;
    const human = await captcha(request, body.data.turnstileToken);
    if ("response" in human) return human.response;
    const supabase = getStatelessSupabase();
    if (!supabase) return fail("not_configured", 503);
    const { error } = await supabase.auth.resend({ type: "signup", email: body.data.email, options: { emailRedirectTo: `${siteOrigin(request)}/auth/confirm` } });
    if (error && error.status !== undefined && error.status >= 500) return fail("server", 502);
    return ok();
  });
}
