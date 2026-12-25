"use client";

import { useEffect, useState } from "react";

/** قيمة رمز لون من globals.css كنص (المجسم ثلاثي الأبعاد يحتاج لونًا فعليًا لا var())، وتتحدث مع تبديل المظهر. */
export function useTokenColor(token: string): string | undefined {
  const [color, setColor] = useState<string>();
  useEffect(() => {
    const read = () => setColor(getComputedStyle(document.documentElement).getPropertyValue(token).trim() || undefined);
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", read);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", read);
    };
  }, [token]);
  return color;
}
