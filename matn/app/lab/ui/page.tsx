import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { Gallery } from "./gallery";

export const metadata: Metadata = { title: t("lab.ui"), robots: { index: false } };

export default function Page() {
  return <Gallery />;
}
