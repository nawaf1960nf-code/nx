"use client";

import type { ReactNode } from "react";
import type { Voice } from "@/lib/i18n";
import { I18nProvider } from "@/lib/i18n/react";
import { ThemeSync } from "./theme-toggle";
import { ToastProvider } from "./toast";

/** مزوّدات الواجهة الأساسية: الترجمة، المظهر، التنبيهات. تُركَّب مرة واحدة في layout. */
export function UiProviders({ initialVoice, children }: { initialVoice?: Voice; children: ReactNode }) {
  return (
    <I18nProvider initialVoice={initialVoice}>
      <ThemeSync />
      <ToastProvider>{children}</ToastProvider>
    </I18nProvider>
  );
}
