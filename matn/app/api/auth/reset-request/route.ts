import { RATE_RULES } from "@/lib/auth/rate-limit";
import { emailOnlySchema } from "@/lib/auth/schemas";
import { fail, ok, readJson } from "@/lib/server/api";
import { captcha, publicRoute, siteOrigin } from "@/lib/server/guards";
import { getServerSupabase } from "@/lib/supabase/server";

/** طلب استرجاع كلمة السر. الرد واحد دائمًا: لا نقول هل الإيميل مسجل. */
export async function POST(request: Request) {
  let subject = "invalid";
  try {
    const peek = emailOnlySchema.shape.email.safeParse(((await request.clone().json()) as { email?: unknown }).email);
    if (peek.success) subject = peek.data;
  } catch {
    /* يُرفض لاحقًا */
  }
  return publicRoute("auth/reset-request", request, [{ rule: RATE_RULES.resetIp }, { rule: RATE_RULES.resetEmail, subject }], async () => {
    const body = await readJson(request, emailOnlySchema);
    if ("response" in body) return body.response;
    const human = await captcha(request, body.data.turnstileToken);
    if ("response" in human) return human.response;
    const supabase = await getServerSupabase();
    if (!supabase) return fail("not_configured", 503);
    const { error } = await supabase.auth.resetPasswordForEmail(body.data.email, {
      redirectTo: `${siteOrigin(request)}/auth/confirm?next=/reset/update`,
    });
    if (error?.code === "captcha_failed") return fail("captcha", 400);
    if (error && error.status !== undefined && error.status >= 500) return fail("server", 502);
    return ok();
  });
}
