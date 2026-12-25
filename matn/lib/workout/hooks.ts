"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * الوقت الحالي (ms) يتحدث كل `intervalMs` وعند الرجوع للصفحة. المؤقتات تُحسب منه ومن طابع البداية.
 * أثناء التجهيز على السيرفر يرجع 0 (لا وقت حقيقي في صفحة مجهزة مسبقًا).
 */
export function useNow(active: boolean, intervalMs = 250): number {
  const cached = useRef(0);
  const subscribe = useCallback(
    (notify: () => void) => {
      // قراءة جديدة عند كل اشتراك: القيمة المخزنة قد تكون قديمة.
      cached.current = 0;
      if (!active) return () => {};
      const tick = () => {
        cached.current = Date.now();
        notify();
      };
      const id = window.setInterval(tick, intervalMs);
      document.addEventListener("visibilitychange", tick);
      window.addEventListener("focus", tick);
      return () => {
        window.clearInterval(id);
        document.removeEventListener("visibilitychange", tick);
        window.removeEventListener("focus", tick);
      };
    },
    [active, intervalMs],
  );
  const read = useCallback(() => {
    if (cached.current === 0) cached.current = Date.now();
    return cached.current;
  }, []);
  return useSyncExternalStore(subscribe, read, serverNow);
}
const serverNow = () => 0;

type WakeLockSentinelLike = { release: () => Promise<void>; addEventListener?: (type: "release", cb: () => void) => void };
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> } };

/**
 * يبقي الشاشة مضاءة أثناء التمرين حيث يُدعم Screen Wake Lock.
 * القفل يسقط عند إخفاء الصفحة فنطلبه من جديد عند الرجوع. بلا دعم: لا شيء.
 */
export function useWakeLock(active: boolean): void {
  const sentinel = useRef<WakeLockSentinelLike | null>(null);
  useEffect(() => {
    const nav = navigator as WakeLockNavigator;
    if (!active || !nav.wakeLock) return;
    let cancelled = false;
    const acquire = async () => {
      if (cancelled || document.visibilityState !== "visible" || sentinel.current) return;
      try {
        const lock = await nav.wakeLock!.request("screen");
        if (cancelled) {
          void lock.release();
          return;
        }
        sentinel.current = lock;
        lock.addEventListener?.("release", () => {
          if (sentinel.current === lock) sentinel.current = null;
        });
      } catch {
        /* بطارية منخفضة أو رفض: نكمل بدونه */
      }
    };
    void acquire();
    const onVisible = () => void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel.current?.release().catch(() => {});
      sentinel.current = null;
    };
  }, [active]);
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  return reduced;
}
