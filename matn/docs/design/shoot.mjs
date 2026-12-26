// يصوّر صفحات معمل التصميم بالجوال والكمبيوتر وبالوضعين.
// التشغيل: node docs/design/shoot.mjs [baseUrl] [filter]   (الخادم يعمل مسبقًا)
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const base = process.argv[2] ?? "http://localhost:3201";
const filter = process.argv[3] ?? "";
const out = path.dirname(fileURLToPath(import.meta.url));

const PAGES = [
  { name: "home-a", url: "/lab/home-a" },
  { name: "home-b", url: "/lab/home-b" },
  { name: "home-c", url: "/lab/home-c" },
  { name: "gallery", url: "/lab/ui", fullPage: true },
];
const DEVICES = [
  { name: "mobile", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { name: "desktop", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
];
const THEMES = ["dark", "light"];

const browser = await chromium.launch();
const problems = [];
for (const device of DEVICES) {
  for (const theme of THEMES) {
    const context = await browser.newContext({
      viewport: device.viewport,
      deviceScaleFactor: device.deviceScaleFactor,
      isMobile: device.isMobile ?? false,
      hasTouch: device.hasTouch ?? false,
      colorScheme: theme,
      locale: "ar-SA",
    });
    await context.addInitScript((value) => localStorage.setItem("matn-theme", value), theme);
    for (const page of PAGES) {
      const file = `${page.name}-${device.name}-${theme}.png`;
      if (filter && !file.includes(filter)) continue;
      const tab = await context.newPage();
      tab.on("console", (message) => {
        if (["error", "warning"].includes(message.type())) problems.push(`${file}: [${message.type()}] ${message.text()}`);
      });
      tab.on("pageerror", (error) => problems.push(`${file}: [pageerror] ${error.message}`));
      await tab.goto(base + page.url, { waitUntil: "networkidle" });
      await tab.evaluate(() => document.fonts.ready);
      // مؤشر نكست يظهر في التطوير فقط؛ نخفيه حتى لا يغطي الشريط السفلي في الصور.
      await tab.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 0) problems.push(`${file}: horizontal overflow ${overflow}px`);
      await tab.screenshot({ path: path.join(out, file), fullPage: page.fullPage ?? false });
      await tab.close();
      console.log("saved", file);
    }
    await context.close();
  }
}
await browser.close();
if (problems.length) {
  console.log("\nPROBLEMS:\n" + problems.join("\n"));
  process.exitCode = 1;
} else {
  console.log("\nconsole clean, no horizontal overflow");
}
