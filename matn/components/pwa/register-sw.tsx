"use client";

import { useEffect } from "react";
import { offlineRoutes } from "@/components/shell/nav";

/** هيكل صفحة التمرين: يُخزَّن مرة ويخدم أي /library/<id> بدون نت (انظر public/sw.js). */
export const DETAIL_SHELL_ROUTE = "/library/_";

/** الصفحات التي نجهزها للعمل بدون نت بعد أول زيارة: الأقسام المبنية فعلًا فقط. */
export const OFFLINE_ROUTES: readonly string[] = [...offlineRoutes(), DETAIL_SHELL_ROUTE];

const PRECACHE_FLAG = "matn-sw-precached";

export function serviceWorkerSupported(): boolean {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator && process.env.NODE_ENV === "production";
}

async function activeWorker(): Promise<ServiceWorker | null> {
  if (!serviceWorkerSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return reg.active;
  } catch {
    return null;
  }
}

/** يطلب من الـ Service Worker تخزين ملفات من نفس الموقع (مجسم، صور). بلا أثر إن لم يكن مدعومًا. */
export function cacheForOffline(urls: readonly string[]): void {
  if (!urls.length) return;
  void activeWorker().then((sw) => sw?.postMessage({ type: "CACHE_URLS", urls }));
}

function loadedStaticUrls(): string[] {
  return performance
    .getEntriesByType("resource")
    .map((entry) => entry.name)
    .filter((name) => name.startsWith(`${location.origin}/_next/static/`));
}

function idle(run: () => void): void {
  if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}

/**
 * يجلب الحزم التي تُحمَّل عند الطلب (فهرس التمارين، عارض المجسم) حتى تكون في المخزن قبل أول انقطاع،
 * ثم يسلّم كل ما حُمِّل للـ Service Worker. يُتخطى في وضع توفير البيانات.
 */
async function warmOnDemandChunks(): Promise<void> {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;
  await Promise.allSettled([
    import("@/lib/exercises").then((m) => m.loadExerciseLibrary()),
    import("@/components/body/body-viewer"),
    import("@/components/body/body-fallback-2d"),
    import("@/components/body/body-scene"),
  ]);
  cacheForOffline(loadedStaticUrls());
}

export function RegisterServiceWorker() {
  useEffect(() => {
    if (!serviceWorkerSupported()) return;
    let cancelled = false;
    (async () => {
      try {
        await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
        const sw = await activeWorker();
        if (cancelled || !sw) return;
        // مرة لكل جلسة: جلب الصفحات الست مع كل تنقل يضيّع بيانات المستخدم بلا فائدة.
        let precached = false;
        try {
          precached = window.sessionStorage.getItem(PRECACHE_FLAG) === "1";
          window.sessionStorage.setItem(PRECACHE_FLAG, "1");
        } catch {
          /* تخزين محجوب: نعيد التجهيز */
        }
        if (!precached) sw.postMessage({ type: "PRECACHE", routes: OFFLINE_ROUTES });
        // ما حمّلته هذه الصفحة فعلًا (يشمل ما حُمِّل قبل أن يتحكم الـ SW بالصفحة).
        cacheForOffline(loadedStaticUrls());
        if (!precached) idle(() => void warmOnDemandChunks());
      } catch {
        // المتصفح لا يدعمه أو الوضع الخاص: الموقع يعمل متصلًا كالعادة.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}
