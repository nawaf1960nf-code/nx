import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env/public";
import { serverEnv } from "@/lib/env/server";

/**
 * عميل مفتاح الخدمة: يتجاوز صلاحيات الصف. يُستخدم فقط في مسارات السيرفر التي لا بديل لها
 * (حذف حساب، حد المحاولات، تعطيل الدخول) وبعد التحقق من الجلسة والصلاحية. لا يحمل جلسة ولا كوكيز.
 * ممنوع استخدامه لقراءة بيانات تدريب أو قياسات أو صور أو دورة أي مستخدم.
 */
let admin: SupabaseClient | null = null;

export function getAdminSupabase(): SupabaseClient | null {
  const key = serverEnv().serviceRoleKey;
  if (!publicEnv.supabaseUrl || !key) return null;
  admin ??= createClient(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return admin;
}
