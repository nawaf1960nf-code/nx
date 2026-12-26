import type { Metadata } from "next";
import { OverviewScreen } from "@/components/progress/overview-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("progress.title") };

export default function ProgressPage() {
  return <OverviewScreen />;
}
