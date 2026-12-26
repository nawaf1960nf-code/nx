/**
 * مؤقت الجري الحي: الحالة كلها طوابع زمنية (لا عدّاد في الذاكرة)، فقفل الجوال أو إعادة التحميل
 * لا يغيّر الزمن. دوال صافية.
 */

export interface LiveLap {
  durationMs: number;
  /** مسافة اللفة بالمتر إن عُرفت (GPS أو طول لفة ثابت)، وإلا null. */
  distanceM: number | null;
}

export interface LiveRun {
  startedAt: number;
  /** وقت بداية الجزء الجاري، أو null أثناء التوقف المؤقت. */
  runningSince: number | null;
  /** الزمن المتراكم قبل الجزء الجاري. */
  accumulatedMs: number;
  laps: LiveLap[];
  /** الزمن عند آخر لفة. */
  lapStartMs: number;
  /** مسافة GPS عند آخر لفة. */
  lapStartDistanceM: number;
}

export function startRun(nowMs: number): LiveRun {
  return { startedAt: nowMs, runningSince: nowMs, accumulatedMs: 0, laps: [], lapStartMs: 0, lapStartDistanceM: 0 };
}

export function elapsedMs(run: LiveRun, nowMs: number): number {
  return run.accumulatedMs + (run.runningSince === null ? 0 : Math.max(0, nowMs - run.runningSince));
}

export function isPaused(run: LiveRun): boolean {
  return run.runningSince === null;
}

export function pauseRun(run: LiveRun, nowMs: number): LiveRun {
  if (run.runningSince === null) return run;
  return { ...run, accumulatedMs: elapsedMs(run, nowMs), runningSince: null };
}

export function resumeRun(run: LiveRun, nowMs: number): LiveRun {
  if (run.runningSince !== null) return run;
  return { ...run, runningSince: nowMs };
}

/**
 * لفة جديدة. `distanceM` مسافة اللفة: طول اللفة الثابت، أو (مسافة GPS الآن − عند اللفة السابقة)، أو null.
 * لفة أقصر من ثانية تُهمل (ضغطة مزدوجة).
 */
export function lapRun(run: LiveRun, nowMs: number, lap: { fixedM?: number | null; gpsTotalM?: number | null } = {}): LiveRun {
  const total = elapsedMs(run, nowMs);
  const durationMs = total - run.lapStartMs;
  if (durationMs < 1000) return run;
  const gps = lap.gpsTotalM ?? null;
  const distanceM = lap.fixedM != null ? lap.fixedM : gps !== null ? Math.max(0, gps - run.lapStartDistanceM) : null;
  return { ...run, laps: [...run.laps, { durationMs, distanceM }], lapStartMs: total, lapStartDistanceM: gps ?? run.lapStartDistanceM };
}

export interface FinishedRun {
  durationSec: number;
  /** الأجزاء بالترتيب: اللفات ثم ما بعد آخر لفة. المسافة null إذا لم تُعرف. */
  segments: { durationSec: number; distanceM: number | null }[];
}

/**
 * ينهي الجلسة: الأزمنة تُقرَّب لثوانٍ بحيث مجموع الأجزاء = الزمن الكلي المقرَّب بالضبط
 * (الباقي يذهب لآخر جزء)، فلا يختلف مجموع اللفات عن الزمن المعروض.
 */
export function finishRun(run: LiveRun, nowMs: number, tail: { gpsTotalM?: number | null } = {}): FinishedRun {
  const total = elapsedMs(run, nowMs);
  const durationSec = Math.max(1, Math.round(total / 1000));
  const raw = [...run.laps];
  const tailMs = total - run.lapStartMs;
  const gps = tail.gpsTotalM ?? null;
  if (tailMs >= 1000 || raw.length === 0) raw.push({ durationMs: tailMs, distanceM: gps !== null ? Math.max(0, gps - run.lapStartDistanceM) : null });
  let used = 0;
  const segments = raw.map((lap, i) => {
    const sec = i === raw.length - 1 ? Math.max(1, durationSec - used) : Math.max(1, Math.round(lap.durationMs / 1000));
    used += sec;
    return { durationSec: sec, distanceM: lap.distanceM === null ? null : Math.round(lap.distanceM) };
  });
  const sum = segments.reduce((s, x) => s + x.durationSec, 0);
  return { durationSec: sum, segments };
}
