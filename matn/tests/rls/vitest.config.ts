import { defineConfig } from "vitest/config";
import path from "node:path";

// اختبارات RLS تحتاج PostgreSQL شغّال، فلها إعداد منفصل ولا تدخل في `npm run test`.
// شغّلها بـ: bash tests/rls/run.sh
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "../..") } },
  test: {
    environment: "node",
    root: path.resolve(__dirname, "../.."),
    include: ["tests/rls/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
