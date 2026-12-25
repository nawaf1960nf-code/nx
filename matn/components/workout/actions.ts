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
 * قفل بين التبويبات لكتابة مجموعات جلسة واحدة (Web Locks). بدونه تبويبان على نفس التمرين
 * يحسبان نفس رقم المجموعة ويكتبانه مرتين. المتصفح الذي لا يدعمه يكمل بلا قفل (يبقى فحص القاعدة قبل الكتابة).
 */
export async function withSetLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks?.request) return fn();
  return locks.request(`matn:sets:${sessionId}`, fn) as Promise<T>;
}

/** ضغطتان «في نفس اللحظة» من تبويبين: نفس القيم ونفس رقم المجموعة خلال هذه المدة = مجموعة واحدة. */
export const SAME_TAP_WINDOW_MS = 2000;

type Candidate = Pick<SetLog, "kind" | "weightG" | "reps" | "rir" | "durationSec" | "distanceM" | "performedAt">;

/**
 * قرار الكتابة بعد قراءة القاعدة داخل القفل (دالة صافية):
 * - الرقم حر → نكتب به.
 * - الرقم مأخوذ بمجموعة مطابقة سُجّلت للتو → نفس الضغطة من تبويب آخر، لا نكرر.
 * - الرقم مأخوذ بمجموعة مختلفة → مجموعة جديدة فعلًا، تأخذ أول رقم حر (لا نضيّع ما كتبه المستخدم).
 */
export function resolveSetIndex(existing: readonly (Candidate & { id: string; setIndex: number })[], wanted: number, candidate: Candidate): { write: true; setIndex: number } | { write: false; duplicateOf: string } {
  const clash = existing.find((s) => s.setIndex === wanted);
  if (!clash) return { write: true, setIndex: wanted };
  const same =
    clash.kind === candidate.kind &&
    clash.weightG === candidate.weightG &&
    clash.reps === candidate.reps &&
    clash.rir === candidate.rir &&
    clash.durationSec === candidate.durationSec &&
    clash.distanceM === candidate.distanceM &&
    Math.abs(Date.parse(candidate.performedAt) - Date.parse(clash.performedAt)) <= SAME_TAP_WINDOW_MS;
  if (same) return { write: false, duplicateOf: clash.id };
  const used = new Set(existing.map((s) => s.setIndex));
  let next = Math.max(wanted, existing.length);
  while (used.has(next)) next += 1;
  return { write: true, setIndex: next };
}

/**
 * يحفظ المجموعة فورًا في القاعدة المحلية. كشف الرقم القياسي حساب صافٍ يسبق الكتابة
 * بلا انتظار، فلا يؤخر الحفظ. الكتابة داخل قفل الجلسة مع فحص تفرّد رقم المجموعة.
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
  return withSetLock(input.sessionId, async () => {
    const repo = getRepo();
    const existing = (await repo.getSessionSets(input.sessionId)).filter((s) => s.itemId === input.item.id && s.deletedAt === null);
    const decision = resolveSetIndex(existing, input.setIndex, data);
    if (!decision.write) {
      const twin = existing.find((s) => s.id === decision.duplicateOf);
      if (twin) return { set: twin, prs: [] };
    }
    const setIndex = decision.write ? decision.setIndex : input.setIndex;
    const set = await repo.logSet({ ...data, setIndex, ...(prs.length > 0 ? { isPR: true } : {}) });
    return { set, prs };
  });
}

export function factsLoadType(facts: ExerciseFacts | undefined): LoadType {
  return facts?.loadType ?? "machine";
}
