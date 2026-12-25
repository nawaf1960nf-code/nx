import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { HomeC } from "./home-c";

export const metadata: Metadata = { title: t("lab.homeC"), robots: { index: false } };

export default function Page() {
  return <HomeC />;
}
