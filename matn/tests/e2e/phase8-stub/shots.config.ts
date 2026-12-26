import { defineConfig, devices } from "@playwright/test";

/**
 * صور المرحلة 8 بالمقاسين المطلوبين (جوال 390×844 بكثافة 2، كمبيوتر 1440×900)، بالوضعين:
 *   MATN_E2E_SHOTS=1 PORT=3245 npx playwright test -c tests/e2e/phase8-stub/shots.config.ts run dataio
 *   MATN_E2E_SHOTS=1 MATN_E2E_P8_STUB=1 PORT=3246 npx playwright test -c tests/e2e/phase8-stub/shots.config.ts partner trainer
 * الخادم يُشغَّل يدويًا قبلها (لا webServer هنا). الصور تذهب إلى docs/screens/phase8.
 */
const PORT = Number(process.env.PORT ?? 3245);
const iphone = devices["iPhone 14"];

export default defineConfig({
  testDir: "..",
  testMatch: /(run|dataio|partner|trainer)\.spec\.ts$/,
  timeout: 300_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "off", locale: "ar-SA" },
  projects: [
    { name: "mobile", use: { browserName: "chromium", userAgent: iphone.userAgent, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
    { name: "desktop", use: { browserName: "chromium", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  ],
});
