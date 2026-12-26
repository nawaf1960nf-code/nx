import { RATE_RULES } from "@/lib/auth/rate-limit";
import { passwordIssues } from "@/lib/auth/password";
import { newPasswordSchema } from "@/lib/auth/schemas";
import { fail, ok, readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";

/**
 * كلمة سر جديدة. يحتاج جلسة (من رابط الاسترجاع أو دخول عادي). بعد التغيير تُبطل جلسات الأجهزة الأخرى.
 */
export function POST(request: Request) {
  return userRoute("auth/update-password", request, RATE_RULES.passwordUpdate, async ({ supabase, user, profile }) => {
    const body = await readJson(request, newPasswordSchema);
    if ("response" in body) return body.response;
    const issues = passwordIssues(body.data.password, { email: user.email, fullName: profile?.full_name ?? undefined, phone: profile?.phone ?? undefined });
    if (issues.length > 0) return fail("validation", 422, { fields: { password: `password_${issues[0]}` } });
    const { error } = await supabase.auth.updateUser({ password: body.data.password });
    if (error) {
      if (error.code === "weak_password") return fail("validation", 422, { fields: { password: "password_common" } });
      if (error.code === "same_password") return fail("validation", 422, { fields: { password: "password_same" } });
      if (error.code === "reauthentication_needed") return fail("unauthenticated", 401);
      return fail("server", 502);
    }
    await supabase.auth.signOut({ scope: "others" });
    return ok();
  });
}
