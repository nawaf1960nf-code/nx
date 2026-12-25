import type { Metadata } from "next";
import { HistoryScreen } from "@/components/history/history-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("history.title") };

export default function HistoryPage() {
  return <HistoryScreen />;
}
