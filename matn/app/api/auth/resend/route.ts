import { RATE_RULES } from "@/lib/auth/rate-limit";
import { emailOnlySchema } from "@/lib/auth/schemas";
import { fail, ok, readJson } from "@/lib/server/api";
import { captcha, publicRoute, siteOrigin } from "@/lib/server/guards";
import { getServerSupabase } from "@/lib/supabase/server";

/** إعادة إرسال رسالة التأكيد. الرد واحد دائمًا. */
export async function POST(request: Request) {
  let subject = "invalid";
  try {
    const peek = emailOnlySchema.shape.email.safeParse(((await request.clone().json()) as { email?: unknown }).email);
    if (peek.success) subject = peek.data;
  } catch {
    /* يُرفض لاحقًا */
  }
  return publicRoute("auth/resend", request, [{ rule: RATE_RULES.resendIp }, { rule: RATE_RULES.resendEmail, subject }], async () => {
    const body = await readJson(request, emailOnlySchema);
    if ("response" in body) return body.response;
    const human = await captcha(request, body.data.turnstileToken);
    if ("response" in human) return human.response;
    const supabase = await getServerSupabase();
    if (!supabase) return fail("not_configured", 503);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: body.data.email,
      options: { emailRedirectTo: `${siteOrigin(request)}/auth/confirm` },
    });
    if (error?.code === "captcha_failed") return fail("captcha", 400);
    if (error && error.status !== undefined && error.status >= 500) return fail("server", 502);
    return ok();
  });
}
