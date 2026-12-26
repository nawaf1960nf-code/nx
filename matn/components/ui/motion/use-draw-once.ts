"use client";

import { useEffect, useState, type RefObject } from "react";
import { useInView } from "./use-in-view";

/**
 * حالة رسم الرسوم البيانية: لا شيء قبل الظهور، "in" أثناء الرسم (مرة واحدة)، ثم "done".
 * نزيل "in" بعد انتهاء الحركة حتى لا تُعاد عند رجوع الصفحة من الإخفاء (الصفحات المحفوظة تُخفى بـ display:none).
 */
export function useDrawOnce(ref: RefObject<Element | null>, durationMs = 1400): "in" | "done" | undefined {
  const seen = useInView(ref, { once: true });
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!seen) return;
    const timer = window.setTimeout(() => setDone(true), durationMs);
    return () => window.clearTimeout(timer);
  }, [seen, durationMs]);
  return !seen ? undefined : done ? "done" : "in";
}
