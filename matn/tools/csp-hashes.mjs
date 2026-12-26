// بعد البناء: يحسب بصمة (SHA-256) كل سكربت مضمَّن في كل صفحة ثابتة، ويحقن في الصفحة وسمة
// <meta http-equiv="Content-Security-Policy"> تسمح بهذه السكربتات فقط.
// السبب: الصفحات مبنية مسبقًا وتُخزَّن للعمل بدون نت، فلا يصلح معها nonce (يحتاج رسمًا عند كل طلب).
// الترويسة العامة (next.config.ts) تسمح بالمضمَّن إجمالًا، وهذه الوسمة تضيّقه إلى ما بُني فعلًا؛
// المتصفح يطبق السياستين معًا، فأي سكربت مضمَّن محقون لاحقًا لا يعمل.
// الصفحات التي يُكمل السيرفر رسمها عند الطلب (فيها postponed) تُترك للترويسة فقط، وتُطبع أسماؤها.
//
// حدّ هذه الأداة (AUD-02): ترى ناتج البناء فقط. صفحة يولّدها السيرفر وقت التشغيل (مسار ديناميكي لمعرّف غير مبني)
// لا تمر من هنا فتخرج بلا وسمة. لذلك proxy.ts يخدّم كل /library/<id> من الهيكل المبني "/library/_"،
// وهذه الأداة تُفشل البناء إذا كان ذلك الهيكل غير موجود أو غير مثبَّت، أو إذا ظهر مسار ديناميكي جديد لا تعرفه.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const dist = path.resolve(process.env.NEXT_DIST_DIR ?? ".next");
const appDir = path.join(dist, "server", "app");
const MARK = "data-matn-csp";
const extra = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? " https://challenges.cloudflare.com" : "";

const files = [];
(function walk(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (name.endsWith(".html")) files.push(full);
  }
})(appDir);

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/g;
let patched = 0;
const skipped = [];
const report = {};

for (const file of files.sort()) {
  const route = "/" + path.relative(appDir, file).replace(/\.html$/, "").split(path.sep).join("/");
  let html = readFileSync(file, "utf8");
  // إعادة التشغيل على نفس البناء: احذف الوسمة السابقة ثم احسب من جديد.
  html = html.replace(new RegExp(`<meta ${MARK}="" http-equiv="Content-Security-Policy" content="[^"]*"/>`), "");

  const metaFile = file.replace(/\.html$/, ".meta");
  let postponed = false;
  if (existsSync(metaFile)) {
    try {
      postponed = Boolean(JSON.parse(readFileSync(metaFile, "utf8")).postponed);
    } catch {
      postponed = true;
    }
  }
  if (postponed) {
    skipped.push(route);
    writeFileSync(file, html);
    continue;
  }

  const hashes = new Set();
  for (const m of html.matchAll(SCRIPT)) {
    if (/\bsrc\s*=/.test(m[1])) continue;
    hashes.add(`'sha256-${createHash("sha256").update(m[2], "utf8").digest("base64")}'`);
  }
  const policy = `script-src 'self' ${[...hashes].join(" ")} 'wasm-unsafe-eval'${extra}`;
  const tag = `<meta ${MARK}="" http-equiv="Content-Security-Policy" content="${policy}"/>`;
  // بعد وسمة الترميز مباشرة (يجب أن تبقى في أول الصفحة) وقبل أي سكربت.
  const anchor = /<meta charSet="utf-8"\/>|<meta charset="utf-8"\s*\/?>/i.exec(html);
  const head = /<head[^>]*>/i.exec(html);
  const at = anchor ? anchor.index + anchor[0].length : head ? head.index + head[0].length : -1;
  if (at < 0) {
    skipped.push(route);
    continue;
  }
  const firstScript = html.search(/<script\b/);
  if (firstScript >= 0 && firstScript < at) {
    skipped.push(route);
    continue;
  }
  writeFileSync(file, html.slice(0, at) + tag + html.slice(at));
  report[route] = hashes.size;
  patched++;
}

// المسارات الديناميكية: كل واحد منها يجب أن يكون له هيكل مبني يعيد proxy.ts الكتابة إليه.
const RUNTIME_SHELLS = { "/library/[id]": "/library/_" };
const dynamicPages = [];
(function walkPages(dir, route) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (!statSync(full).isDirectory()) {
      if (/^page\.(tsx|ts|jsx|js)$/.test(name) && /\[[^\]]+\]/.test(route)) dynamicPages.push(route || "/");
      continue;
    }
    if (name === "api") continue;
    // مجموعات المسارات "(app)" لا تدخل العنوان.
    walkPages(full, /^\(.*\)$/.test(name) ? route : `${route}/${name}`);
  }
})(path.resolve("app"), "");
const problems = [];
for (const page of dynamicPages) {
  const shell = RUNTIME_SHELLS[page];
  if (!shell) problems.push(`dynamic page ${page} has no pinned shell (add a proxy rewrite and list it in tools/csp-hashes.mjs)`);
  else if (!(shell in report)) problems.push(`pinned shell ${shell} for ${page} was not built or not patched`);
}

writeFileSync(
  path.join(dist, "csp-report.json"),
  JSON.stringify({ patched: report, headerOnly: skipped, runtimeShells: Object.fromEntries(dynamicPages.map((p) => [p, RUNTIME_SHELLS[p] ?? null])), problems }, null, 2),
);
if (problems.length > 0) {
  console.error(`csp-hashes: ${problems.join("; ")}`);
  process.exit(1);
}
console.log(`csp-hashes: ${patched} static pages pinned to their own inline scripts` + (skipped.length ? `; header-only: ${skipped.join(", ")}` : ""));
