// تحميل بيانات المكتبة: الفهرس الخفيف مرة واحدة، والتفاصيل حسب العضلة عند الحاجة.
import type { EquipmentId, Exercise, MuscleId } from "@/lib/domain/types";
import { DETAIL_CHUNKS } from "./chunks.generated";
import { createLibrary, type ExerciseLibrary } from "./library";
import type { ExerciseDetail, ExerciseDetailChunk, ExerciseFilters, ExerciseIndexEntry, OwnerProgramLink } from "./types";

interface SourceIds {
  rule: string;
  bySourceId: Record<string, string>;
  redirects: Record<string, string>;
}

let libraryPromise: Promise<ExerciseLibrary> | undefined;
let sourceIdsPromise: Promise<SourceIds> | undefined;
let ownerMapPromise: Promise<Record<string, OwnerProgramLink>> | undefined;
const chunkCache = new Map<string, Promise<ExerciseDetailChunk>>();

/** المكتبة كاملة (فهرس خفيف). تُحمَّل مرة واحدة ثم تُعاد من الذاكرة. */
export function loadExerciseLibrary(): Promise<ExerciseLibrary> {
  libraryPromise ??= import("@/data/exercises/index.json").then((m) =>
    createLibrary(m.default as unknown as ExerciseIndexEntry[]),
  );
  return libraryPromise;
}

export async function loadExerciseIndex(): Promise<readonly ExerciseIndexEntry[]> {
  return (await loadExerciseLibrary()).all();
}

function loadSourceIds(): Promise<SourceIds> {
  sourceIdsPromise ??= import("@/data/exercises/source-ids.json").then((m) => m.default as unknown as SourceIds);
  return sourceIdsPromise;
}

function loadChunk(key: string): Promise<ExerciseDetailChunk> {
  let cached = chunkCache.get(key);
  if (!cached) {
    const loader = DETAIL_CHUNKS[key];
    cached = loader ? loader().then((m) => m.default as ExerciseDetailChunk) : Promise.resolve({});
    chunkCache.set(key, cached);
  }
  return cached;
}

/**
 * يحوّل أي معرف معروف إلى المعرف الحالي: المعرف نفسه، أو معرف قديم استُبدل بمعرف برنامج المالك
 * (مثل farmers-walk ← farmer-s-carry)، أو معرف المصدر (Farmers_Walk).
 */
export async function resolveExerciseId(id: string): Promise<string | undefined> {
  const lib = await loadExerciseLibrary();
  if (lib.has(id)) return id;
  const ids = await loadSourceIds();
  const target = ids.redirects[id] ?? ids.bySourceId[id];
  return target && lib.has(target) ? target : undefined;
}

/** مدخل الفهرس فقط (بلا خطوات). */
export async function getExerciseEntry(id: string): Promise<ExerciseIndexEntry | undefined> {
  const resolved = await resolveExerciseId(id);
  return resolved ? (await loadExerciseLibrary()).get(resolved) : undefined;
}

/** التمرين كاملًا بشكل Exercise مع الخطوات والأخطاء والتنفس. */
export async function getExercise(id: string): Promise<Exercise | undefined> {
  const entry = await getExerciseEntry(id);
  if (!entry) return undefined;
  const chunk = await loadChunk(entry.primary[0]);
  const detail: ExerciseDetail = chunk[entry.id] ?? {};
  const base: Partial<ExerciseIndexEntry> = { ...entry };
  delete base.mechanic;
  delete base.sourceId;
  return { ...(base as Omit<ExerciseIndexEntry, "mechanic" | "sourceId">), ...detail };
}

export async function searchExercises(query: string, filters?: ExerciseFilters): Promise<ExerciseIndexEntry[]> {
  return (await loadExerciseLibrary()).search(query, filters);
}

export async function alternativesFor(
  id: string,
  availableEquipment?: readonly EquipmentId[],
  limit?: number,
): Promise<ExerciseIndexEntry[]> {
  const resolved = await resolveExerciseId(id);
  return resolved ? (await loadExerciseLibrary()).alternativesFor(resolved, availableEquipment, limit) : [];
}

export async function byMuscles(muscles: readonly MuscleId[], filters?: ExerciseFilters): Promise<ExerciseIndexEntry[]> {
  return (await loadExerciseLibrary()).byMuscles(muscles, filters);
}

/** ربط تمارين برنامج المالك ببدائلها وخيار البار (من data/exercises/owner-program-map.json). */
export function loadOwnerProgramMap(): Promise<Record<string, OwnerProgramLink>> {
  ownerMapPromise ??= import("@/data/exercises/owner-program-map.json").then(
    (m) => m.default as Record<string, OwnerProgramLink>,
  );
  return ownerMapPromise;
}
