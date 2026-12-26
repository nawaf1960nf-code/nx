import { RATE_RULES } from "@/lib/auth/rate-limit";
import { profileUpdateSchema } from "@/lib/auth/schemas";
import { fail, ok, readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";

/** تعديل الملف الشخصي. الأعمدة المسموحة محددة في القاعدة (لا دور ولا تعطيل)، والصف صف المستخدم نفسه فقط (RLS). */
export function PATCH(request: Request) {
  return userRoute("account/profile", request, RATE_RULES.accountWrite, async ({ supabase, user }) => {
    const body = await readJson(request, profileUpdateSchema);
    if ("response" in body) return body.response;
    const patch: Record<string, string> = {};
    if (body.data.fullName !== undefined) patch.full_name = body.data.fullName;
    if (body.data.birthDate !== undefined) patch.birth_date = body.data.birthDate;
    if (body.data.sex !== undefined) patch.sex = body.data.sex;
    if (Object.keys(patch).length === 0 && body.data.phone === undefined) return fail("bad_request", 400);

    if (body.data.phone !== undefined) {
      // AUD-08: الجوال يتغير عبر دالة محدودة المحاولات في القاعدة (خمس في اليوم)، لا بتعديل مباشر.
      const phone = await supabase.rpc("set_my_phone", { p_phone: body.data.phone });
      if (phone.error) return fail("server", 502);
      if (phone.data === "taken") return fail("phone_taken", 409, { fields: { phone: "phone_taken" } });
      if (phone.data === "throttled") return fail("rate_limited", 429, { retryAfter: 86_400 });
      if (phone.data !== "ok") return fail("validation", 422, { fields: { phone: "phone_invalid" } });
    }
    const query = Object.keys(patch).length > 0 ? supabase.from("profiles").update(patch).eq("id", user.id) : supabase.from("profiles");
    const { data, error } = await query.select("full_name, phone, birth_date, sex").eq("id", user.id).maybeSingle();
    if (error) {
      if (error.code === "23514") return fail("validation", 422, { fields: { form: "invalid" } });
      return fail("server", 502);
    }
    if (!data) return fail("not_found", 404);
    return ok({ profile: { fullName: data.full_name, phone: data.phone, birthDate: data.birth_date, sex: data.sex } });
  });
}
