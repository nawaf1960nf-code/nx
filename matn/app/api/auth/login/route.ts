import { RATE_RULES } from "@/lib/auth/rate-limit";
import { loginSchema } from "@/lib/auth/schemas";
import { fail, ok, readJson } from "@/lib/server/api";
import { publicRoute } from "@/lib/server/guards";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * الدخول. رد الفشل واحد لكل الأسباب (إيميل غير موجود، كلمة سر خطأ، إيميل غير مؤكد، حساب معطَّل)
 * حتى لا يُعرف من الرد هل الإيميل مسجل.
 */
export async function POST(request: Request) {
  // المفتاح الثاني لحد المحاولات: الإيميل نفسه (هجوم على حساب واحد من عناوين كثيرة).
  let emailSubject = "invalid";
  try {
    const peek = loginSchema.shape.email.safeParse(((await request.clone().json()) as { email?: unknown }).email);
    if (peek.success) emailSubject = peek.data;
  } catch {
    /* يُرفض لاحقًا في readJson */
  }
  return publicRoute("auth/login", request, [{ rule: RATE_RULES.loginIp }, { rule: RATE_RULES.loginEmail, subject: emailSubject }], async () => {
    const body = await readJson(request, loginSchema);
    if ("response" in body) return body.response;

    const supabase = await getServerSupabase();
    if (!supabase) return fail("not_configured", 503);

    const { data, error } = await supabase.auth.signInWithPassword({ email: body.data.email, password: body.data.password });
    if (error || !data.user) {
      if (error?.code === "over_request_rate_limit") return fail("rate_limited", 429, { retryAfter: 300 });
      if (error?.code === "captcha_failed") return fail("captcha", 400);
      if (error && error.status !== undefined && error.status >= 500) return fail("server", 502);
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
