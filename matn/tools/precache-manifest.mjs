// يكتب قائمة كل ملفات _next/static بعد البناء، ليخزنها الـ Service Worker كلها.
// السبب: الحزم التي تُحمَّل عند الطلب (مثل عارض المجسم) لا تظهر في HTML الصفحة،
// فكانت صفحة لم تُزر تنهار بدون نت.
import { readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const dist = path.resolve(process.env.NEXT_DIST_DIR ?? ".next", "static");
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(js|css|woff2)$/.test(name)) files.push("/_next/static/" + path.relative(dist, full).split(path.sep).join("/"));
  }
})(dist);
files.sort();
writeFileSync(path.join(dist, "precache-manifest.json"), JSON.stringify(files));
console.log(`precache-manifest: ${files.length} files`);
