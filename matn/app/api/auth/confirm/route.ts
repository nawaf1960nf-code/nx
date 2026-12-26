import { cookies } from "next/headers";
import { z } from "zod";
import { LINK_INTENT_COOKIE, linkIntentCookie, linkIntentMatches } from "@/lib/auth/link-intent";
import { RATE_RULES } from "@/lib/auth/rate-limit";
import { isProduction, serverEnv } from "@/lib/env/server";
import { fail, ok, readJson } from "@/lib/server/api";
import { publicRoute } from "@/lib/server/guards";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { getStatelessSupabase } from "@/lib/supabase/stateless";

/**
 * تنفيذ رابط البريد (AUD-01). لا يُنفَّذ بفتح الرابط (GET): الصفحة /auth/confirm تعرض زرًا، والزر يرسل هذا الطلب
 * من نفس الموقع (فحص الأصل في publicRoute). رابط يصلك من غيرك لا يفعل شيئًا بمجرد فتحه.
 *
 * - signup / email (تأكيد الإيميل): يؤكَّد الإيميل بلا إنشاء جلسة في هذا المتصفح، ثم يدخل صاحبه بكلمة سره.
 * - recovery (استرجاع كلمة السر): يُدخل المتصفح في الحساب، فيُشترط أن يكون الطلب خرج من هذا المتصفح
 *   ولنفس الإيميل (كوكي «نية الرابط»). رابط صنعه شخص آخر لحسابه هو يُرفض.
 * - magiclink / invite / email_change: غير مستخدمة في الموقع، مرفوضة.
 */
const schema = z.object({
  tokenHash: z.string().min(1).max(512).regex(/^[A-Za-z0-9._~-]+$/),
  type: z.enum(["signup", "email", "recovery"]),
});

export function POST(request: Request) {
  return publicRoute("auth/confirm", request, [{ rule: RATE_RULES.confirmIp }], async () => {
    const body = await readJson(request, schema);
    if ("response" in body) return body.response;
    const { tokenHash, type } = body.data;

    if (type !== "recovery") {
      const stateless = getStatelessSupabase();
      if (!stateless) return fail("not_configured", 503);
      const { data, error } = await stateless.auth.verifyOtp({ type, token_hash: tokenHash });
      if (error) return error.status !== undefined && error.status >= 500 ? fail("server", 502) : fail("link_invalid", 400);
      // سوبابيس يرجع جلسة مع التأكيد: لا نحفظها، ونلغيها عنده.
      if (data.session?.access_token) {
        try {
          await getAdminSupabase()?.auth.admin.signOut(data.session.access_token, "local");
        } catch {
          /* الجلسة لم تُحفظ في أي مكان */
        }
      }
      return ok({ next: "/login?notice=confirmed" });
    }

    const store = await cookies();
    const intent = store.get(LINK_INTENT_COOKIE)?.value ?? null;
    if (!intent) return fail("link_other_browser", 403);

    const supabase = await getServerSupabase();
    if (!supabase) return fail("not_configured", 503);
    const { data, error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    if (error || !data.user) return error?.status !== undefined && error.status >= 500 ? fail("server", 502) : fail("link_invalid", 400);

    if (!(await linkIntentMatches(intent, data.user.email, serverEnv().rateLimitSalt))) {
      await supabase.auth.signOut({ scope: "local" });
      return fail("link_other_browser", 403);
    }
    const { data: profile } = await supabase.from("profiles").select("disabled_at").eq("id", data.user.id).maybeSingle<{ disabled_at: string | null }>();
    if (profile?.disabled_at) {
      await supabase.auth.signOut({ scope: "local" });
      return fail("link_invalid", 400);
    }
    store.set(linkIntentCookie("", isProduction));
    return ok({ next: "/reset/update" });
  });
}
