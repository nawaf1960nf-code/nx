"use client";

import { useT } from "@/lib/i18n/react";

/** أول عنصر في الصفحة: يظهر عند التركيز بلوحة المفاتيح وينقل إلى #main. */
export function SkipLink() {
  const { t } = useT();
  return (
    <a
      href="#main"
      className="sr-only z-50 min-h-touch items-center rounded-md bg-accent px-4 py-3 font-display font-bold text-on-accent focus:not-sr-only focus:fixed focus:inline-flex focus:start-3 focus:top-[calc(var(--safe-top)+0.75rem)]"
    >
      {t("a11y.skipToContent")}
    </a>
  );
}
