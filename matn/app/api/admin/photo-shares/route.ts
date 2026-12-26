import { RATE_RULES } from "@/lib/auth/rate-limit";
import { purgeExpiredShareFiles } from "@/lib/server/account-ops";
import { fail, ok } from "@/lib/server/api";
import { ownerRoute } from "@/lib/server/guards";
import { getAdminSupabase } from "@/lib/supabase/admin";

/** الصور المشتركة مع الدعم حاليًا: السارية فقط (غير ملغاة وغير منتهية)، باسم صاحبها ووقت الانتهاء. */
export function GET(request: Request) {
  return ownerRoute("admin/photo-shares", request, RATE_RULES.adminRead, async ({ supabase }) => {
    // تنظيف: ملفات المشاركات المنتهية لا تبقى على السيرفر (فشل التنظيف لا يمنع عرض القائمة).
    const admin = getAdminSupabase();
    if (admin) await purgeExpiredShareFiles(admin).catch(() => 0);
    const { data, error } = await supabase.rpc("staff_list_photo_shares");
    if (error) return fail("server", 502);
    const rows = (data ?? []) as Record<string, unknown>[];
    return ok({ shares: rows.map((r) => ({ id: r.share_id, fullName: r.full_name, createdAt: r.created_at, expiresAt: r.expires_at })) });
  });
}
