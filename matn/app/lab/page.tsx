import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { LabIndex } from "./lab-index";

export const metadata: Metadata = { title: t("home.lab.title"), robots: { index: false } };

export default function Page() {
  return <LabIndex />;
}
