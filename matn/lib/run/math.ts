/**
 * حساب الجري/المشي/الدراجة/التجديف: وتيرة، سرعة، أفضل الأزمنة، مجموع الأسبوع.
 * دوال صافية؛ كل معادلة لها اختبار بأرقام محسوبة يدويًا (tests/unit/run-math.test.ts).
 */
import type { ISODate, Unit } from "@/lib/domain/types";

export const METERS_PER_KM = 1000;
export const METERS_PER_MILE = 1609.344;

export type DistanceUnit = "km" | "mi";

/** وحدة المسافة تتبع إعداد الوحدة: كجم ← كم، رطل ← ميل. */
export function distanceUnitFor(unit: Unit): DistanceUnit {
  return unit === "lb" ? "mi" : "km";
}

export function metersPerUnit(unit: DistanceUnit): number {
  return unit === "mi" ? METERS_PER_MILE : METERS_PER_KM;
}

/** مسافة مكتوبة بوحدة العرض ← أمتار صحيحة. */
export function toMeters(value: number, unit: DistanceUnit): number {
  return Math.round(value * metersPerUnit(unit));
}

export function fromMeters(meters: number, unit: DistanceUnit): number {
  return meters / metersPerUnit(unit);
}

/** الوتيرة بالثواني لكل وحدة مسافة (كم أو ميل). null إذا المسافة أو الزمن صفر. */
export function paceSecPerUnit(distanceM: number, durationSec: number, unit: DistanceUnit = "km"): number | null {
  if (!(distanceM > 0) || !(durationSec > 0)) return null;
  return durationSec / fromMeters(distanceM, unit);
}

/** السرعة بوحدة مسافة في الساعة (كم/س أو ميل/س). */
export function speedPerHour(distanceM: number, durationSec: number, unit: DistanceUnit = "km"): number | null {
  if (!(distanceM > 0) || !(durationSec > 0)) return null;
  return fromMeters(distanceM, unit) / (durationSec / 3600);
}

/** 330 ← "5:30". الوتيرة تُقرَّب لأقرب ثانية. */
export function formatPace(secPerUnit: number): string {
  const s = Math.round(secPerUnit);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export type CardioActivity = "run" | "walk" | "bike" | "row";
export const CARDIO_ACTIVITIES: readonly CardioActivity[] = ["run", "walk", "bike", "row"];

/** معرّف التمرين في المكتبة لكل نشاط: السجل يُحفظ كمجموعات عادية بهذا المعرّف. */
export const ACTIVITY_EXERCISE: Record<CardioActivity, string> = {
  run: "running-outdoor",
  walk: "walking-outdoor",
  bike: "bicycling",
  row: "rower",
};

export function activityOfExercise(exerciseId: string): CardioActivity | null {
  for (const a of CARDIO_ACTIVITIES) if (ACTIVITY_EXERCISE[a] === exerciseId) return a;
  return null;
}

/** لفة أو جزء من جلسة: مسافة وزمن حقيقيان. */
export interface Segment {
  distanceM: number;
  durationSec: number;
}

/** جلسة هوائية مشتقة من السجلات الحقيقية (جلسة + مجموعاتها). */
export interface CardioEntry {
  sessionId: string;
  activity: CardioActivity;
  startedAt: string;
  date: ISODate;
  distanceM: number;
  durationSec: number;
  segments: Segment[];
  avgHr: number | null;
  rpe: number | null;
  source: "manual" | "timer" | "gps" | null;
  programDay: boolean;
}

export const PB_DISTANCES_M = [1000, 3000, 5000, 10000] as const;
export type PbDistance = (typeof PB_DISTANCES_M)[number];

/** سماحية تسجيل زمن مسافة: الجري لمسافة المعيار أو أزيد بقليل (حتى 2%). أقل منها لا يُحسب. */
export const PB_TOLERANCE = 0.02;

/**
 * أفضل زمن حقيقي لمسافة داخل جلسة واحدة: إما الجلسة كلها، أو لفات متتالية مجموع مسافتها
 * داخل [d, d × 1.02]. لا تقدير من متوسط الوتيرة: الزمن المعروض زمن قيس فعلًا.
 */
export function bestTimeForDistance(entry: Pick<CardioEntry, "distanceM" | "durationSec" | "segments">, targetM: number): number | null {
  const max = targetM * (1 + PB_TOLERANCE);
  let best: number | null = null;
  const consider = (dist: number, dur: number) => {
    if (dist >= targetM && dist <= max && dur > 0 && (best === null || dur < best)) best = dur;
  };
  consider(entry.distanceM, entry.durationSec);
  const segs = entry.segments;
  for (let i = 0; i < segs.length; i++) {
    let dist = 0;
    let dur = 0;
    for (let j = i; j < segs.length; j++) {
      dist += segs[j].distanceM;
      dur += segs[j].durationSec;
      if (dist > max) break;
      consider(dist, dur);
    }
  }
  return best;
}

export interface PersonalBest {
  distanceM: PbDistance;
  durationSec: number;
  sessionId: string;
  date: ISODate;
}

/** أفضل زمن لكل مسافة معيارية من جلسات الجري فقط. عند التعادل يبقى الأقدم. */
export function personalBests(entries: readonly CardioEntry[], activity: CardioActivity = "run"): Partial<Record<PbDistance, PersonalBest>> {
  const out: Partial<Record<PbDistance, PersonalBest>> = {};
  const ordered = entries.filter((e) => e.activity === activity).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  for (const e of ordered) {
    for (const d of PB_DISTANCES_M) {
      const time = bestTimeForDistance(e, d);
      if (time === null) continue;
      const cur = out[d];
      if (!cur || time < cur.durationSec) out[d] = { distanceM: d, durationSec: time, sessionId: e.sessionId, date: e.date };
    }
  }
  return out;
}

/** هل هذه الجلسة كسرت رقمًا كان موجودًا قبلها (أو سجّلت أول رقم)؟ ترجع المسافات. */
export function newBestsIn(entries: readonly CardioEntry[], sessionId: string): PbDistance[] {
  const entry = entries.find((e) => e.sessionId === sessionId);
  if (!entry) return [];
  const before = personalBests(entries.filter((e) => e.sessionId !== sessionId && e.startedAt < entry.startedAt), entry.activity);
  const out: PbDistance[] = [];
  for (const d of PB_DISTANCES_M) {
    const time = bestTimeForDistance(entry, d);
    if (time === null) continue;
    const prev = before[d];
    if (!prev || time < prev.durationSec) out.push(d);
  }
  return out;
}

/** يوم بداية الأسبوع (السبت) لتاريخ محلي. */
export function weekStart(date: ISODate): ISODate {
  const [y, m, d] = date.split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d));
  const back = (at.getUTCDay() + 1) % 7; // السبت = 6 ← 0
  at.setUTCDate(at.getUTCDate() - back);
  return at.toISOString().slice(0, 10);
}

export interface WeekTotal {
  weekStart: ISODate;
  distanceM: number;
  durationSec: number;
  count: number;
}

/** مجموع كل أسبوع (من السبت) لآخر `weeks` أسابيع حتى أسبوع `today`، الأقدم أولًا. أسابيع بلا نشاط = صفر. */
export function weeklyTotals(entries: readonly CardioEntry[], today: ISODate, weeks = 8, activity?: CardioActivity): WeekTotal[] {
  const current = weekStart(today);
  const starts: ISODate[] = [];
  const [y, m, d] = current.split("-").map(Number);
  for (let i = weeks - 1; i >= 0; i--) {
    const at = new Date(Date.UTC(y, m - 1, d - i * 7));
    starts.push(at.toISOString().slice(0, 10));
  }
  const map = new Map<ISODate, WeekTotal>(starts.map((s) => [s, { weekStart: s, distanceM: 0, durationSec: 0, count: 0 }]));
  for (const e of entries) {
    if (activity && e.activity !== activity) continue;
    const row = map.get(weekStart(e.date));
    if (!row) continue;
    row.distanceM += e.distanceM;
    row.durationSec += e.durationSec;
    row.count += 1;
  }
  return starts.map((s) => map.get(s) as WeekTotal);
}

/** اختبار جري 3 كم: يُقبل زمن جلسة جري مسافتها 3000–3060 م كما هو (بلا تعديل نسبي). */
export const RUN_TEST_M = 3000;
export function runTestSeconds(entry: Pick<CardioEntry, "activity" | "distanceM" | "durationSec" | "segments">): number | null {
  if (entry.activity !== "run") return null;
  const t = bestTimeForDistance(entry, RUN_TEST_M);
  return t === null ? null : Math.round(t);
}

export interface RunInputError {
  field: "distance" | "duration" | "hr" | "rpe";
}

/** حدود الإدخال المعقولة: مسافة حتى 500 كم، زمن حتى 48 ساعة، نبض 30–240، جهد 1–10. */
export function validateRun(input: { distanceM: number | null; durationSec: number | null; avgHr: number | null; rpe: number | null }): RunInputError[] {
  const errors: RunInputError[] = [];
  if (input.distanceM === null || !Number.isFinite(input.distanceM) || input.distanceM <= 0 || input.distanceM > 500_000) errors.push({ field: "distance" });
  if (input.durationSec === null || !Number.isInteger(input.durationSec) || input.durationSec <= 0 || input.durationSec > 48 * 3600) errors.push({ field: "duration" });
  if (input.avgHr !== null && !(Number.isInteger(input.avgHr) && input.avgHr >= 30 && input.avgHr <= 240)) errors.push({ field: "hr" });
  if (input.rpe !== null && !(Number.isInteger(input.rpe) && input.rpe >= 1 && input.rpe <= 10)) errors.push({ field: "rpe" });
  return errors;
}
