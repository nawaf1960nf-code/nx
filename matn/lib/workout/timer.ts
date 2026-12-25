/**
 * حساب المؤقتات من طابع البداية المحفوظ (لا عدّاد في الذاكرة):
 * قفل الجوال أو إعادة التحميل لا يغيّر الباقي. كل الدوال صافية.
 */

export interface RestState {
  /** ms منذ 1970. */
  startedAt: number;
  durationSec: number;
}

export function remainingMs(rest: RestState, nowMs: number): number {
  // ساعة الجهاز رجعت للخلف: الباقي لا يتجاوز مدة الراحة نفسها.
  return Math.min(rest.durationSec * 1000, Math.max(0, rest.startedAt + rest.durationSec * 1000 - nowMs));
}

export function remainingSec(rest: RestState, nowMs: number): number {
  return Math.ceil(remainingMs(rest, nowMs) / 1000);
}

export function isRestOver(rest: RestState, nowMs: number): boolean {
  return remainingMs(rest, nowMs) <= 0;
}

export function restProgress(rest: RestState, nowMs: number): number {
  if (rest.durationSec <= 0) return 1;
  return Math.min(1, Math.max(0, (nowMs - rest.startedAt) / (rest.durationSec * 1000)));
}

/** +30 ث: يمدد المدة؛ إن كانت الراحة انتهت تبدأ 30 ث من الآن. */
export function extendRest(rest: RestState, addSec: number, nowMs: number): RestState {
  if (isRestOver(rest, nowMs)) return { startedAt: nowMs, durationSec: addSec };
  return { ...rest, durationSec: rest.durationSec + addSec };
}

export function elapsedSec(startedAt: number, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - startedAt) / 1000));
}

/** 75 ← "1:15"، 3725 ← "1:02:05". */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(sec)}` : `${m}:${two(sec)}`;
}

/* ---------- مؤقت الفترات (عمل/راحة × جولات) ---------- */

export interface IntervalSpec {
  workSec: number;
  restSec: number;
  rounds: number;
  /** عدّ تنازلي قبل أول جولة. */
  leadSec?: number;
}

export interface IntervalRun {
  startedAt: number;
  /** جولات أُنجزت قبل هذا التشغيل (استئناف بعد إيقاف). */
  roundsBefore: number;
}

export type IntervalPhase = "lead" | "work" | "rest" | "done";

export interface IntervalSnapshot {
  phase: IntervalPhase;
  /** رقم الجولة الحالية 1..rounds (في الراحة: الجولة التي انتهت للتو). */
  round: number;
  /** الباقي في المرحلة الحالية بالمللي ثانية. */
  remainingMs: number;
  /** جولات اكتمل عملها حتى الآن (تشمل ما قبل هذا التشغيل). */
  completedRounds: number;
  /** عدد تبديلات المرحلة منذ البداية (لإطلاق الصفارة عند كل تبديل). */
  switches: number;
}

/**
 * حالة مؤقت الفترات في لحظة معيّنة. لا راحة بعد آخر جولة.
 * التسلسل: [تمهيد] عمل ← راحة ← عمل ← ... ← عمل ← انتهى.
 */
export function intervalAt(spec: IntervalSpec, run: IntervalRun, nowMs: number): IntervalSnapshot {
  const lead = (spec.leadSec ?? 0) * 1000;
  const work = spec.workSec * 1000;
  const rest = spec.restSec * 1000;
  const left = Math.max(0, spec.rounds - run.roundsBefore);
  const t = nowMs - run.startedAt;
  if (left === 0) return { phase: "done", round: spec.rounds, remainingMs: 0, completedRounds: spec.rounds, switches: 0 };
  if (t < lead) return { phase: "lead", round: run.roundsBefore + 1, remainingMs: lead - Math.max(0, t), completedRounds: run.roundsBefore, switches: 0 };
  const total = left * work + (left - 1) * rest;
  const e = t - lead;
  if (e >= total) return { phase: "done", round: spec.rounds, remainingMs: 0, completedRounds: spec.rounds, switches: 2 * left };
  const cycle = work + rest;
  const k = Math.floor(e / cycle);
  const within = e - k * cycle;
  if (within < work) {
    return { phase: "work", round: run.roundsBefore + k + 1, remainingMs: work - within, completedRounds: run.roundsBefore + k, switches: 2 * k + 1 };
  }
  return { phase: "rest", round: run.roundsBefore + k + 1, remainingMs: cycle - within, completedRounds: run.roundsBefore + k + 1, switches: 2 * k + 2 };
}

/** المدة الكلية لتشغيل كامل بالثواني (بدون التمهيد). */
export function intervalTotalSec(spec: IntervalSpec): number {
  return spec.rounds * spec.workSec + Math.max(0, spec.rounds - 1) * spec.restSec;
}
