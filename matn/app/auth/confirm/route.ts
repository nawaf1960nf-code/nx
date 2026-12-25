import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/redirects";
import { publicEnv } from "@/lib/env/public";
import { getServerSupabase } from "@/lib/supabase/server";

const OTP_TYPES: readonly EmailOtpType[] = ["signup", "email", "recovery", "invite", "magiclink", "email_change"];

/**
 * وجهة روابط البريد (تأكيد التسجيل، استرجاع كلمة السر). يقبل الصيغتين:
 * `token_hash` + `type` (قالب البريد الموصى به في docs/setup-accounts.md) أو `code` (PKCE).
 * الوجهة التالية مسار داخلي فقط (لا تحويل مفتوح).
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const origin = publicEnv.siteUrl ?? url.origin;
  const to = (path: string) => {
    const res = NextResponse.redirect(new URL(path, origin));
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    return res;
  };
  const supabase = await getServerSupabase();
  if (!supabase) return to("/login");

  const type = url.searchParams.get("type") as EmailOtpType | null;
  const tokenHash = url.searchParams.get("token_hash");
  const code = url.searchParams.get("code");
  const fallback = type === "recovery" ? "/reset/update" : "/account?welcome=1";
  const next = safeNextPath(url.searchParams.get("next"), fallback);

  if (tokenHash && type && OTP_TYPES.includes(type) && tokenHash.length <= 512) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    return to(error ? "/login?notice=link" : next);
  }
  if (code && code.length <= 512) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    return to(error ? "/login?notice=link" : next);
  }
  return to("/login?notice=link");
}
