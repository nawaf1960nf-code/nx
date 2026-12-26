import { RATE_RULES } from "@/lib/auth/rate-limit";
import { fail, ok } from "@/lib/server/api";
import { ownerRoute } from "@/lib/server/guards";

/** آخر أحداث سجل التدقيق (أفعال المالك وحذف الحسابات). */
export function GET(request: Request) {
  return ownerRoute("admin/audit", request, RATE_RULES.adminRead, async ({ supabase }) => {
    const { data, error } = await supabase.from("audit_log").select("id, at, action, target_user_id, details").order("at", { ascending: false }).limit(100);
    if (error) return fail("server", 502);
    return ok({ events: (data ?? []).map((r) => ({ id: r.id, at: r.at, action: r.action, targetUserId: r.target_user_id, details: r.details })) });
  });
}
