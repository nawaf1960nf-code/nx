import type { Metadata } from "next";
import { CoachScreen } from "@/components/coach/coach-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("coach.title") };

export default function CoachPage() {
  return <CoachScreen />;
}
