import { RATE_RULES } from "@/lib/auth/rate-limit";
import { signupSchema } from "@/lib/auth/schemas";
import { serverEnv } from "@/lib/env/server";
import { fail, ok, readJson } from "@/lib/server/api";
import { captcha, publicRoute, siteOrigin } from "@/lib/server/guards";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getStatelessSupabase } from "@/lib/supabase/stateless";

/**
 * إنشاء حساب (AUD-03). الحساب يُنشأ بمفتاح الخدمة من هنا فقط، بعد فحص الإنسان وحد المحاولات وقواعد كلمة السر والعمر.
 * التسجيل العام في سوبابيس يجب أن يكون مغلقًا من لوحته (docs/setup-accounts.md)، فلا يقدر أحد
 * أن ينادي /auth/v1/signup بالمفتاح العام ويتجاوز هذه الفحوص.
 * كلمة السر تمر من هنا إلى سوبابيس مباشرة ولا تُخزَّن ولا تُسجَّل.
 * الرد واحد سواء كان الإيميل جديدًا أو مسجلًا من قبل: «افحص بريدك».
 */
export function POST(request: Request) {
  return publicRoute("auth/signup", request, [{ rule: RATE_RULES.signupIp }], async () => {
    const body = await readJson(request, signupSchema);
    if ("response" in body) return body.response;
    const input = body.data;

    const human = await captcha(request, input.turnstileToken);
    if ("response" in human) return human.response;

    const admin = getAdminSupabase();
    const anon = getStatelessSupabase();
    if (!admin || !anon) return fail("not_configured", 503);

    const flags = await anon.rpc("public_app_flags");
    const open = Array.isArray(flags.data) ? flags.data[0]?.signup_open : (flags.data as { signup_open?: boolean } | null)?.signup_open;
    if (open === false && !serverEnv().ownerEmails.includes(input.email)) return fail("signup_closed", 403);

    const { error } = await admin.auth.admin.createUser({
      email: input.email,
      password: input.password,
      // غير مؤكَّد: لا دخول قبل فتح رابط البريد.
      email_confirm: false,
      // بيانات الملف الشخصي فقط. الدور لا يُرسل أبدًا: القاعدة تحدده.
      user_metadata: { full_name: input.fullName, phone: input.phone, birth_date: input.birthDate },
    });
    if (error) {
      if (error.code === "weak_password") return fail("validation", 422, { fields: { password: "password_common" } });
      if (error.code === "over_request_rate_limit") return fail("rate_limited", 429, { retryAfter: 3600 });
      // إيميل مسجل من قبل: نفس رد النجاح حتى لا نكشف وجوده (ولا تُرسل له رسالة جديدة من هنا).
      if (error.code === "email_exists" || error.code === "user_already_exists" || error.status === 422) return ok({ next: "confirm" });
      return fail("server", 502);
    }
    // رسالة التأكيد: إنشاء الحساب بمفتاح الخدمة لا يرسلها، فنطلبها الآن.
    const sent = await anon.auth.resend({ type: "signup", email: input.email, options: { emailRedirectTo: `${siteOrigin(request)}/auth/confirm` } });
    if (sent.error?.code === "over_email_send_rate_limit") return fail("rate_limited", 429, { retryAfter: 3600 });
    return ok({ next: "confirm" });
  });
}
