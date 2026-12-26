/**
 * الجري في القاعدة المحلية: لا مخزن جديد. الجلسة = WorkoutSession، وكل لفة = SetLog
 * (loadType "distance" مع distanceM و durationSec) بمعرّف تمرين النشاط من المكتبة،
 * فتظهر في السجل والتطور والمزامنة والتصدير مثل أي تمرين.
 * النبض والجهد والمصدر لا حقل لها في SetLog، فتُحفظ في سجل fitnessTests واحد
 * (testId = "cardio_log") مربوط بالجلسة: نوع موجود ويُزامَن كما هو.
 */
import type { Repo } from "@/lib/db";
import type { FitnessTest, ISODate, SetLog, WorkoutSession } from "@/lib/domain/types";
import { ACTIVITY_EXERCISE, activityOfExercise, type CardioActivity, type CardioEntry, type Segment } from "./math";

export const CARDIO_LOG_TEST_ID = "cardio_log";
export const RUN_TEST_ID = "run_3km";

export type ToLocalDate = (at: string) => ISODate;

function numberOrNull(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

/** يبني قائمة الجلسات الهوائية من السجلات: جلسة منتهية كل مجموعاتها الحية لنشاط واحد بمسافة وزمن. */
export function cardioEntries(
  sessions: readonly WorkoutSession[],
  sets: readonly SetLog[],
  tests: readonly FitnessTest[],
  toLocalDate: ToLocalDate,
): CardioEntry[] {
  const bySession = new Map<string, SetLog[]>();
  for (const s of sets) {
    if (s.deletedAt !== null) continue;
    const list = bySession.get(s.sessionId);
    if (list) list.push(s);
    else bySession.set(s.sessionId, [s]);
  }
  const extras = new Map<string, FitnessTest>();
  for (const t of tests) {
    if (t.deletedAt !== null || t.testId !== CARDIO_LOG_TEST_ID) continue;
    const sid = t.details?.sessionId;
    if (typeof sid === "string") extras.set(sid, t);
  }
  const out: CardioEntry[] = [];
  for (const session of sessions) {
    if (session.deletedAt !== null || session.status !== "done") continue;
    const list = bySession.get(session.id);
    if (!list || list.length === 0) continue;
    const activity = activityOfExercise(list[0].exerciseId);
    if (!activity) continue;
    if (!list.every((s) => s.exerciseId === list[0].exerciseId && s.durationSec !== null && s.distanceM !== null && (s.durationSec ?? 0) > 0)) continue;
    const ordered = [...list].sort((a, b) => a.setIndex - b.setIndex);
    const segments: Segment[] = ordered.map((s) => ({ distanceM: s.distanceM ?? 0, durationSec: s.durationSec ?? 0 }));
    const distanceM = segments.reduce((sum, x) => sum + x.distanceM, 0);
    const durationSec = segments.reduce((sum, x) => sum + x.durationSec, 0);
    if (!(distanceM > 0)) continue;
    const extra = extras.get(session.id);
    const source = extra?.details?.source;
    out.push({
      sessionId: session.id,
      activity,
      startedAt: session.startedAt,
      date: toLocalDate(session.startedAt),
      distanceM,
      durationSec,
      segments,
      avgHr: numberOrNull(extra?.details?.avgHr, 30, 240),
      rpe: numberOrNull(extra?.details?.rpe, 1, 10),
      source: source === "manual" || source === "timer" || source === "gps" ? source : null,
      programDay: session.dayId !== null,
    });
  }
  return out.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export interface SaveRunInput {
  userId: string;
  activity: CardioActivity;
  /** عنوان الجلسة كما يظهر في السجل (اسم النشاط بلغة المستخدم). */
  title: string;
  startedAt: string;
  segments: readonly Segment[];
  avgHr: number | null;
  rpe: number | null;
  source: "manual" | "timer" | "gps";
  /** إذا اختار المستخدم احتسابها عن اليوم الهوائي في برنامجه. */
  program?: { programId: string; dayId: string; weekIndex: number; itemId: string | null } | null;
}

/**
 * يحفظ الجلسة ومجموعاتها (وسجل النبض/الجهد إن وُجد) في معاملة واحدة عبر المستودع:
 * كل سجل يدخل الصندوق الصادر معه. لا يلمس أي جلسة تمرين نشطة.
 */
export async function saveRun(repo: Repo, input: SaveRunInput): Promise<{ sessionId: string }> {
  const total = input.segments.reduce((s, x) => s + x.durationSec, 0);
  const startMs = Date.parse(input.startedAt);
  return repo.db.transaction("rw", repo.db.tables, async () => {
    const { session } = await repo.startSession(
      {
        userId: input.userId,
        title: input.title,
        startedAt: input.startedAt,
        programId: input.program?.programId ?? null,
        dayId: input.program?.dayId ?? null,
        weekIndex: input.program?.weekIndex ?? null,
      },
      { onExisting: "parallel" },
    );
    let offset = 0;
    for (let i = 0; i < input.segments.length; i++) {
      const seg = input.segments[i];
      offset += seg.durationSec;
      await repo.logSet({
        sessionId: session.id,
        exerciseId: ACTIVITY_EXERCISE[input.activity],
        itemId: input.program?.itemId ?? null,
        setIndex: i,
        kind: "work",
        loadType: "distance",
        durationSec: seg.durationSec,
        distanceM: seg.distanceM,
        performedAt: new Date(startMs + offset * 1000).toISOString(),
      });
    }
    await repo.finishSession(session.id, { status: "done", endedAt: new Date(startMs + total * 1000).toISOString() });
    if (input.avgHr !== null || input.rpe !== null || input.source !== "manual") {
      const details: Record<string, number | string> = { sessionId: session.id, source: input.source };
      if (input.avgHr !== null) details.avgHr = input.avgHr;
      if (input.rpe !== null) details.rpe = input.rpe;
      await repo.createRecord("fitnessTests", input.userId, {
        testId: CARDIO_LOG_TEST_ID,
        performedAt: input.startedAt,
        value: input.segments.reduce((s, x) => s + x.distanceM, 0),
        unit: "m",
        details,
      });
    }
    return { sessionId: session.id };
  });
}

/** حذف ناعم للجلسة (ومجموعاتها) وسجلها الإضافي. يرجع ما يلزم للتراجع. */
export async function deleteRun(repo: Repo, userId: string, sessionId: string): Promise<{ extraId: string | null }> {
  return repo.db.transaction("rw", repo.db.tables, async () => {
    await repo.softDelete("sessions", sessionId);
    const tests = await repo.listRecords("fitnessTests", userId);
    const extra = tests.find((t) => t.testId === CARDIO_LOG_TEST_ID && t.details?.sessionId === sessionId);
    if (extra) await repo.softDelete("fitnessTests", extra.id);
    return { extraId: extra?.id ?? null };
  });
}

export async function undoDeleteRun(repo: Repo, sessionId: string, extraId: string | null): Promise<void> {
  await repo.db.transaction("rw", repo.db.tables, async () => {
    await repo.undoDelete("sessions", sessionId);
    if (extraId) await repo.undoDelete("fitnessTests", extraId);
  });
}

/** هل حُفظت هذه الجلسة كنتيجة اختبار 3 كم من قبل؟ */
export function savedAsTest(tests: readonly FitnessTest[], sessionId: string): FitnessTest | null {
  return tests.find((t) => t.deletedAt === null && t.testId === RUN_TEST_ID && t.details?.sessionId === sessionId) ?? null;
}

/** يحفظ زمن الجري كنتيجة اختبار 3 كم (نفس سجل الاختبارات في قسم التطور). */
export async function saveRunAsTest(repo: Repo, userId: string, entry: CardioEntry, seconds: number): Promise<FitnessTest> {
  return repo.createRecord("fitnessTests", userId, {
    testId: RUN_TEST_ID,
    performedAt: entry.startedAt,
    value: seconds,
    unit: "sec",
    details: { sessionId: entry.sessionId, distanceM: Math.round(entry.distanceM) },
  });
}
