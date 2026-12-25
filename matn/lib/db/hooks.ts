"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { ConflictRecord, SetLog, SyncStatus, WorkoutSession } from "@/lib/domain/types";
import { getRepo } from "./index";
import type { LastPerformanceOptions, Performance } from "./repo";

/**
 * قراءات حية: تتحدث لوحدها مع كل كتابة في القاعدة (حتى من تبويب آخر).
 * كلها ترجع undefined أثناء التحميل الأول.
 */

/** الجلسة النشطة (أو null). تُستخدم عند فتح التطبيق للرجوع لنفس المكان. */
export function useActiveSession(userId: string): WorkoutSession | null | undefined {
  return useLiveQuery(() => getRepo().getActiveSession(userId), [userId], undefined);
}

export function useSessionSets(sessionId: string | null | undefined): SetLog[] | undefined {
  return useLiveQuery(() => (sessionId ? getRepo().getSessionSets(sessionId) : Promise.resolve([])), [sessionId], undefined);
}

/** آخر n مرات للتمرين: `[0].top` وزن وتكرارات آخر مرة. */
export function useLastPerformances(
  userId: string,
  exerciseId: string | null | undefined,
  n = 5,
  opts: LastPerformanceOptions = {},
): Performance[] | undefined {
  const { excludeSessionId, gymId, machineLabel, includeWarmups } = opts;
  return useLiveQuery(
    () =>
      exerciseId
        ? getRepo().getLastPerformances(userId, exerciseId, n, { excludeSessionId, gymId, machineLabel, includeWarmups })
        : Promise.resolve([]),
    [userId, exerciseId, n, excludeSessionId, gymId, machineLabel, includeWarmups],
    undefined,
  );
}

/** حالة مؤشر الحفظ: على الجوال / في حسابك / مشكلة. */
export function useSyncStatus(userId: string): SyncStatus | undefined {
  return useLiveQuery(() => getRepo().getSyncStatus(userId), [userId], undefined);
}

export function useConflicts(userId: string): ConflictRecord[] | undefined {
  return useLiveQuery(() => getRepo().listConflicts(userId), [userId], undefined);
}
