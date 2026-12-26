import type { Metadata } from "next";
import { ExerciseScreen } from "@/components/progress/exercise-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("progress.exercise.title") };

export default function ProgressExercisePage() {
  return <ExerciseScreen />;
}
