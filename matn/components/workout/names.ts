"use client";

import { useCallback } from "react";
import { useExerciseLibrary } from "@/components/library/use-library";
import type { Localized } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { isBlockExerciseId, type ExerciseFacts } from "@/lib/workout/plan";

/** اسم التمرين من لقطة الخطة ثم من المكتبة. زمن الدائرة يُسجَّل على معرّف `block:` وله اسم ثابت. */
export function useExerciseNames(facts?: Record<string, ExerciseFacts>): { name: (exerciseId: string) => string; ready: boolean } {
  const { t, locale } = useT();
  const state = useExerciseLibrary();
  const library = state.status === "ready" ? state.library : null;
  const name = useCallback(
    (exerciseId: string) => {
      if (isBlockExerciseId(exerciseId)) return t("workout.circuit.timeLabel");
      const localized: Localized | undefined = facts?.[exerciseId]?.name ?? library?.get(exerciseId)?.name;
      if (!localized) return exerciseId;
      return locale === "en" && localized.en ? localized.en : localized.ar || localized.en;
    },
    [t, locale, facts, library],
  );
  return { name, ready: state.status !== "loading" };
}
