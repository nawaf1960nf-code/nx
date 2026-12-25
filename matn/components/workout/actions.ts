"use client";

import { getRepo, newId } from "@/lib/db";
import type { LoadType, SetLog, Unit } from "@/lib/domain/types";
import { detectSetPRs, type PR } from "@/lib/engine";
import { toGrams } from "@/lib/units";
import type { ExerciseFacts, PlanItem } from "@/lib/workout/plan";

/** قيم الخانات كما يراها المستخدم (الوزن بوحدة العرض). */
export interface SetValues {
  weight: number;
  reps: number;
  rir: number | null;
  durationSec: number;
  distanceM: number;
}

export interface FieldsUsed {
  weight: boolean;
  reps: boolean;
  rir: boolean;
  duration: boolean;
  distance: boolean;
}

export function gramsOf(weight: number, unit: Unit): number {
  return Math.round(toGrams(weight, unit));
}

export interface LogInput {
  sessionId: string;
  gymId: string | null;
  userId: string;
  unit: Unit;
  item: Pick<PlanItem, "id" | "blockId" | "exerciseId">;
  loadType: LoadType;
  fields: FieldsUsed;
  values: SetValues;
  /** عدد مجموعات هذا البند المسجلة قبلها. */
  setIndex: number;
  kind?: "warmup" | "work";
  /** مجموعات التمرين في جلسات سابقة (لكشف الرقم القياسي لحظة التسجيل). */
  priorSets?: readonly SetLog[];
  bodyWeightG?: number | null;
}

/**
 * يحفظ المجموعة فورًا في القاعدة المحلية. كشف الرقم القياسي حساب صافٍ يسبق الكتابة
 * بلا انتظار، فلا يؤخر الحفظ.
 */
export async function logSetNow(input: LogInput): Promise<{ set: SetLog; prs: PR[] }> {
  const { fields, values, unit } = input;
  const id = newId();
  const performedAt = new Date().toISOString();
  const data = {
    id,
    sessionId: input.sessionId,
    exerciseId: input.item.exerciseId,
    itemId: input.item.id,
    blockId: input.item.blockId,
    setIndex: input.setIndex,
    kind: input.kind ?? ("work" as const),
    loadType: input.loadType,
    weightG: fields.weight ? gramsOf(values.weight, unit) : null,
    enteredValue: fields.weight ? values.weight : null,
    enteredUnit: fields.weight ? unit : null,
    reps: fields.reps ? Math.round(values.reps) : null,
    rir: fields.rir ? values.rir : null,
    durationSec: fields.duration ? Math.round(values.durationSec) : null,
    distanceM: fields.distance ? Math.round(values.distanceM) : null,
    performedAt,
  };
  let prs: PR[] = [];
  if (data.kind === "work" && input.priorSets && input.priorSets.length > 0) {
    const candidate: SetLog = {
      ...data,
      userId: input.userId,
      machineLabel: null,
      gymId: input.gymId,
      createdAt: performedAt,
      updatedAt: performedAt,
      deletedAt: null,
      rev: 1,
      deviceId: "",
      baseServerRev: null,
      sync: "local",
    };
    try {
      prs = detectSetPRs(candidate, input.priorSets, { bodyWeightG: input.bodyWeightG ?? null });
    } catch {
      prs = [];
    }
  }
  const set = await getRepo().logSet({ ...data, ...(prs.length > 0 ? { isPR: true } : {}) });
  return { set, prs };
}

export function factsLoadType(facts: ExerciseFacts | undefined): LoadType {
  return facts?.loadType ?? "machine";
}
