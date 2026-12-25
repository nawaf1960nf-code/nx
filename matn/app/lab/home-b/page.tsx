import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { HomeB } from "./home-b";

export const metadata: Metadata = { title: t("lab.homeB"), robots: { index: false } };

export default function Page() {
  return <HomeB />;
}
