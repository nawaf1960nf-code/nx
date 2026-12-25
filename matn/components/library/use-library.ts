"use client";

import { useEffect, useState } from "react";
import { loadExerciseLibrary, type ExerciseLibrary } from "@/lib/exercises";

export type LibraryState = { status: "loading" } | { status: "ready"; library: ExerciseLibrary } | { status: "error" };

/** فهرس التمارين (حزمة تُحمَّل مرة وتبقى في الذاكرة، والـ Service Worker يخزّنها للعمل بدون نت). */
export function useExerciseLibrary(): LibraryState & { retry: () => void } {
  const [state, setState] = useState<LibraryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    loadExerciseLibrary().then(
      (library) => !cancelled && setState({ status: "ready", library }),
      () => !cancelled && setState({ status: "error" }),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);
  return {
    ...state,
    retry: () => {
      setState({ status: "loading" });
      setAttempt((n) => n + 1);
    },
  };
}
