import type { Metadata } from "next";
import { NutritionScreen } from "@/components/nutrition/nutrition-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("nutrition.title") };

export default function NutritionPage() {
  return <NutritionScreen />;
}
