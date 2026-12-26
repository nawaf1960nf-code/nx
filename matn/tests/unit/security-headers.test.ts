import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { AD_FORBIDDEN_PREFIXES, isAdForbiddenPath, shouldRenderAd } from "@/components/ads/ad-config";
import { can, effectivePlan, FEATURES, showsAds } from "@/lib/entitlements";
import { API_CSP, buildCsp, buildMetaCsp, cspDirectives, isAllowedOrigin, isBlockedPath, PERMISSIONS_POLICY, securityHeaders } from "@/lib/server/security-headers";

const ROOT = path.resolve(__dirname, "../..");

describe("CSP", () => {
  const prod = cspDirectives({ supabaseOrigin: "https://abc.supabase.co", turnstile: true });

  it("الإنتاج: لا unsafe-eval، لا نجمة، لا مصدر خارجي للسكربت غير Turnstile", () => {
    expect(prod["script-src"]).toEqual(["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", "https://challenges.cloudflare.com"]);
    const text = buildCsp({ supabaseOrigin: "https://abc.supabase.co", turnstile: true });
    expect(text).not.toContain("'unsafe-eval'");
    expect(text).not.toMatch(/(^|[\s;])\*([\s;]|$)/);
    expect(text).not.toContain("http:");
    expect(text).toContain("upgrade-insecure-requests");
  });
  it("الثوابت الصارمة", () => {
    expect(prod["default-src"]).toEqual(["'self'"]);
    expect(prod["object-src"]).toEqual(["'none'"]);
    expect(prod["frame-ancestors"]).toEqual(["'none'"]);
    expect(prod["base-uri"]).toEqual(["'self'"]);
    expect(prod["form-action"]).toEqual(["'self'"]);
    expect(prod["font-src"]).toEqual(["'self'", "data:"]);
    expect(prod["worker-src"]).toEqual(["'self'", "blob:"]);
  });
  it("الاتصال: الموقع وسوبابيس فقط (https + wss)", () => {
    expect(prod["connect-src"]).toEqual(["'self'", "blob:", "data:", "https://abc.supabase.co", "wss://abc.supabase.co"]);
    expect(cspDirectives({})["connect-src"]).toEqual(["'self'", "blob:", "data:"]);
  });
  it("لا سماح لنطاقات لا تستخدمها أي شاشة (يوتيوب): الإطارات لـ Turnstile فقط أو لا شيء (AUD-17)", () => {
    expect(prod["frame-src"]).toEqual(["https://challenges.cloudflare.com"]);
    expect(cspDirectives({})["frame-src"]).toEqual(["'none'"]);
    expect(prod["img-src"]).toEqual(["'self'", "blob:", "data:", "https://abc.supabase.co"]);
    expect(buildCsp({ supabaseOrigin: "https://abc.supabase.co", turnstile: true })).not.toMatch(/youtube|ytimg/);
  });
  it("بلا Turnstile لا يُسمح بنطاقه", () => {
    const text = buildCsp({});
    expect(text).not.toContain("challenges.cloudflare.com");
    expect(text).not.toContain("supabase");
  });
  it("التطوير فقط يسمح unsafe-eval و ws", () => {
    const dev = cspDirectives({ dev: true });
    expect(dev["script-src"]).toContain("'unsafe-eval'");
    expect(dev["connect-src"]).toContain("ws:");
    expect(dev["upgrade-insecure-requests"]).toBeUndefined();
  });
  it("وسمة meta: بصمات بدل unsafe-inline، و script-src فقط", () => {
    const meta = buildMetaCsp({ scriptHashes: ["sha256-AAAA", "sha256-BBBB"], turnstile: true });
    expect(meta).toBe("script-src 'self' 'sha256-AAAA' 'sha256-BBBB' 'wasm-unsafe-eval' https://challenges.cloudflare.com");
    expect(meta).not.toContain("unsafe-inline");
  });
  it("ردود API: لا شيء مسموح", () => {
    expect(API_CSP).toBe("default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  });
});

describe("securityHeaders", () => {
  const map = (opts: Parameters<typeof securityHeaders>[0]) => Object.fromEntries(securityHeaders(opts).map((h) => [h.key, h.value]));
  it("الترويسات كلها", () => {
    const h = map({ hsts: true });
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Strict-Transport-Security"]).toBe("max-age=63072000; includeSubDomains");
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(h["Permissions-Policy"]).toBe(PERMISSIONS_POLICY);
  });
  it("الكاميرا والمايكروفون للموقع نفسه فقط، والباقي مغلق", () => {
    expect(PERMISSIONS_POLICY).toContain("camera=(self)");
    expect(PERMISSIONS_POLICY).toContain("microphone=(self)");
    expect(PERMISSIONS_POLICY).toContain("geolocation=()");
    expect(PERMISSIONS_POLICY).toContain("payment=()");
    expect(PERMISSIONS_POLICY).not.toContain("*");
  });
  it("HSTS لا يُرسل في التطوير", () => {
    expect(map({ dev: true })["Strict-Transport-Security"]).toBeUndefined();
  });
});

describe("isBlockedPath", () => {
  it.each([
    ["/.env"], ["/.env.local"], ["/.env.production"], ["/.git/config"], ["/.git/HEAD"], ["/.gitignore"], ["/.DS_Store"], ["/.vscode/settings.json"],
    ["/foo/.env"], ["/backup.sql"], ["/db.sqlite"], ["/site.zip"], ["/backup.tar.gz"], ["/index.html.bak"], ["/page.old"], ["/app.js.map"],
    ["/_next/static/chunks/main.js.map"], ["/server.log"], ["/key.pem"], ["/package.json"], ["/package-lock.json"], ["/tsconfig.json"], ["/next.config.ts"],
    ["/node_modules/next/package.json"], ["/supabase/migrations/x"], ["/tests/rls/run.sh"], ["/%2eenv"], ["/..%2f.env"], ["/a/../.env"], ["/x\\y"], ["/file~"], ["/%E0%A4%A"],
  ])("يحجب %s", (p) => {
    expect(isBlockedPath(p)).toBe(true);
  });
  it.each([
    ["/"], ["/library"], ["/workout/abc"], ["/api/auth/login"], ["/sw.js"], ["/manifest.webmanifest"], ["/robots.txt"], ["/icons/icon-192.png"],
    ["/.well-known/security.txt"], ["/_next/static/chunks/main.js"], ["/_next/static/css/app.css"], ["/models/body.glb"], ["/privacy"], ["/fonts/x.woff2"], ["/favicon.ico"],
    // أسماء مجلدات المشروع تُحجب في الجذر فقط: صفحة مثل /progress/tests صفحة حقيقية.
    ["/progress/tests"], ["/progress/tests/new"], ["/library/tools"],
  ])("يسمح %s", (p) => {
    expect(isBlockedPath(p)).toBe(false);
  });

  it("لا صفحة من صفحات التطبيق محجوبة (كل مجلدات app التي فيها page.tsx)", () => {
    const pages: string[] = [];
    const walk = (dir: string, route: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          const seg = entry.name.startsWith("(") ? "" : `/${entry.name.replace(/^\[.*\]$/, "x")}`;
          walk(path.join(dir, entry.name), route + seg);
        } else if (entry.name === "page.tsx") pages.push(route || "/");
      }
    };
    walk(path.resolve(__dirname, "../../app"), "");
    expect(pages.length).toBeGreaterThan(10);
    expect(pages.filter((p) => isBlockedPath(p))).toEqual([]);
  });
});

describe("isAllowedOrigin (CORS)", () => {
  const allowed = ["https://matn.example"];
  it("نفس الأصل فقط", () => {
    expect(isAllowedOrigin("https://matn.example", allowed)).toBe(true);
    expect(isAllowedOrigin(null, allowed)).toBe(true);
    expect(isAllowedOrigin("https://evil.example", allowed)).toBe(false);
    expect(isAllowedOrigin("http://matn.example", allowed)).toBe(false);
    expect(isAllowedOrigin("https://matn.example.evil.example", allowed)).toBe(false);
    expect(isAllowedOrigin("null", allowed)).toBe(false);
    expect(isAllowedOrigin("*", allowed)).toBe(false);
  });
});

describe("entitlements", () => {
  it("كل الميزات مجانية الآن لمن دخل", () => {
    for (const f of FEATURES) expect(can(f, { signedIn: true })).toBe(true);
  });
  it("الضيف: كل شيء إلا ما يحتاج حسابًا بطبيعته", () => {
    expect(can("workout.log")).toBe(true);
    expect(can("export.data")).toBe(true);
    expect(can("sync.cloud")).toBe(false);
    expect(can("support.photo_share", { signedIn: false })).toBe(false);
  });
  it("خطة منتهية ترجع مجانية", () => {
    const now = new Date("2026-12-25T00:00:00Z");
    expect(effectivePlan({ plan: "plus", expiresAt: "2027-01-01T00:00:00Z", now })).toBe("plus");
    expect(effectivePlan({ plan: "plus", expiresAt: "2026-12-24T23:59:59Z", now })).toBe("free");
    expect(effectivePlan({ plan: "plus", expiresAt: "garbage", now })).toBe("free");
    expect(effectivePlan({ plan: "plus", expiresAt: null, now })).toBe("plus");
    expect(effectivePlan({})).toBe("free");
    expect(showsAds({ plan: "plus" })).toBe(false);
    expect(showsAds()).toBe(true);
  });
});

describe("ads", () => {
  const yes = { placement: "library-end", pathname: "/library", providerConfigured: true, planShowsAds: true };
  it("لا شيء بلا مزوّد مهيأ", () => {
    expect(shouldRenderAd({ ...yes, providerConfigured: false })).toBe(false);
  });
  it("لا إعلان في شاشات التمرين والحساب مهما كان", () => {
    for (const p of ["/workout", "/workout/abc", "/workout/abc/summary", "/onboarding", "/login", "/signup", "/account", "/admin", "/privacy"]) {
      expect(isAdForbiddenPath(p)).toBe(true);
      expect(shouldRenderAd({ ...yes, pathname: p })).toBe(false);
    }
    expect(AD_FORBIDDEN_PREFIXES).toContain("/workout");
    expect(isAdForbiddenPath("/workouts-archive")).toBe(false);
  });
  it("موضع غير معروف أو خطة مدفوعة = لا", () => {
    expect(shouldRenderAd({ ...yes, placement: "workout-rest" })).toBe(false);
    expect(shouldRenderAd({ ...yes, planShowsAds: false })).toBe(false);
    expect(shouldRenderAd(yes)).toBe(true);
  });
});

/** فحوص ثابتة على الشيفرة: تمنع رجوع أخطاء أمنية معروفة. */
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".next") || name === ".git" || name === "test-results" || name === "playwright-report") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(full);
  }
  return out;
}
const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");
const SOURCE = ["app", "components", "lib", "proxy.ts", "instrumentation.ts", "next.config.ts"].flatMap((p) => {
  const full = path.join(ROOT, p);
  return statSync(full).isDirectory() ? walk(full) : [full];
});
const read = (f: string) => readFileSync(f, "utf8");

describe("static code checks", () => {
  it("مفتاح الخدمة يُقرأ في وحدات السيرفر فقط، وكلها تبدأ بـ server-only", () => {
    const users = SOURCE.filter((f) => /SUPABASE_SERVICE_ROLE_KEY|serviceRoleKey/.test(read(f))).map(rel);
    // schema.ts يسمّي المتغير ويتحقق منه (بلا عميل)؛ admin.ts و server.ts و api.ts تستخدمه في السيرفر.
    const allowed = new Set(["lib/env/schema.ts", "lib/env/server.ts", "lib/supabase/admin.ts", "lib/server/api.ts"]);
    expect(users.filter((f) => !allowed.has(f))).toEqual([]);
    for (const f of ["lib/env/server.ts", "lib/supabase/admin.ts", "lib/supabase/server.ts", "lib/server/api.ts", "lib/server/session.ts", "lib/server/guards.ts", "lib/server/account-ops.ts"]) {
      expect(read(path.join(ROOT, f)), f).toMatch(/^import "server-only";/m);
    }
  });

  it('لا مكوّن "use client" يستورد وحدة سيرفر', () => {
    const offenders = SOURCE.filter((f) => /^"use client";/.test(read(f)) && /from "@\/lib\/(server\/(api|session|guards|account-ops)|supabase\/(admin|server)|env\/server)"/.test(read(f))).map(rel);
    expect(offenders).toEqual([]);
  });

  it("لا متغير NEXT_PUBLIC_ يحمل سرًا", () => {
    const names = new Set<string>();
    for (const f of SOURCE) for (const m of read(f).matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) names.add(m[0]);
    expect([...names].filter((n) => /SERVICE|SECRET|PASSWORD|PRIVATE/.test(n) && !/NEXT_PUBLIC_(SUPABASE_SERVICE_ROLE_KEY|TURNSTILE_SECRET)$/.test(n))).toEqual([]);
    // الاسمان المستثنيان يظهران فقط في اختبار/فحص يرفضهما؛ لا يُقرآن كقيمة.
    for (const f of SOURCE) expect(read(f), rel(f)).not.toMatch(/process\.env\.NEXT_PUBLIC_[A-Z_]*(SERVICE_ROLE|SECRET)/);
  });

  it("لا dangerouslySetInnerHTML ببيانات مستخدم: الاستخدامات محصورة في قائمة معروفة ثابتة المحتوى", () => {
    const users = SOURCE.filter((f) => /dangerouslySetInnerHTML/.test(read(f))).map(rel).sort();
    // سكربت الثيم/الصيغة قبل الرسم: نص ثابت من الشيفرة، بلا أي مدخل مستخدم.
    for (const f of users) expect(f, "استخدام جديد: راجعه ثم أضفه هنا إن كان محتواه ثابتًا").toMatch(/^(app\/layout\.tsx|components\/(ui|shell|pwa)\/[a-z-]+\.tsx)$/);
  });

  it("لا eval ولا new Function ولا innerHTML في شيفرتنا", () => {
    const offenders = SOURCE.filter((f) => /\beval\(|new Function\(|\.innerHTML\s*=|\.outerHTML\s*=|document\.write\(/.test(read(f))).map(rel);
    expect(offenders).toEqual([]);
  });

  it("مسارات /api: كلها تمر بحارس (publicRoute / userRoute / ownerRoute) وتتحقق بـ zod عند وجود جسم", () => {
    const routes = SOURCE.filter((f) => /^app\/(api|auth)\/.*route\.ts$/.test(rel(f)));
    expect(routes.length).toBeGreaterThanOrEqual(15);
    for (const f of routes) {
      const src = read(f);
      const name = rel(f);
      if (name.startsWith("app/auth/")) continue; // روابط البريد و OAuth: GET بتحويل، فحصها في اختبار e2e
      expect(src, name).toMatch(/\b(publicRoute|userRoute|ownerRoute)\(/);
      if (/request\.json\(|readJson\(/.test(src)) expect(src, name).toMatch(/readJson\(/);
      expect(src, name).not.toMatch(/request\.json\(/);
      if (name.startsWith("app/api/admin/")) expect(src, name).toMatch(/ownerRoute\(/);
      if (name.startsWith("app/api/account/")) expect(src, name).toMatch(/userRoute\(/);
    }
  });

  it("لا طباعة لكلمة سر أو رمز أو جلسة أو إيميل في السجل", () => {
    const offenders: string[] = [];
    for (const f of SOURCE) {
      for (const m of read(f).matchAll(/console\.(log|info|warn|error|debug)\(([^;]*)\);/g)) {
        if (/password|token|session|secret|email|phone|cookie|\bkey\b/i.test(m[2])) offenders.push(`${rel(f)}: ${m[0].slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("لا استعلام SQL مبني بضم نصوص في شيفرة السيرفر", () => {
    const offenders = SOURCE.filter((f) => /\.(rpc|from)\(\s*`[^`]*\$\{/.test(read(f)) || /\b(select|insert|update|delete)\b[^`'"\n]*\$\{[^}]+\}[^`]*\b(from|into|set|where)\b/i.test(read(f).replace(/\/\/.*$/gm, ""))).map(rel);
    expect(offenders).toEqual([]);
  });

  it("الإنتاج: خرائط المصدر وترويسة X-Powered-By مطفأة", () => {
    const cfg = read(path.join(ROOT, "next.config.ts"));
    expect(cfg).toMatch(/productionBrowserSourceMaps:\s*false/);
    expect(cfg).toMatch(/poweredByHeader:\s*false/);
  });

  it(".env و مفاتيح محلية خارج git", () => {
    const ignore = read(path.join(ROOT, ".gitignore"));
    expect(ignore).toMatch(/^\.env\*?$/m);
  });
});

describe("indexing flag (X-Robots-Tag)", async () => {
  const { createIndexingCache, fetchIndexingFlag, robotsHeader } = await import("@/lib/site/indexing-flag");
  const json = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("الافتراضي مغلق: بلا مفاتيح أو عند أي فشل = لا فهرسة", async () => {
    expect(await fetchIndexingFlag(null, null)).toBe(false);
    expect(await fetchIndexingFlag("https://x.supabase.co", "k", json([{ indexing_allowed: false, signup_open: true }]))).toBe(false);
    expect(await fetchIndexingFlag("https://x.supabase.co", "k", json({ message: "boom" }, 500))).toBe(false);
    expect(await fetchIndexingFlag("https://x.supabase.co", "k", json([{ indexing_allowed: "true" }]))).toBe(false);
    expect(await fetchIndexingFlag("https://x.supabase.co", "k", json([]))).toBe(false);
    const down = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await fetchIndexingFlag("https://x.supabase.co", "k", down)).toBe(false);
    expect(await fetchIndexingFlag("https://x.supabase.co", "k", json([{ indexing_allowed: true }]))).toBe(true);
  });

  it("الترويسة: noindex ما لم تُفتح، والصفحات الخاصة لا تُفهرس أبدًا", () => {
    expect(robotsHeader("/", false)).toBe("noindex, nofollow, noarchive");
    expect(robotsHeader("/library/bench", false)).toBe("noindex, nofollow, noarchive");
    expect(robotsHeader("/", true)).toBeNull();
    expect(robotsHeader("/library/bench", true)).toBeNull();
    for (const p of ["/admin", "/account", "/login", "/signup", "/reset/update", "/api/auth/login", "/lab/ui", "/workout/x", "/onboarding"]) {
      expect(robotsHeader(p, true), p).toBe("noindex, nofollow, noarchive");
    }
  });

  it("ذاكرة قصيرة: نداء واحد خلال المدة، والمتزامنة تشترك، والفشل = مغلق", async () => {
    let now = 0;
    let calls = 0;
    let answer = true;
    const get = createIndexingCache(async () => {
      calls++;
      return answer;
    }, 60_000, () => now);
    expect(await Promise.all([get(), get(), get()])).toEqual([true, true, true]);
    expect(calls).toBe(1);
    now = 59_999;
    answer = false;
    expect(await get()).toBe(true);
    now = 60_000;
    expect(await get()).toBe(false);
    expect(calls).toBe(2);
    const failing = createIndexingCache(async () => {
      throw new Error("x");
    });
    expect(await failing()).toBe(false);
  });
});
