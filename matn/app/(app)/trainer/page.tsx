import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TrainerScreen } from "@/components/trainer/trainer-screen";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("trainer.title"), robots: { index: false, follow: false } };

/** جهة المدرب. بلا حسابات في هذا النشر: 404 ولا رابط يقود إليها. الوصول محمي في proxy.ts والبيانات من /api/trainer. */
export default function TrainerPage() {
  if (!accountsConfigured) notFound();
  return <TrainerScreen />;
}
