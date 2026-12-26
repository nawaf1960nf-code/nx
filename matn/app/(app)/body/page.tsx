import type { Metadata } from "next";
import { BodyScreen } from "@/components/body-screens/body-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("bodyScreen.title") };

export default function BodyPage() {
  return <BodyScreen />;
}
