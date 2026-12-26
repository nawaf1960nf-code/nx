import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { publicEnv } from "@/lib/env/public";
import { SESSION_COOKIE_OPTIONS } from "./cookie-options";

/**
 * عميل السيرفر بهوية المستخدم الحالي (كوكيز الجلسة + المفتاح العام). كل استعلام منه يمر بصلاحيات الصف.
 * عميل جديد لكل طلب: لا تخزّنه في متغير عام.
 */
export async function getServerSupabase(): Promise<SupabaseClient | null> {
  if (!publicEnv.accountsConfigured || !publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) return null;
  const store = await cookies();
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        try {
          for (const { name, value, options } of items) store.set(name, value, options);
        } catch {
          // داخل مكوّن سيرفر لا يمكن كتابة الكوكيز؛ proxy.ts يجدد الجلسة قبل الوصول هنا.
        }
      },
    },
  });
}
