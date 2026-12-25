"use client";

import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import { useT } from "@/lib/i18n/react";
import { useAccount } from "@/lib/session/account";

/** قسم «الحساب» في الإعدادات. بلا حسابات مفعّلة لا تظهر أي أزرار دخول: جملة صادقة ورابط الخصوصية فقط. */
export function AccountSettings() {
  const { t } = useT();
  const account = useAccount();
  return (
    <div className="flex flex-col items-start gap-3" data-testid="account-settings" data-account-status={account.status}>
      {account.status === "disabled" && <p className="text-muted">{t("account.settings.notConfigured")}</p>}
      {account.status === "guest" && (
        <>
          <p className="text-muted">{t("account.settings.guest")}</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/signup" size="lg">
              {t("account.settings.signup")}
            </ButtonLink>
            <ButtonLink href="/login" variant="secondary" size="lg">
              {t("account.settings.login")}
            </ButtonLink>
          </div>
        </>
      )}
      {account.status === "user" && (
        <>
          {account.email && <p className="break-all text-muted">{t("account.signedInAs", { email: account.email })}</p>}
          <ButtonLink href="/account" variant="secondary" size="lg">
            {t("account.settings.open")}
          </ButtonLink>
        </>
      )}
      <Link href="/privacy" className="inline-flex min-h-touch items-center font-medium underline underline-offset-4">
        {t("account.settings.privacy")}
      </Link>
    </div>
  );
}
