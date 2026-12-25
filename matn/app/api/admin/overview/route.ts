import { RATE_RULES } from "@/lib/auth/rate-limit";
import { fail, ok } from "@/lib/server/api";
import { ownerRoute } from "@/lib/server/guards";

/** لوحة المالك: الإعدادات + أعداد إجمالية فقط (لا بيانات أي مستخدم). الفحص في السيرفر ثم في القاعدة. */
export function GET(request: Request) {
  return ownerRoute("admin/overview", request, RATE_RULES.adminRead, async ({ supabase }) => {
    const [settings, stats] = await Promise.all([
      supabase.from("app_settings").select("signup_open, indexing_allowed, updated_at").maybeSingle(),
      supabase.rpc("admin_stats"),
    ]);
    if (settings.error || !settings.data || stats.error) return fail("server", 502);
    return ok({
      settings: { signupOpen: settings.data.signup_open, indexingAllowed: settings.data.indexing_allowed, updatedAt: settings.data.updated_at },
      stats: stats.data as Record<string, number>,
    });
  });
}
