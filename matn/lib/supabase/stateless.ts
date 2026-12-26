import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env/public";

/**
 * عميل بالمفتاح العام بلا كوكيز ولا جلسة محفوظة: لنداءات Auth التي يجب ألا تُدخل هذا المتصفح في أي حساب
 * (إرسال رسائل البريد، وتأكيد الإيميل من رابط). عميل جديد لكل نداء.
 */
export function getStatelessSupabase(): SupabaseClient | null {
  if (!publicEnv.accountsConfigured || !publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) return null;
  return createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: "implicit" },
  });
}
