import type { Metadata } from "next";
import { PrivacyScreen } from "@/components/account/privacy-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("privacy.title") };

export default function PrivacyPage() {
  return <PrivacyScreen />;
}
