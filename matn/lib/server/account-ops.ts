import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export const PHOTO_BUCKET = "progress-photos";

/**
 * يمسح كل ملفات المستخدم من المخزن الخاص (مجلده = معرّفه)، بما فيها أي مجلدات فرعية (AUD-12).
 * يرجع false إذا تعذّر التأكد من المسح.
 */
export async function removeUserStorage(admin: SupabaseClient, userId: string): Promise<boolean> {
  const bucket = admin.storage.from(PHOTO_BUCKET);
  // عمق محدود وعدد جولات محدود: لا حلقة بلا نهاية مهما كان شكل المجلد.
  const clear = async (prefix: string, depth: number): Promise<boolean> => {
    for (let round = 0; round < 50; round++) {
      const { data, error } = await bucket.list(prefix, { limit: 100 });
      if (error) return false;
      if (!data || data.length === 0) return true;
      // المجلد يظهر في القائمة بلا معرّف (id = null)؛ الملف له معرّف.
      const folders = data.filter((o) => o.id === null);
      const files = data.filter((o) => o.id !== null);
      if (folders.length > 0) {
        if (depth >= 6) return false;
        for (const f of folders) if (!(await clear(`${prefix}/${f.name}`, depth + 1))) return false;
      }
      if (files.length > 0) {
        const removed = await bucket.remove(files.map((o) => `${prefix}/${o.name}`));
        if (removed.error) return false;
      } else if (folders.length === 0) {
        return true;
      }
    }
    return false;
  };
  return clear(userId, 0);
}

/**
 * ملفات المشاركات المنتهية أو الملغاة تُمسح من المخزن ومعها سجل الصورة (AUD-10).
 * لا مهمة مجدولة لهذا (pg_cron لا يمسح ملفات المخزن): تُستدعى عند فتح المالك قائمة المشاركات.
 * بمفتاح الخدمة لأن صاحب الصورة قد لا يعود؛ لا تقرأ محتوى أي ملف.
 */
export async function purgeExpiredShareFiles(admin: SupabaseClient, limit = 100): Promise<number> {
  const { data, error } = await admin.rpc("expired_photo_shares", { p_limit: limit });
  if (error || !Array.isArray(data) || data.length === 0) return 0;
  const rows = data as { photo_id: string; storage_path: string }[];
  const removed = await admin.storage.from(PHOTO_BUCKET).remove(rows.map((r) => r.storage_path));
  if (removed.error) return 0;
  const gone = await admin.from("progress_photos").delete().in("id", rows.map((r) => r.photo_id));
  return gone.error ? 0 : rows.length;
}

/**
 * حذف حساب نهائيًا: ملفات المخزن ← سجل التدقيق (معرّف فقط، بلا اسم ولا إيميل) ← مستخدم Auth.
 * حذف المستخدم يمسح كل صفوفه في كل الجداول (مفاتيح أجنبية ON DELETE CASCADE؛ مختبر في tests/rls).
 */
export async function deleteAccount(admin: SupabaseClient, opts: { targetId: string; actorId: string; action: "account.self_delete" | "account.delete" }): Promise<"ok" | "storage" | "auth"> {
  if (!(await removeUserStorage(admin, opts.targetId))) return "storage";
  const { error } = await admin.auth.admin.deleteUser(opts.targetId);
  if (error) return "auth";
  // بعد نجاح الحذف: actor_id يصبح null تلقائيًا لو حذف المستخدم نفسه (ON DELETE SET NULL).
  await admin.from("audit_log").insert({
    actor_id: opts.action === "account.delete" ? opts.actorId : null,
    action: opts.action,
    target_user_id: opts.targetId,
    details: {},
  });
  return "ok";
}
