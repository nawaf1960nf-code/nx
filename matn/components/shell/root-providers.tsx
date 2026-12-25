"use client";

import type { ReactNode } from "react";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { UiProviders } from "@/components/ui";
import { DataProvider } from "./data-provider";
import { InstallGuideHost } from "./install-guide";

/** مزوّدات الجذر: الترجمة والمظهر والتنبيهات، ثم البيانات والمستخدم، ثم العمل بدون نت ودليل التثبيت. */
export function RootProviders({ children }: { children: ReactNode }) {
  return (
    <UiProviders>
      <DataProvider>
        {children}
        <InstallGuideHost />
      </DataProvider>
      <RegisterServiceWorker />
    </UiProviders>
  );
}
