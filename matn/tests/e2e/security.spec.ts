import { expect, test, type Page } from "@playwright/test";
import { quiet } from "./helpers";

/**
 * فحوص الأمان على بناء الإنتاج بلا أي مفاتيح (وضع الضيف).
 * ما يخص خدمة حقيقية (سوبابيس، Turnstile، HSTS على النطاق) خارج هذا الملف؛ انظر SECURITY.md.
 */

const PAGES = ["/", "/library", "/body", "/progress", "/program", "/settings", "/credits", "/privacy", "/login", "/signup", "/reset", "/confirm", "/workout", "/onboarding", "/history"];

test.describe("security headers", () => {
  for (const path of [...PAGES, "/library/chest-press-machine", "/this-page-does-not-exist", "/api/public/flags", "/robots.txt", "/manifest.webmanifest", "/sw.js"]) {
    test(`headers on ${path}`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      const h = res.headers();
      expect(h["x-content-type-options"]).toBe("nosniff");
      expect(h["x-frame-options"]).toBe("DENY");
      expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(h["permissions-policy"]).toContain("camera=(self)");
      expect(h["permissions-policy"]).toContain("microphone=(self)");
      expect(h["permissions-policy"]).toContain("geolocation=()");
      expect(h["cross-origin-opener-policy"]).toBe("same-origin");
      expect(h["x-powered-by"]).toBeUndefined();
      const csp = h["content-security-policy"];
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("base-uri 'self'");
      expect(csp).toContain("form-action 'self'");
      expect(csp).not.toContain("'unsafe-eval'");
      expect(csp).not.toMatch(/(^|[\s;])\*([\s;]|$)/);
      // بلا مفاتيح: لا نطاق خارجي للاتصال أو السكربت
      expect(csp).not.toContain("supabase");
      expect(csp).not.toContain("cloudflare");
    });
  }

  test("HSTS is sent by the production build", async ({ request }) => {
    const res = await request.get("/");
    expect(res.headers()["strict-transport-security"]).toBe("max-age=63072000; includeSubDomains");
  });

  test("indexing is off by default: X-Robots-Tag on pages and robots.txt disallows everything", async ({ request }) => {
    for (const path of ["/", "/library", "/privacy", "/login"]) {
      expect((await request.get(path)).headers()["x-robots-tag"], path).toBe("noindex, nofollow, noarchive");
    }
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toMatch(/User-Agent: \*\s+Disallow: \/\s*$/i);
  });

  test("static pages pin inline scripts by hash (meta CSP), and no inline script is left unpinned", async ({ request }) => {
    for (const path of ["/", "/library", "/login", "/privacy", "/body"]) {
      const html = await (await request.get(path)).text();
      const meta = /<meta data-matn-csp="" http-equiv="Content-Security-Policy" content="([^"]*)"\/>/.exec(html);
      expect(meta, `${path} has the meta policy`).not.toBeNull();
      const policy = meta![1];
      expect(policy).toMatch(/^script-src 'self' ('sha256-[A-Za-z0-9+/=]+' )+'wasm-unsafe-eval'$/);
      expect(policy).not.toContain("unsafe-inline");
      // الوسمة قبل أول سكربت
      expect(html.indexOf("data-matn-csp")).toBeLessThan(html.search(/<script\b/));
    }
  });
});

test.describe("exposed files", () => {
  const BLOCKED = [
    "/.env", "/.env.local", "/.env.production", "/.env.example", "/.git/config", "/.git/HEAD", "/.gitignore", "/.next/BUILD_ID", "/.DS_Store",
    "/package.json", "/package-lock.json", "/tsconfig.json", "/next.config.ts", "/backup.sql", "/backup.zip", "/db.sqlite", "/dump.sql.gz",
    "/node_modules/next/package.json", "/supabase/migrations/20261225000100_core.sql", "/tests/rls/run.sh", "/proxy.ts", "/CLAUDE.md", "/SECURITY.md",
    "/%2eenv", "/..%2f.env", "/.well-known/../.env", "/lib/env/server.ts", "/server.log", "/id_rsa.pem",
  ];
  for (const path of BLOCKED) {
    test(`404 for ${path}`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(404);
      const body = await res.text();
      expect(body).not.toMatch(/SUPABASE|SERVICE_ROLE|TURNSTILE_SECRET|"dependencies"|\[core\]|create table/i);
    });
  }

  test("no source maps are served for any script or stylesheet of the app", async ({ page, request }) => {
    await quiet(page);
    const assets = new Set<string>();
    page.on("response", (res) => {
      const url = new URL(res.url());
      if (/\.(js|css)$/.test(url.pathname)) assets.add(url.pathname);
    });
    await page.goto("/");
    await page.goto("/library");
    await page.waitForLoadState("networkidle");
    expect(assets.size).toBeGreaterThan(5);
    for (const asset of assets) {
      const res = await request.get(asset);
      const text = await res.text();
      expect(res.headers()["sourcemap"], asset).toBeUndefined();
      expect(res.headers()["x-sourcemap"], asset).toBeUndefined();
      // التعليق قد يبقى في مكتبات، لكن الملف نفسه يجب ألا يُخدَّم
      const map = await request.get(`${asset}.map`);
      expect(map.status(), `${asset}.map`).toBe(404);
      expect(text.includes("sourcesContent"), asset).toBe(false);
    }
  });

  test("error responses reveal no stack traces or framework internals", async ({ request }) => {
    const notFound = await request.get("/this-page-does-not-exist");
    expect(notFound.status()).toBe(404);
    expect(await notFound.text()).not.toMatch(/at \w+ \(|node_modules|\/home\/|Error:/);
    const badJson = await request.post("/api/auth/login", { data: "{not json", headers: { "content-type": "application/json" } });
    const text = await badJson.text();
    expect(text).not.toMatch(/at \w+ \(|node_modules|\/home\/|SyntaxError|stack/);
    expect(JSON.parse(text)).toMatchObject({ ok: false });
  });
});

test.describe("API: CORS and origin", () => {
  test("no wildcard CORS, and cross-site calls are refused", async ({ request }) => {
    const same = await request.get("/api/public/flags");
    expect(same.status()).toBe(503); // بلا حسابات: المسار يعمل لكنه يقول «غير مهيأ»
    expect(same.headers()["access-control-allow-origin"]).toBeUndefined();
    expect(same.headers()["cache-control"]).toContain("no-store");

    const cross = await request.get("/api/public/flags", { headers: { origin: "https://evil.example" } });
    expect(cross.status()).toBe(403);
    expect(cross.headers()["access-control-allow-origin"]).toBeUndefined();

    const preflight = await request.fetch("/api/auth/login", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
    expect(preflight.status()).toBe(403);
    expect(preflight.headers()["access-control-allow-origin"]).toBeUndefined();

    const post = await request.post("/api/auth/login", { headers: { origin: "https://evil.example" }, data: { email: "a@b.co", password: "x" } });
    expect(post.status()).toBe(403);
    const nullOrigin = await request.post("/api/auth/login", { headers: { origin: "null" }, data: { email: "a@b.co", password: "x" } });
    expect(nullOrigin.status()).toBe(403);
  });

  test("API responses are JSON with the locked-down CSP", async ({ request }) => {
    const res = await request.get("/api/public/flags");
    expect(res.headers()["content-type"]).toContain("application/json");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  });
});

/** يجمع مخالفات CSP وأخطاء الصفحة. */
function watch(page: Page): { problems: string[] } {
  const problems: string[] = [];
  page.on("console", (msg) => {
    const text = msg.text();
    if (/Content Security Policy|Refused to (load|execute|apply|connect|create|frame)|violates the following/i.test(text)) problems.push(`console: ${text.slice(0, 300)}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message.slice(0, 300)}`));
  return { problems };
}

async function violations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
}

test.describe("CSP does not break the app", () => {
  test.beforeEach(async ({ page }) => {
    await quiet(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __csp: string[] };
      w.__csp = [];
      document.addEventListener("securitypolicyviolation", (e) => w.__csp.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile ?? ""}:${e.lineNumber}`));
    });
  });

  for (const path of [...PAGES, "/library/chest-press-machine", "/progress/body", "/progress/report", "/workout/start", "/lab/ui"]) {
    test(`no CSP violation on ${path}`, async ({ page }) => {
      const { problems } = watch(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(300);
      expect(await violations(page)).toEqual([]);
      expect(problems).toEqual([]);
    });
  }

  test("3D body page renders its canvas (three.js + wasm decoder) with no violation", async ({ page }) => {
    const { problems } = watch(page);
    await page.goto("/body");
    await expect(page.locator("canvas").first()).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);
    expect(await violations(page)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("service worker registers and controls the page with no violation", async ({ page }) => {
    const { problems } = watch(page);
    await page.goto("/");
    const active = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return "unsupported";
      const reg = await navigator.serviceWorker.ready;
      return reg.active ? "active" : "none";
    });
    expect(active).toBe("active");
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(await violations(page)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("client-side navigation between pages stays clean", async ({ page }) => {
    const { problems } = watch(page);
    await page.goto("/");
    for (const href of ["/library", "/settings", "/progress"]) {
      const link = page.locator(`a[href="${href}"]`).first();
      if (await link.isVisible().catch(() => false)) await link.click();
      else await page.goto(href);
      await page.waitForLoadState("networkidle");
    }
    expect(await violations(page)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("an injected inline script is blocked by the policy", async ({ page }) => {
    await page.goto("/privacy");
    const ran = await page.evaluate(() => {
      const s = document.createElement("script");
      s.textContent = "window.__injected = true";
      document.body.appendChild(s);
      return (window as unknown as { __injected?: boolean }).__injected === true;
    });
    expect(ran).toBe(false);
    expect((await violations(page)).some((v) => v.startsWith("script-src"))).toBe(true);
  });

  test("the page cannot be framed", async ({ page }) => {
    await page.goto("/privacy");
    const framed = await page.evaluate(async () => {
      const f = document.createElement("iframe");
      f.src = "/privacy";
      document.body.appendChild(f);
      await new Promise((r) => setTimeout(r, 1500));
      try {
        return Boolean(f.contentDocument?.querySelector("[data-testid=privacy-screen]"));
      } catch {
        return false;
      }
    });
    expect(framed).toBe(false);
  });
});
