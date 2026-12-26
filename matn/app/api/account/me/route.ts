import { RATE_RULES } from "@/lib/auth/rate-limit";
import { ok } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";

/** من أنا؟ يقرأ الجلسة من السيرفر. `isOwner` للعرض فقط؛ كل مسار إدارة يعيد الفحص بنفسه. */
export function GET(request: Request) {
  return userRoute("account/me", request, RATE_RULES.accountRead, async ({ supabase, user, profile, isOwner }) => {
    const { data: entitlements } = await supabase.from("entitlements").select("plan_id, status, starts_at, ends_at").eq("user_id", user.id).eq("status", "active");
    const providers = Array.isArray(user.app_metadata?.providers) ? (user.app_metadata.providers as unknown[]).filter((p): p is string => typeof p === "string") : [];
    return ok({
      user: { id: user.id, email: user.email ?? null, emailConfirmed: Boolean(user.email_confirmed_at), hasPassword: providers.includes("email"), createdAt: user.created_at },
      profile: profile ? { fullName: profile.full_name, phone: profile.phone, birthDate: profile.birth_date, sex: profile.sex } : null,
      isOwner,
      entitlements: entitlements ?? [],
    });
  });
}
