import { revalidateTag } from "next/cache";
import { RATE_RULES } from "@/lib/auth/rate-limit";
import { appSettingsSchema } from "@/lib/auth/schemas";
import { fail, ok, readJson } from "@/lib/server/api";
import { ownerRoute } from "@/lib/server/guards";
import { APP_FLAGS_TAG } from "@/lib/site/indexing";

/** فتح/إغلاق التسجيل والفهرسة. التغيير يُكتب في سجل التدقيق بمشغّل في القاعدة. */
export function POST(request: Request) {
  return ownerRoute("admin/settings", request, RATE_RULES.adminWrite, async ({ supabase }) => {
    const body = await readJson(request, appSettingsSchema);
    if ("response" in body) return body.response;
    const patch: Record<string, boolean> = {};
    if (body.data.signupOpen !== undefined) patch.signup_open = body.data.signupOpen;
    if (body.data.indexingAllowed !== undefined) patch.indexing_allowed = body.data.indexingAllowed;
    const { data, error } = await supabase.from("app_settings").update(patch).eq("id", true).select("signup_open, indexing_allowed, updated_at").maybeSingle();
    if (error || !data) return fail("server", 502);
    // robots.txt ووسم noindex يقرآن القيمة من الكاش: أبطله فورًا.
    revalidateTag(APP_FLAGS_TAG, { expire: 0 });
    return ok({ settings: { signupOpen: data.signup_open, indexingAllowed: data.indexing_allowed, updatedAt: data.updated_at } });
  });
}
