"use client";

import { useEffect } from "react";

/** الصفحات التي نجهزها للعمل بدون نت بعد أول زيارة. */
export const OFFLINE_ROUTES = ["/", "/workout", "/program", "/library", "/body", "/progress", "/coach", "/settings"];

export function RegisterServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    let cancelled = false;
    (async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
        await navigator.serviceWorker.ready;
        if (cancelled) return;
        const sw = reg.active;
        if (!sw) return;
        sw.postMessage({ type: "PRECACHE", routes: OFFLINE_ROUTES });
        // ما حمّلته هذه الصفحة فعلًا (يشمل القطع المحمّلة عند الطلب).
        const urls = performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((n) => n.startsWith(location.origin + "/_next/static/"));
        if (urls.length) sw.postMessage({ type: "CACHE_URLS", urls });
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
