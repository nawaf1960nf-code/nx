"use client";

import type { ReactNode } from "react";
import { ManifestLink } from "@/components/pwa/manifest-link";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { UiProviders } from "@/components/ui";
import { AccountProvider } from "@/lib/session/account";
import { DataProvider } from "./data-provider";
import { InstallGuideHost } from "./install-guide";

/** مزوّدات الجذر: الترجمة والمظهر والتنبيهات، ثم البيانات والمستخدم، ثم العمل بدون نت ودليل التثبيت. */
export function RootProviders({ children }: { children: ReactNode }) {
  return (
    <UiProviders>
      <AccountProvider>
        <DataProvider>
          {children}
          <InstallGuideHost />
        </DataProvider>
      </AccountProvider>
      <RegisterServiceWorker />
      <ManifestLink />
    </UiProviders>
  );
}
