import { RATE_RULES } from "@/lib/auth/rate-limit";
import { fail, ok } from "@/lib/server/api";
import { publicRoute } from "@/lib/server/guards";
import { getServerSupabase } from "@/lib/supabase/server";

/** هل التسجيل مفتوح؟ (العلمان العامان فقط؛ بقية الإعدادات للمالك). */
export function GET(request: Request) {
  return publicRoute("public/flags", request, [{ rule: RATE_RULES.publicRead }], async () => {
    const supabase = await getServerSupabase();
    if (!supabase) return fail("not_configured", 503);
    const { data, error } = await supabase.rpc("public_app_flags");
    if (error) return fail("server", 502);
    const row = (Array.isArray(data) ? data[0] : data) as { signup_open?: boolean } | null;
    return ok({ signupOpen: row?.signup_open !== false });
  });
}
