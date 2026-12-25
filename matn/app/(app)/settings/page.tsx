import type { Metadata } from "next";
import { SettingsScreen } from "@/components/shell/settings-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("settings.title") };

export default function SettingsPage() {
  return <SettingsScreen />;
}
