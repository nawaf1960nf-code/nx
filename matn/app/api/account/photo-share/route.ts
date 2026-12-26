import { z } from "zod";
import { RATE_RULES } from "@/lib/auth/rate-limit";
import { uuidSchema } from "@/lib/auth/schemas";
import { PHOTO_BUCKET } from "@/lib/server/account-ops";
import { fail, ok, readJson } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";

/**
 * مشاركة صورة واحدة مع الدعم لمدة 48 ساعة. القاعدة هي التي تفرض: صورتك أنت فقط، مع المالك فقط،
 * 48 ساعة كحد أقصى، مشاركة واحدة سارية، وكل فتح وإلغاء مسجل يراه صاحب الصورة.
 */

const createSchema = z.object({ photoId: uuidSchema, extension: z.enum(["jpg", "png", "webp"]) });
const revokeSchema = z.object({ shareId: uuidSchema });

export function GET(request: Request) {
  return userRoute("account/photo-share", request, RATE_RULES.accountRead, async ({ supabase, user }) => {
    const [shares, events] = await Promise.all([
      supabase.from("photo_shares").select("id, photo_id, created_at, expires_at, revoked_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
      supabase.from("photo_share_events").select("share_id, event, at").eq("user_id", user.id).order("at", { ascending: false }).limit(100),
    ]);
    if (shares.error || events.error) return fail("server", 502);
    return ok({ shares: shares.data, events: events.data, uploadPrefix: user.id });
  });
}

/** بعد أن يرفع المتصفح الملف إلى مجلد المستخدم في المخزن الخاص: سجّل الصورة وأنشئ المشاركة. */
export function POST(request: Request) {
  return userRoute("account/photo-share", request, RATE_RULES.photoShare, async ({ supabase, user }) => {
    const body = await readJson(request, createSchema);
    if ("response" in body) return body.response;
    const path = `${user.id}/${body.data.photoId}.${body.data.extension}`;

    const recipient = await supabase.rpc("support_recipient");
    if (recipient.error || typeof recipient.data !== "string") return fail("not_found", 404);

    const photo = await supabase.from("progress_photos").insert({ id: body.data.photoId, storage_path: path, pose: "other" });
    if (photo.error && photo.error.code !== "23505") return fail("server", 502);

    const share = await supabase
      .from("photo_shares")
      .insert({ photo_id: body.data.photoId, shared_with: recipient.data, expires_at: new Date(Date.now() + 48 * 3_600_000).toISOString() })
      .select("id, expires_at")
      .maybeSingle();
    if (share.error || !share.data) {
      // فشل المشاركة: لا نترك صورة مرفوعة بلا سبب.
      await supabase.from("progress_photos").delete().eq("id", body.data.photoId);
      await supabase.storage.from(PHOTO_BUCKET).remove([path]);
      if (share.error?.code === "23505") return fail("share_exists", 409);
      return fail("server", 502);
    }
    return ok({ share: share.data });
  });
}

/** إلغاء المشاركة فورًا ثم مسح الصورة من السيرفر (كانت مرفوعة للدعم فقط). */
export function DELETE(request: Request) {
  return userRoute("account/photo-share", request, RATE_RULES.photoShare, async ({ supabase, user }) => {
    const body = await readJson(request, revokeSchema);
    if ("response" in body) return body.response;
    const share = await supabase.from("photo_shares").select("id, photo_id").eq("id", body.data.shareId).eq("user_id", user.id).maybeSingle<{ id: string; photo_id: string }>();
    if (share.error) return fail("server", 502);
    if (!share.data) return fail("not_found", 404);
    const revoked = await supabase.from("photo_shares").update({ revoked_at: new Date().toISOString() }).eq("id", share.data.id);
    if (revoked.error) return fail("server", 502);
    const photo = await supabase.from("progress_photos").select("storage_path").eq("id", share.data.photo_id).maybeSingle<{ storage_path: string }>();
    let fileRemoved = false;
    if (photo.data) {
      const removed = await supabase.storage.from(PHOTO_BUCKET).remove([photo.data.storage_path]);
      fileRemoved = !removed.error;
      if (fileRemoved) await supabase.from("progress_photos").delete().eq("id", share.data.photo_id);
    }
    return ok({ revoked: true, fileRemoved });
  });
}
