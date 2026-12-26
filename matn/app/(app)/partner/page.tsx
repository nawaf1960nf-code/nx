import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PartnerScreen } from "@/components/partner/partner-screen";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("partner.title"), robots: { index: false, follow: false } };

/**
 * هيكل ثابت؛ البيانات من /api/partner بعد التحقق من الجلسة في السيرفر، والوصول محمي في proxy.ts.
 * بلا حسابات في هذا النشر: الصفحة غير موجودة (404) ولا رابط يقود إليها.
 */
export default function PartnerPage() {
  if (!accountsConfigured) notFound();
  return <PartnerScreen />;
}
