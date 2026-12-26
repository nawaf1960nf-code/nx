"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Dumbbell } from "lucide-react";
import { ButtonLink, EmptyState, Skeleton, SkeletonGroup } from "@/components/ui";
import { getRepo } from "@/lib/db";
import { loadExerciseLibrary } from "@/lib/exercises";
import { useT } from "@/lib/i18n/react";
import { useUserId } from "@/lib/session/user";
import { takePendingDay } from "@/lib/workout/adhoc";
import type { PlanSourceDay } from "@/lib/workout/plan";
import { startWorkout } from "@/lib/workout/session";

/**
 * مدخل بدء التمرين: جلسة مفتوحة ← نكملها. `?adhoc=1` ← تمرين من اختيار المستخدم (شاشة الجسم).
 * غير ذلك ← شاشة اليوم، فهي التي تبدأ تمرين البرنامج بعد أسئلة الجاهزية.
 */
export function StartScreen() {
  const router = useRouter();
  const adhoc = useSearchParams().get("adhoc") === "1";
  const userId = useUserId();
  const { t, locale } = useT();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const repo = getRepo();
      const active = await repo.getActiveSession(userId);
      if (active) {
        router.replace("/workout");
        return;
      }
      if (!adhoc) {
        router.replace("/");
        return;
      }
      const day = await takePendingDay();
      if (!day) {
        setFailed(true);
        return;
      }
      const library = await loadExerciseLibrary();
      await startWorkout({
        userId,
        title: (locale === "en" && day.name.en) || day.name.ar || day.name.en,
        day: day as PlanSourceDay,
        source: "adhoc",
        programId: null,
        week: null,
        readiness: null,
        adjust: null,
        library,
      });
      router.replace("/workout");
    })().catch(() => setFailed(true));
  }, [adhoc, userId, router, locale]);

  if (failed) {
    return (
      <main id="main" className="mx-auto max-w-2xl p-4 pt-safe" data-testid="start-failed">
        <EmptyState icon={<Dumbbell />} title={t("workout.none.title")} body={t("workout.none.body")} action={<ButtonLink href="/">{t("workout.none.action")}</ButtonLink>} />
      </main>
    );
  }
  return (
    <SkeletonGroup className="mx-auto flex max-w-2xl flex-col gap-4 p-4 pt-safe">
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </SkeletonGroup>
  );
}
