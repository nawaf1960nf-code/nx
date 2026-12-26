import type { Metadata } from "next";
import { TestsScreen } from "@/components/progress/tests-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("progress.test.title") };

export default function ProgressTestsPage() {
  return <TestsScreen />;
}
