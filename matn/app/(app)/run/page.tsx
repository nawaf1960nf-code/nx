import type { Metadata } from "next";
import { RunScreen } from "@/components/run/run-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("run.title") };

export default function RunPage() {
  return <RunScreen />;
}
