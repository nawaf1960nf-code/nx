import type { Metadata } from "next";
import { ProgramScreen } from "@/components/program/program-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("program.title") };

export default function ProgramPage() {
  return <ProgramScreen />;
}
