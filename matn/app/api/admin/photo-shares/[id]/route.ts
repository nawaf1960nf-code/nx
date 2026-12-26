import { RATE_RULES } from "@/lib/auth/rate-limit";
import { uuidSchema } from "@/lib/auth/schemas";
import { PHOTO_BUCKET } from "@/lib/server/account-ops";
import { fail, ok } from "@/lib/server/api";
import { ownerRoute } from "@/lib/server/guards";

const SIGNED_URL_SECONDS = 60;

/**
 * فتح صورة مشتركة: القاعدة تتحقق أن المشاركة موجهة لهذا المالك وسارية، وتسجل الفتح (يراه صاحب الصورة)،
 * ثم يُنشأ رابط موقَّع قصير العمر بهوية المالك نفسه. لا مفتاح خدمة هنا.
 * سياسة المخزن نفسها تسجل كل قراءة يقوم بها المستلم (AUD-10): حتى من ينادي المخزن مباشرة لا يقرأ بلا أثر.
 */
export function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return ownerRoute("admin/photo-shares/open", request, RATE_RULES.adminWrite, async ({ supabase }) => {
    const id = uuidSchema.safeParse((await ctx.params).id);
    if (!id.success) return fail("bad_request", 400);
    const opened = await supabase.rpc("open_shared_photo", { p_share: id.data });
    if (opened.error || typeof opened.data !== "string") return fail("not_found", 404);
    const signed = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(opened.data, SIGNED_URL_SECONDS);
    if (signed.error || !signed.data?.signedUrl) return fail("not_found", 404);
    return ok({ url: signed.data.signedUrl, expiresIn: SIGNED_URL_SECONDS });
  });
}
