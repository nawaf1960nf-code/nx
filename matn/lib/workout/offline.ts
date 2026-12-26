"use client";

import { useEffect } from "react";

/** صفحات التمرين والسجل: تُجهَّز من شاشة اليوم حتى يبدأ التمرين وينتهي بدون نت. */
const WORKOUT_ROUTES: readonly string[] = ["/workout", "/workout/start", "/workout/summary", "/program", "/history", "/history/session"];
const FLAG = "matn-workout-precached";

/**
 * يطلب من الـ Service Worker (إن وُجد) تخزين صفحات التمرين. مرة لكل جلسة متصفح.
 * بدون Service Worker (وضع التطوير أو متصفح لا يدعمه) لا يحدث شيء.
 */
export function usePrecacheWorkoutRoutes(): void {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !navigator.onLine) return;
    let cancelled = false;
    void (async () => {
      try {
        if (window.sessionStorage.getItem(FLAG) === "1") return;
        const registration = await navigator.serviceWorker.ready;
        if (cancelled || !registration.active) return;
        registration.active.postMessage({ type: "PRECACHE", routes: WORKOUT_ROUTES });
        window.sessionStorage.setItem(FLAG, "1");
      } catch {
        /* تخزين محجوب أو لا عامل خدمة: الموقع يعمل متصلًا كالعادة */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
}
