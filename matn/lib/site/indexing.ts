import { cacheLife, cacheTag } from "next/cache";
import { publicEnv } from "@/lib/env/public";

import { fetchIndexingFlag } from "./indexing-flag";

/**
 * مفتاح الفهرسة الوحيد للموقع. الافتراضي مغلق.
 * - robots.txt (app/robots.ts) يقرأ هذه الدالة.
 * - كل رد صفحة يحمل ترويسة X-Robots-Tag من proxy.ts (نفس المصدر: lib/site/indexing-flag.ts).
 *   الترويسة بدل وسمة <meta> حتى تبقى الصفحات ثابتة تمامًا (لا إعادة بناء كل ساعة، وسياسة CSP بالبصمات تبقى).
 * المالك يفتحه من لوحته (/admin)، والقيمة محفوظة في القاعدة (app_settings.indexing_allowed).
 * أي فشل في القراءة (لا حسابات، لا نت، خطأ) = مغلق.
 */
export const APP_FLAGS_TAG = "app-flags";

export async function isIndexingAllowed(): Promise<boolean> {
  "use cache";
  cacheLife("hours");
  cacheTag(APP_FLAGS_TAG);
  return fetchIndexingFlag(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey);
}
