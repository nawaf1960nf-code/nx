"use client";

import { useEffect } from "react";
import { useT } from "@/lib/i18n/react";
import { MANIFEST_EN_HREF } from "@/lib/site/manifest";

/**
 * يوجّه رابط ملف التعريف إلى النسخة الإنجليزية عند اختيار الواجهة الإنجليزية،
 * حتى يظهر اسم التطبيق ووصفه بالإنجليزية عند التثبيت.
 */
export function ManifestLink() {
  const { locale } = useT();
  useEffect(() => {
    // نكست يعيد إدراج رابط الملف الافتراضي عند التنقل: نضبط كل الروابط ونراقب الترويسة.
    const apply = () => {
      for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="manifest"]')) {
        const original = link.dataset.default ?? link.getAttribute("href") ?? "/manifest.webmanifest";
        const wanted = locale === "en" ? MANIFEST_EN_HREF : original;
        if (link.dataset.default !== original) link.dataset.default = original;
        if (link.getAttribute("href") !== wanted) link.setAttribute("href", wanted);
      }
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, [locale]);
  return null;
}
