import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export const PHOTO_BUCKET = "progress-photos";

/** يمسح كل ملفات المستخدم من المخزن الخاص (مجلده = معرّفه). يرجع false إذا تعذّر التأكد من المسح. */
export async function removeUserStorage(admin: SupabaseClient, userId: string): Promise<boolean> {
  for (let round = 0; round < 50; round++) {
    const { data, error } = await admin.storage.from(PHOTO_BUCKET).list(userId, { limit: 100 });
    if (error) return false;
    if (!data || data.length === 0) return true;
    const paths = data.map((o) => `${userId}/${o.name}`);
    const removed = await admin.storage.from(PHOTO_BUCKET).remove(paths);
    if (removed.error) return false;
  }
  return false;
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
