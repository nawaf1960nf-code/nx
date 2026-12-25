import { RATE_RULES } from "@/lib/auth/rate-limit";
import { signupSchema } from "@/lib/auth/schemas";
import { serverEnv } from "@/lib/env/server";
import { fail, ok, readJson } from "@/lib/server/api";
import { captcha, publicRoute, siteOrigin } from "@/lib/server/guards";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * إنشاء حساب. كلمة السر تمر من هنا إلى سوبابيس مباشرة ولا تُخزَّن ولا تُسجَّل.
 * الرد واحد سواء كان الإيميل جديدًا أو مسجلًا من قبل: «افحص بريدك».
 */
export function POST(request: Request) {
  return publicRoute("auth/signup", request, [{ rule: RATE_RULES.signupIp }], async () => {
    const body = await readJson(request, signupSchema);
    if ("response" in body) return body.response;
    const input = body.data;

    const human = await captcha(request, input.turnstileToken);
    if ("response" in human) return human.response;

    const supabase = await getServerSupabase();
    if (!supabase) return fail("not_configured", 503);

    const flags = await supabase.rpc("public_app_flags");
    const open = Array.isArray(flags.data) ? flags.data[0]?.signup_open : (flags.data as { signup_open?: boolean } | null)?.signup_open;
    if (open === false && !serverEnv().ownerEmails.includes(input.email)) return fail("signup_closed", 403);

    const { error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: {
        emailRedirectTo: `${siteOrigin(request)}/auth/confirm`,
        // بيانات الملف الشخصي فقط. الدور لا يُرسل أبدًا: القاعدة تحدده.
        data: { full_name: input.fullName, phone: input.phone, birth_date: input.birthDate },
      },
    });
    if (error) {
      if (error.code === "weak_password") return fail("validation", 422, { fields: { password: "password_common" } });
      if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") return fail("rate_limited", 429, { retryAfter: 3600 });
      if (error.code === "captcha_failed") return fail("captcha", 400);
      if (error.code === "signup_disabled") return fail("signup_closed", 403);
      // إيميل مسجل من قبل (حين يكون التأكيد معطلًا في سوبابيس): نفس رد النجاح حتى لا نكشف وجوده.
      if (error.code !== "user_already_exists" && error.code !== "email_exists") return fail("server", 502);
    }
    return ok({ next: "confirm" });
  });
}
