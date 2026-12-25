import type { Metadata } from "next";
import { WorkoutScreen } from "@/components/workout/workout-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("workout.title") };

/** شاشة التمرين خارج مجموعة (app) عمدًا: بلا شريط تنقل. الجلسة النشطة تُقرأ من القاعدة المحلية. */
export default function WorkoutPage() {
  return <WorkoutScreen />;
}
