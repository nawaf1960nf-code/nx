import type { Metadata } from "next";
import { OnboardingScreen } from "@/components/onboarding/onboarding-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("onb.title") };

/** أسئلة البداية خارج مجموعة (app) عمدًا: شاشة مركّزة بلا شريط تنقل. الإجابات في القاعدة المحلية. */
export default function OnboardingPage() {
  return <OnboardingScreen />;
}
