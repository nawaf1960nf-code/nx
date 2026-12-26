import type { Metadata } from "next";
import { ReportScreen } from "@/components/progress/report-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("progress.report.title") };

export default function ProgressReportPage() {
  return <ReportScreen />;
}
