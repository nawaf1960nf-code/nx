import type { Metadata } from "next";
import { ConfirmLink } from "@/components/auth/confirm-link";
import { NotConfigured } from "@/components/auth/not-configured";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.link.title"), robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * وجهة روابط البريد (تأكيد الإيميل، استرجاع كلمة السر). صفحة ثابتة لا تنفّذ شيئًا عند فتحها (AUD-01):
 * تعرض ما سيحدث وزرًا واحدًا، والزر يرسل الرمز إلى /api/auth/confirm من نفس الموقع.
 */
export default function ConfirmLinkPage() {
  return accountsConfigured ? <ConfirmLink /> : <NotConfigured />;
}
