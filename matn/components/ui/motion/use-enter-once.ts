"use client";

import { useEffect, useState } from "react";

/**
 * حركة دخول مرة واحدة: يرجع true حتى تنتهي المدة ثم false للأبد.
 * السمة تُرسم من السيرفر (الحركة تبدأ مع أول رسم بلا وميض) وتُزال بعد انتهائها،
 * فلا تتكرر عند إعادة الرسم ولا عند رجوع صفحة محفوظة (Activity) للظهور.
 */
export function useEnterOnce(durationMs = 900): boolean {
  const [entering, setEntering] = useState(true);
  useEffect(() => {
    if (!entering) return;
    const timer = window.setTimeout(() => setEntering(false), durationMs);
    return () => window.clearTimeout(timer);
  }, [entering, durationMs]);
  return entering;
}
