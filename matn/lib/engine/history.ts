/**
 * تجميع السجل حسب «سياق المقارنة».
 * قاعدة: أوزان الأجهزة والكيبل تختلف من جهاز لجهاز ومن نادٍ لنادٍ،
 * فلا نقارن ولا نحسب رقمًا قياسيًا إلا لنفس المستخدم + نفس التمرين + نفس الجهاز/النادي.
 */
import type { LoadType, SetLog } from "@/lib/domain/types";

/** الأنواع التي يعتمد رقمها على الجهاز نفسه. */
export const MACHINE_BOUND_LOAD_TYPES: readonly LoadType[] = ["machine", "cable", "assisted"];

export type ContextSet = Pick<SetLog, "userId" | "exerciseId" | "loadType" | "machineLabel" | "gymId">;

function norm(label: string | null): string {
  return (label ?? "").trim().toLowerCase();
}

export function comparisonKey(set: ContextSet): string {
  const base = `${set.userId}|${set.exerciseId}|${set.loadType}`;
  if (!MACHINE_BOUND_LOAD_TYPES.includes(set.loadType)) return base;
  return `${base}|${set.gymId ?? ""}|${norm(set.machineLabel)}`;
}

export function sameContext(a: ContextSet, b: ContextSet): boolean {
  return comparisonKey(a) === comparisonKey(b);
}

/** مجموعات العمل الحية (غير المحذوفة، غير الإحماء). */
export function workSets<T extends { kind?: SetLog["kind"]; deletedAt?: string | null }>(sets: readonly T[]): T[] {
  return sets.filter((s) => (s.kind ?? "work") === "work" && (s.deletedAt ?? null) === null);
}

export interface SessionGroup {
  sessionId: string;
  /** وقت أول مجموعة في الجلسة. */
  at: string;
  sets: SetLog[];
}

/** جلسات نفس السياق مرتبة من الأقدم للأحدث، ومجموعات كل جلسة بترتيب تنفيذها. */
export function sessionsInContext(history: readonly SetLog[], context: ContextSet): SessionGroup[] {
  const key = comparisonKey(context);
  const bySession = new Map<string, SetLog[]>();
  for (const s of workSets(history)) {
    if (comparisonKey(s) !== key) continue;
    const list = bySession.get(s.sessionId);
    if (list) list.push(s);
    else bySession.set(s.sessionId, [s]);
  }
  const groups: SessionGroup[] = [];
  for (const [sessionId, sets] of bySession) {
    sets.sort((a, b) => a.performedAt.localeCompare(b.performedAt) || a.setIndex - b.setIndex);
    groups.push({ sessionId, at: sets[0].performedAt, sets });
  }
  return groups.sort((a, b) => a.at.localeCompare(b.at));
}

/** مجموعات آخر جلسة قابلة للمقارنة، أو null إذا كانت أول مرة (على هذا الجهاز). */
export function lastComparableSets(
  history: readonly SetLog[],
  context: ContextSet,
  excludeSessionId?: string,
): SetLog[] | null {
  const groups = sessionsInContext(history, context).filter((g) => g.sessionId !== excludeSessionId);
  return groups.length ? groups[groups.length - 1].sets : null;
}
