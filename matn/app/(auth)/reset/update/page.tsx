import type { Metadata } from "next";
import { NotConfigured } from "@/components/auth/not-configured";
import { ResetUpdateForm } from "@/components/auth/reset-forms";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.reset.update.title"), robots: { index: false, follow: false } };

export default function ResetUpdatePage() {
  return accountsConfigured ? <ResetUpdateForm /> : <NotConfigured />;
}
