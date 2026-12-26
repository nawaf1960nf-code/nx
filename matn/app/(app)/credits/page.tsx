import type { Metadata } from "next";
import { CreditsScreen } from "@/components/shell/credits-screen";
import stats from "@/data/exercises/stats.json";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("credits.title") };

export default function CreditsPage() {
  return <CreditsScreen stats={{ fromSource: stats.fromSource, added: stats.added, reviewed: stats.curatedText }} />;
}
