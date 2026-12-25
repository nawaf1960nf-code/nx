import type { Metadata } from "next";
import { Suspense } from "react";
import { StartScreen } from "@/components/workout/start-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("workout.title") };

export default function WorkoutStartPage() {
  return (
    <Suspense fallback={null}>
      <StartScreen />
    </Suspense>
  );
}
