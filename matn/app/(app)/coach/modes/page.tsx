import type { Metadata } from "next";
import { ModesScreen } from "@/components/coach/modes-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("modes.title") };

export default function ModesPage() {
  return <ModesScreen />;
}
