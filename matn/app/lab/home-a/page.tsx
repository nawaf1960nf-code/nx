import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { HomeA } from "./home-a";

export const metadata: Metadata = { title: t("lab.homeA"), robots: { index: false } };

export default function Page() {
  return <HomeA />;
}
