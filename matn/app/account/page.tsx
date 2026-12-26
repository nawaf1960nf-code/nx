import type { Metadata } from "next";
import { AccountScreen } from "@/components/account/account-screen";
import { NotConfigured } from "@/components/auth/not-configured";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("account.title"), robots: { index: false, follow: false } };

/**
 * هيكل ثابت؛ البيانات تأتي من /api/account/* بعد التحقق من الجلسة في السيرفر.
 * الوصول للصفحة نفسها محمي في proxy.ts (بلا جلسة → صفحة الدخول).
 */
export default function AccountPage() {
  return accountsConfigured ? <AccountScreen /> : <NotConfigured />;
}
