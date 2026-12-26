"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env/public";
import { SESSION_COOKIE_OPTIONS } from "./cookie-options";

let client: SupabaseClient | null = null;

/**
 * عميل المتصفح (المفتاح العام فقط؛ كل الحماية في صلاحيات الصف). يرجع null إذا الحسابات غير مفعّلة في هذا النشر.
 * الجلسة في كوكيز يقرأها السيرفر أيضًا (proxy.ts ومسارات /api).
 */
export function getBrowserSupabase(): SupabaseClient | null {
  if (!publicEnv.accountsConfigured || !publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) return null;
  if (typeof window === "undefined") return null;
  client ??= createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    // AUD-01: لا جلسة من عنوان الصفحة أبدًا (رمز في الرابط يصنعه أي أحد). الدخول من مسارات السيرفر فقط.
    auth: { detectSessionInUrl: false },
  });
  return client;
}
