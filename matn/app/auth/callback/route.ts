import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/redirects";
import { publicEnv } from "@/lib/env/public";
import { getServerSupabase } from "@/lib/supabase/server";

/** رجوع الدخول بقوقل (OAuth عبر سوبابيس): يبدّل الرمز بجلسة ثم يحوّل لمسار داخلي. */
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
  const code = url.searchParams.get("code");
  if (!supabase || !code || code.length > 512) return to("/login?notice=oauth");
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return to("/login?notice=oauth");
  const { data: profile } = await supabase.from("profiles").select("disabled_at").eq("id", data.user.id).maybeSingle<{ disabled_at: string | null }>();
  if (profile?.disabled_at) {
    await supabase.auth.signOut({ scope: "local" });
    return to("/login?notice=oauth");
  }
  return to(safeNextPath(url.searchParams.get("next"), "/account?welcome=1"));
}
