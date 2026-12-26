"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * هل العنصر ظاهر في الشاشة والتبويب ظاهر؟ للحركات المستمرة: تتوقف خارج الشاشة حتى لا تستهلك البطارية.
 * `once`: يثبت على true بعد أول ظهور (رسم الخطوط ونمو الأعمدة مرة واحدة).
 */
export function useInView(ref: RefObject<Element | null>, opts: { once?: boolean; margin?: string } = {}): boolean {
  const { once = false, margin = "0px" } = opts;
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      const frame = window.requestAnimationFrame(() => setInView(true));
      return () => window.cancelAnimationFrame(frame);
    }
    let visible = false;
    const update = () => setInView((prev) => (once && prev ? true : visible && document.visibilityState === "visible"));
    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries.some((e) => e.isIntersecting);
        update();
        if (once && visible) observer.disconnect();
      },
      { rootMargin: margin },
    );
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [ref, once, margin]);
  return inView;
}
