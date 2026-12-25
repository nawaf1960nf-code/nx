import { RATE_RULES } from "@/lib/auth/rate-limit";
import { logoutSchema } from "@/lib/auth/schemas";
import { fail, ok, readJson } from "@/lib/server/api";
import { publicRoute } from "@/lib/server/guards";
import { getServerSupabase } from "@/lib/supabase/server";

/** الخروج: من هذا الجهاز (local) أو من كل الأجهزة (global). يمسح كوكيز الجلسة في الحالتين. */
export function POST(request: Request) {
  return publicRoute("auth/logout", request, [{ rule: RATE_RULES.accountWrite }], async () => {
    const body = await readJson(request, logoutSchema);
    if ("response" in body) return body.response;
    const supabase = await getServerSupabase();
    if (!supabase) return fail("not_configured", 503);
    const { error } = await supabase.auth.signOut({ scope: body.data.scope });
    // فشل الإبطال على الخادم (نت/جلسة منتهية): نمسح الكوكيز محليًا على الأقل ونقول الحقيقة للواجهة.
    if (error) {
      await supabase.auth.signOut({ scope: "local" });
      return ok({ revoked: false });
    }
    return ok({ revoked: true });
  });
}
