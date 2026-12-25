"use client";

/**
 * حالة الجلسة التي ليست سجلات تمرين: لقطة الخطة، التبديلات، موضع المستخدم والمؤقتات.
 * تعيش في جدول meta داخل IndexedDB (تصمد أمام إغلاق الصفحة)، والمجموعات نفسها في جدول sets عبر repo.
 * موضع المستخدم وما يكتبه يُحفظ أيضًا في مسودة الجلسة (repo.saveDraft).
 */
import { getDb } from "@/lib/db";
import type { Readiness } from "@/lib/domain/types";
import type { CircuitState } from "./circuit";
import type { ExerciseFacts, PlanAdjust, PlanSourceDay, Swap } from "./plan";
import type { IntervalRun, RestState } from "./timer";

export interface SessionPlan {
  version: 1;
  sessionId: string;
  day: PlanSourceDay;
  /** برنامج المالك أو تمرين من اختيار المستخدم. */
  source: "program" | "adhoc";
  programId: string | null;
  week: number | null;
  adjust: PlanAdjust;
  readiness: Readiness | null;
  swaps: Record<string, Swap>;
  /** أوزان محطات الدائرة التي أدخلها المستخدم (جرام). */
  stationWeights: Record<string, number>;
  /** حقائق التمارين (نوع الحمل، المعدات، العضلات) كما كانت عند البدء. */
  facts: Record<string, ExerciseFacts>;
}

export type WorkoutPhase = "prep" | "work" | "cooldown";

export interface WorkoutUi {
  phase: WorkoutPhase;
  stepIndex: number;
  rest: (RestState & { stepId: string; alerted?: boolean }) | null;
  /** مؤقتات الخطوات بمعرّف الخطوة. */
  intervals: Record<string, IntervalRun>;
  circuits: Record<string, CircuitState>;
  /** مؤقت تمرين الوقت الجاري (بند ← بداية). */
  stopwatch: { itemId: string; startedAt: number } | null;
  /** قيم الخانات غير المحفوظة لكل بند. */
  fields: Record<string, { weight?: number; reps?: number; rir?: number | null; durationSec?: number; distanceM?: number; voiceAt?: number }>;
}

export const INITIAL_UI: WorkoutUi = { phase: "prep", stepIndex: 0, rest: null, intervals: {}, circuits: {}, stopwatch: null, fields: {} };

const planKey = (sessionId: string) => `workout:plan:${sessionId}`;
const uiKey = (sessionId: string) => `workout:ui:${sessionId}`;

export async function savePlan(plan: SessionPlan): Promise<void> {
  await getDb().meta.put({ key: planKey(plan.sessionId), value: plan });
}

export async function loadPlan(sessionId: string): Promise<SessionPlan | null> {
  const row = await getDb().meta.get(planKey(sessionId));
  const value = row?.value as SessionPlan | undefined;
  return value && value.version === 1 && value.day && Array.isArray(value.day.blocks) ? value : null;
}

export async function saveUi(sessionId: string, ui: WorkoutUi): Promise<void> {
  await getDb().meta.put({ key: uiKey(sessionId), value: ui });
}

export async function loadUi(sessionId: string): Promise<WorkoutUi | null> {
  const row = await getDb().meta.get(uiKey(sessionId));
  const value = row?.value as Partial<WorkoutUi> | undefined;
  if (!value || typeof value !== "object") return null;
  return { ...INITIAL_UI, ...value };
}

export async function clearUi(sessionId: string): Promise<void> {
  await getDb().meta.delete(uiKey(sessionId));
}

/* ---------- مقاطع الفيديو: على الجهاز فقط، لا تُرفع أبدًا ---------- */

export interface StoredClip {
  id: string;
  sessionId: string;
  itemId: string;
  createdAt: string;
  mime: string;
  blob: Blob;
}

const clipKey = (sessionId: string, id: string) => `workout:clip:${sessionId}:${id}`;

export async function saveClip(clip: StoredClip): Promise<void> {
  await getDb().meta.put({ key: clipKey(clip.sessionId, clip.id), value: clip });
}

export async function listClips(sessionId: string): Promise<StoredClip[]> {
  const rows = await getDb().meta.where("key").startsWith(`workout:clip:${sessionId}:`).toArray();
  return rows.map((r) => r.value as StoredClip).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function deleteClip(sessionId: string, id: string): Promise<void> {
  await getDb().meta.delete(clipKey(sessionId, id));
}

/** عند إنهاء الجلسة: المقاطع تُمسح (كانت للمراجعة أثناء التمرين فقط). */
export async function deleteSessionClips(sessionId: string): Promise<void> {
  await getDb().meta.where("key").startsWith(`workout:clip:${sessionId}:`).delete();
}

/* ---------- اختيار الجاهزية لليوم (قبل بدء الجلسة) ---------- */

export type ReadinessChoice = "accept" | "keep";

export async function saveReadinessChoice(userId: string, date: string, choice: ReadinessChoice): Promise<void> {
  await getDb().meta.put({ key: `today:readinessChoice:${userId}:${date}`, value: choice });
}

export async function loadReadinessChoice(userId: string, date: string): Promise<ReadinessChoice | null> {
  const row = await getDb().meta.get(`today:readinessChoice:${userId}:${date}`);
  return row?.value === "accept" || row?.value === "keep" ? row.value : null;
}
