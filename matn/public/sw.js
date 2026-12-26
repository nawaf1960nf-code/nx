/* مَتن — Service Worker
 * الهدف: يفتح الموقع ويشتغل بدون نت بعد أول زيارة.
 * - صفحات التنقل: الشبكة أولًا (حتى تصل التحديثات)، وعند الانقطاع النسخة المخزنة.
 * - ملفات _next/static والمجسمات والصور: المخزن أولًا (أسماؤها ثابتة المحتوى).
 * - لا نخزن أي طلب غير GET ولا أي مسار /api أو /auth: البيانات مكانها IndexedDB.
 * - صفحة تمرين لم تُزر (/library/<id>) تُخدم بدون نت من هيكل صفحة التمرين المخزّن
 *   (الصفحة تقرأ المعرّف من العنوان وتحمّل بياناتها من الحزم المخزنة).
 * - تذكير التمرين: الصفحة تطلب showNotification عبر التسجيل؛ هنا فقط نفتح التطبيق عند الضغط على الإشعار.
 *   لا يوجد حدث push: ما عندنا خادم إشعارات.
 * أسماء المخازن والنسخة لازم تطابق components/pwa/cache-names.ts.
 */
const VERSION = "v5";
const PAGES = `matn-pages-${VERSION}`;
const ASSETS = `matn-assets-${VERSION}`;
const MEDIA = `matn-media-${VERSION}`;
const KEEP = new Set([PAGES, ASSETS, MEDIA]);

// الصفحات الأساسية التي تُجهَّز عند التثبيت. تُحدَّث القائمة من الصفحة برسالة PRECACHE.
const CORE_ROUTES = ["/"];
// هيكل صفحة التمرين: نفس الـ HTML يصلح لأي معرّف (انظر app/(app)/library/[id]).
const DETAIL_SHELL = "/library/_";
// قائمة كل ملفات البناء (يكتبها tools/precache-manifest.mjs). اسمها ثابت ومحتواها يتغير، فلا تُخزَّن.
const BUILD_MANIFEST = "/_next/static/precache-manifest.json";
const DETAIL_ROUTE = /^\/library\/[^/]+\/?$/;

self.addEventListener("install", (event) => {
  event.waitUntil(precacheRoutes(CORE_ROUTES).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith("matn-") && !KEEP.has(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "PRECACHE" && Array.isArray(data.routes)) {
    event.waitUntil(precacheRoutes(data.routes));
  }
  if (data.type === "CACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(cacheUrls(data.urls));
  }
});

async function precacheRoutes(routes) {
  const pages = await caches.open(PAGES);
  const found = new Set();
  await Promise.all(
    routes.map(async (route) => {
      try {
        const res = await fetch(route, { credentials: "same-origin", cache: "no-cache" });
        if (!res.ok || res.redirected) return;
        const html = await res.clone().text();
        await pages.put(route, res);
        for (const m of html.matchAll(/["'(](\/_next\/static\/[^"'()\s\\]+)/g)) found.add(m[1]);
      } catch {
        /* بدون نت أثناء التثبيت: نكمل بما توفر */
      }
    }),
  );
  await cacheUrls([...found]);
  try {
    const res = await fetch(BUILD_MANIFEST, { cache: "no-store" });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list)) await cacheUrls(list.filter((u) => typeof u === "string" && u.startsWith("/_next/static/")));
    }
  } catch {
    /* بدون القائمة نكتفي بما وُجد في الصفحات */
  }
}

async function cacheUrls(urls) {
  const assets = await caches.open(ASSETS);
  await Promise.all(
    urls.map(async (u) => {
      try {
        const url = new URL(u, self.location.origin);
        if (url.origin !== self.location.origin) return;
        const bucket = isMedia(url) ? await caches.open(MEDIA) : assets;
        if (await bucket.match(url.pathname)) return;
        const res = await fetch(url.pathname, { credentials: "same-origin" });
        if (res.ok) await bucket.put(url.pathname, res);
      } catch {
        /* يتخزن لاحقًا عند أول استخدام */
      }
    }),
  );
}

function isMedia(url) {
  return /^\/(models|exercises|decoders|icons|install)\//.test(url.pathname);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  // مسار داخلي فقط: لا نفتح رابطًا خارجيًا من بيانات الإشعار.
  const path = typeof data.url === "string" && data.url.startsWith("/") && !data.url.startsWith("//") ? data.url : "/";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client && new URL(client.url).pathname !== path) await client.navigate(path).catch(() => undefined);
          return;
        }
      }
      await self.clients.openWindow(path);
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  if (url.pathname === BUILD_MANIFEST) return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(req, ASSETS, url.pathname));
    return;
  }
  if (isMedia(url)) {
    event.respondWith(cacheFirst(req, MEDIA, url.pathname));
    return;
  }
  if (req.mode === "navigate") {
    event.respondWith(navigate(req, url));
    return;
  }
  // طلبات بيانات المسارات (RSC) وما سواها: الشبكة فقط. عند فشلها يعيد نكست
  // تحميل الصفحة كاملة فتُخدم من مخزن الصفحات.
});

async function cacheFirst(req, cacheName, key) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) cache.put(key, res.clone());
  return res;
}

async function navigate(req, url) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(req);
    // لا نخزن التحويلات ولا الصفحات الخاصة بالحساب أو الإدارة.
    if (res.ok && !res.redirected && !/^\/(admin|account|auth)(\/|$)/.test(url.pathname)) {
      cache.put(url.pathname, res.clone());
    }
    return res;
  } catch {
    const exact = await cache.match(url.pathname);
    if (exact) return exact;
    if (DETAIL_ROUTE.test(url.pathname)) {
      const shell = await cache.match(DETAIL_SHELL);
      if (shell) return shell;
    }
    const hit = await cache.match("/");
    if (hit) return hit;
    return new Response(
      '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مَتن</title><body style="font-family:system-ui;padding:2rem;text-align:center"><h1>ما فيه اتصال</h1><p>افتح الموقع مرة وأنت متصل، وبعدها يشتغل بدون نت.</p></body></html>',
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
}
