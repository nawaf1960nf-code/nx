import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // مجلد بناء مستقل لكل عملية (يسمح بتشغيل أكثر من خادم تطوير بدون تعارض).
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  outputFileTracingRoot: path.resolve(__dirname),
  cacheComponents: true,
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
