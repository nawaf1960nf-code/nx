import type { Metadata } from "next";
import { AppFrame } from "@/components/shell/app-frame";
import { TodayScreen } from "@/components/today/today-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("today.title") };

/** شاشة اليوم: تمرين اليوم من البرنامج النشط (كل البيانات من القاعدة المحلية في المتصفح). */
export default function Home() {
  return (
    <AppFrame>
      <TodayScreen />
    </AppFrame>
  );
}
