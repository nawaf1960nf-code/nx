import type { Metadata } from "next";
import { BodyMetricsScreen } from "@/components/progress/body-metrics-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("progress.body.title") };

export default function ProgressBodyPage() {
  return <BodyMetricsScreen />;
}
