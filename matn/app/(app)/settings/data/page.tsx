import type { Metadata } from "next";
import { DataScreen } from "@/components/data-io/data-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("dataio.title") };

export default function SettingsDataPage() {
  return <DataScreen />;
}
