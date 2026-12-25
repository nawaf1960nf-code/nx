"use client";

/** بدء الجلسة وإنهاؤها: السجل في lib/db، ولقطة الخطة وحالة الشاشة في store. */
import { getDb, getRepo } from "@/lib/db";
import type { Readiness, SetLog, WorkoutSession } from "@/lib/domain/types";
import { MACHINE_BOUND_LOAD_TYPES } from "@/lib/engine";
import type { ExerciseLibrary } from "@/lib/exercises";
import { NO_ADJUST, type ExerciseFacts, type PlanAdjust, type PlanSourceDay } from "./plan";
import { INITIAL_UI, loadPlan, savePlan, saveUi, type SessionPlan } from "./store";

export function factsOf(entry: { id: string; name: { ar: string; en: string }; loadType: ExerciseFacts["loadType"]; equipment: readonly ExerciseFacts["equipment"][number][]; primary: readonly ExerciseFacts["primary"][number][]; secondary: readonly ExerciseFacts["secondary"][number][]; unilateral?: boolean; media?: { images: string[] }; review?: { image?: boolean } }): ExerciseFacts {
  return {
    id: entry.id,
    name: entry.name,
    loadType: entry.loadType,
    equipment: [...entry.equipment],
    primary: [...entry.primary],
    secondary: [...entry.secondary],
    ...(entry.unilateral ? { unilateral: true } : {}),
    // الصور تُعرض فقط بعد مراجعتها (نفس قاعدة المكتبة).
    images: entry.review?.image ? (entry.media?.images ?? []) : [],
  };
}

/** حقائق كل تمرين في اليوم وبدائله وخيار البار: تُحفظ مع الخطة فلا تحتاج الشاشة المكتبة بعد البدء. */
export function collectFacts(day: PlanSourceDay, library: ExerciseLibrary): Record<string, ExerciseFacts> {
  const out: Record<string, ExerciseFacts> = {};
  const add = (id: string | undefined) => {
    if (!id || out[id]) return;
    const entry = library.get(id);
    if (entry) out[id] = factsOf(entry);
  };
  for (const block of day.blocks) {
    for (const item of block.items) {
      add(item.exerciseId);
      for (const alt of item.alternatives ?? []) add(alt.exerciseId);
      for (const id of item.alternativeIds ?? []) add(id);
      for (const v of item.variants ?? []) add(v.exerciseId);
    }
  }
  return out;
}

export interface StartInput {
  userId: string;
  title: string;
  day: PlanSourceDay;
  source: "program" | "adhoc";
  programId: string | null;
  week: number | null;
  readiness: Readiness | null;
  adjust: PlanAdjust | null;
  library: ExerciseLibrary;
}

/**
 * يبدأ جلسة (أو يرجّع النشطة إن وُجدت) ويحفظ لقطة خطتها.
 * `resumed = true` معناه أن جلسة نشطة سابقة أُعيدت ولم تُنشأ جديدة.
 */
export async function startWorkout(input: StartInput): Promise<{ session: WorkoutSession; resumed: boolean }> {
  const repo = getRepo();
  const settings = await repo.getSettings(input.userId);
  const { session, resumed } = await repo.startSession({
    userId: input.userId,
    title: input.title,
    programId: input.programId,
    dayId: input.source === "program" ? input.day.id : null,
    weekIndex: input.week,
    gymId: settings.defaultGymId,
    readiness: input.readiness,
  });
  if (resumed && (await loadPlan(session.id))) return { session, resumed };
  const day = JSON.parse(JSON.stringify(input.day)) as PlanSourceDay;
  const plan: SessionPlan = {
    version: 1,
    sessionId: session.id,
    day,
    source: input.source,
    programId: input.programId,
    week: input.week,
    adjust: input.adjust ?? NO_ADJUST,
    readiness: input.readiness,
    swaps: {},
    stationWeights: {},
    facts: collectFacts(day, input.library),
  };
  await savePlan(plan);
  await saveUi(session.id, INITIAL_UI);
  return { session, resumed };
}

/** كل مجموعات المستخدم لتمرين واحد (للمقارنة وكشف الأرقام القياسية). قراءة فقط. */
export async function exerciseHistory(userId: string, exerciseId: string): Promise<SetLog[]> {
  return getDb()
    .sets.where("[userId+exerciseId+performedAt]")
    .between([userId, exerciseId, ""], [userId, exerciseId, "\uffff"])
    .toArray();
}

/** خيارات «آخر مرة»: أوزان الأجهزة والكيبل لا تُقارن إلا داخل نفس النادي. */
export function lastPerformanceOptions(session: Pick<WorkoutSession, "id" | "gymId">, loadType: ExerciseFacts["loadType"]): { excludeSessionId: string; gymId?: string | null } {
  return MACHINE_BOUND_LOAD_TYPES.includes(loadType) ? { excludeSessionId: session.id, gymId: session.gymId } : { excludeSessionId: session.id };
}
