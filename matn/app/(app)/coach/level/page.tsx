import type { Metadata } from "next";
import { LevelScreen } from "@/components/coach/level-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("level.title") };

export default function LevelPage() {
  return <LevelScreen />;
}
