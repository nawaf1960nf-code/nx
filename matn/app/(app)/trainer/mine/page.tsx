import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MineScreen } from "@/components/trainer/mine-screen";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("trainer.mine.title"), robots: { index: false, follow: false } };

/** جهة العميل «مدربي»: الموافقة، ما يراه المدرب، تعليقاته واقتراحاته، والإلغاء. */
export default function MyTrainerPage() {
  if (!accountsConfigured) notFound();
  return <MineScreen />;
}
