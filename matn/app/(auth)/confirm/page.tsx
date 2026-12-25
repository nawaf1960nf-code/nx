import type { Metadata } from "next";
import { ConfirmNotice } from "@/components/auth/confirm-notice";
import { NotConfigured } from "@/components/auth/not-configured";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.confirm.title"), robots: { index: false, follow: false } };

/** «افحص بريدك» + إعادة إرسال رابط التأكيد (لمن أغلق صفحة التسجيل قبل وصول الرسالة). */
export default function ConfirmPage() {
  return accountsConfigured ? <ConfirmNotice /> : <NotConfigured />;
}
