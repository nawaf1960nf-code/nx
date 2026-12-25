"use client";

import { HardDrive } from "lucide-react";
import { ButtonLink } from "@/components/ui";
import { useT } from "@/lib/i18n/react";
import { AuthShell } from "./auth-shell";

/** نشر بلا حسابات: نقولها كما هي، بلا نموذج دخول وهمي. */
export function NotConfigured() {
  const { t } = useT();
  return (
    <AuthShell title={t("auth.notConfigured.title")} testId="accounts-not-configured">
      <div className="flex gap-3 rounded-lg border border-border bg-surface p-4">
        <HardDrive className="mt-0.5 size-6 shrink-0 text-muted" aria-hidden="true" />
        <p className="text-muted">{t("auth.notConfigured.body")}</p>
      </div>
      <ButtonLink href="/" size="lg" fullWidth>
        {t("auth.continueGuest")}
      </ButtonLink>
      <ButtonLink href="/privacy" variant="ghost" size="md" fullWidth>
        {t("account.settings.privacy")}
      </ButtonLink>
    </AuthShell>
  );
}
