import type { NextConfig } from "next";
import path from "node:path";
import { parsePublicEnv } from "./lib/env/schema";
import { securityHeaders } from "./lib/server/security-headers";

const isDev = process.env.NODE_ENV === "development";
const publicEnv = parsePublicEnv(process.env);

// ترويسات الأمان لكل رد (صفحات، ملفات ثابتة، /api). البصمات الدقيقة للسكربتات تُحقن بعد البناء (tools/csp-hashes.mjs).
const HEADERS = securityHeaders({
  dev: isDev,
  hsts: !isDev,
  supabaseOrigin: publicEnv.supabaseUrl,
  turnstile: publicEnv.turnstileSiteKey !== null,
});

const nextConfig: NextConfig = {
  // مجلد بناء مستقل لكل عملية (يسمح بتشغيل أكثر من خادم تطوير بدون تعارض).
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  outputFileTracingRoot: path.resolve(__dirname),
  cacheComponents: true,
  // لا إعلان عن الإطار، ولا خرائط مصدر في الإنتاج.
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  async headers() {
    return [
      { source: "/:path*", headers: HEADERS },
      // عامل الخدمة يُفحص تحديثه في كل زيارة.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    // المستودع فيه مشاريع قديمة في الجذر؛ ثبّت الجذر على هذا المجلد.
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
