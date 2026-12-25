import { RATE_RULES } from "@/lib/auth/rate-limit";
import { fail, ok } from "@/lib/server/api";
import { userRoute } from "@/lib/server/guards";

const PAGE = 1000;
const MAX_PAGES = 200;

/**
 * كل ما يحفظه السيرفر عن المستخدم، بهويته هو (كل استعلام يمر بصلاحيات الصف).
 * الواجهة تدمجه مع نسخة الجهاز في ملف واحد.
 */
export function GET(request: Request) {
  return userRoute("account/export", request, RATE_RULES.accountExport, async ({ supabase, user, profile }) => {
    const records: { tbl: string; server_rev: number; row: unknown }[] = [];
    let since = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const { data, error } = await supabase.rpc("sync_pull", { p_since: since, p_limit: PAGE });
      if (error) return fail("server", 502);
      const rows = (data ?? []) as { tbl: string; server_rev: number | string; row_data: unknown }[];
      for (const r of rows) {
        const rev = Number(r.server_rev);
        records.push({ tbl: r.tbl, server_rev: rev, row: r.row_data });
        if (rev > since) since = rev;
      }
      if (rows.length < PAGE) break;
    }
    const [photos, shares, shareEvents, support, entitlements] = await Promise.all([
      supabase.from("progress_photos").select("id, storage_path, taken_on, pose, note, created_at, deleted_at").eq("user_id", user.id),
      supabase.from("photo_shares").select("id, photo_id, created_at, expires_at, revoked_at").eq("user_id", user.id),
      supabase.from("photo_share_events").select("share_id, photo_id, event, at").eq("user_id", user.id),
      supabase.from("support_messages").select("id, sender, body, created_at, read_at").eq("user_id", user.id),
      supabase.from("entitlements").select("plan_id, status, source, starts_at, ends_at, created_at").eq("user_id", user.id),
    ]);
    if (photos.error || shares.error || shareEvents.error || support.error || entitlements.error) return fail("server", 502);
    return ok({
      export: {
        format: "matn-account-export",
        version: 1,
        exportedAt: new Date().toISOString(),
        account: { id: user.id, email: user.email ?? null, createdAt: user.created_at, lastSignInAt: user.last_sign_in_at ?? null },
        profile,
        records,
        progressPhotos: photos.data,
        photoShares: shares.data,
        photoShareEvents: shareEvents.data,
        supportMessages: support.data,
        entitlements: entitlements.data,
      },
    });
  });
}
