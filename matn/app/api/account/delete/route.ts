import { createClient } from "@supabase/supabase-js";
import { RATE_RULES } from "@/lib/auth/rate-limit";
import { deleteAccountSchema } from "@/lib/auth/schemas";
import { publicEnv } from "@/lib/env/public";
import { deleteAccount } from "@/lib/server/account-ops";
import { fail, ok, readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * حذف حسابي نهائيًا. تأكيدان: كتابة الإيميل كاملًا + كلمة السر (لحسابات كلمة السر).
 * الواجهة لا تمسح نسخة الجهاز إلا بعد رد «ok» من هنا.
 */
export function POST(request: Request) {
  return userRoute("account/delete", request, RATE_RULES.accountDelete, async ({ supabase, user, isOwner }) => {
    const body = await readJson(request, deleteAccountSchema);
    if ("response" in body) return body.response;
    if (!user.email || body.data.confirmEmail !== user.email.toLowerCase()) return fail("confirm_mismatch", 422, { fields: { confirmEmail: "confirm_mismatch" } });
    // المالك لا يحذف نفسه من هنا: الموقع يبقى بلا مالك. يُزال من قائمة المالك أولًا (docs/setup-accounts.md).
    if (isOwner) return fail("forbidden", 403);

    const providers = Array.isArray(user.app_metadata?.providers) ? (user.app_metadata.providers as unknown[]) : [];
    if (providers.includes("email")) {
      if (!body.data.password) return fail("validation", 422, { fields: { password: "password_required" } });
      // تحقق من كلمة السر بعميل مؤقت بلا تخزين جلسة (لا يلمس كوكيز الجلسة الحالية).
      if (!publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) return fail("not_configured", 503);
      const probe = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const check = await probe.auth.signInWithPassword({ email: user.email, password: body.data.password });
      if (check.error || check.data.user?.id !== user.id) return fail("invalid_credentials", 401, { fields: { password: "password_wrong" } });
      await probe.auth.signOut({ scope: "local" });
    }

    const admin = getAdminSupabase();
    if (!admin) return fail("not_configured", 503);
    const result = await deleteAccount(admin, { targetId: user.id, actorId: user.id, action: "account.self_delete" });
    if (result !== "ok") return fail("server", 502);
    await supabase.auth.signOut({ scope: "local" });
    return ok({ deleted: true });
  });
}
