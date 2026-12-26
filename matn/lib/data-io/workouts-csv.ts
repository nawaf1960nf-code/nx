/** تصدير التمارين كجدول: صف لكل مجموعة. الأوزان بوحدة المستخدم مع عمود الوحدة والجرامات الدقيقة. */
import type { SetLog, Unit, WorkoutSession } from "@/lib/domain/types";
import { fromGrams } from "@/lib/units";
import { toCsv, type CsvCell } from "./csv";

export const WORKOUT_CSV_COLUMNS = ["date", "time", "session", "exercise", "exerciseId", "set", "kind", "weight", "unit", "reps", "rir", "durationSec", "distanceM", "weightGrams"] as const;
export type WorkoutCsvColumn = (typeof WORKOUT_CSV_COLUMNS)[number];

export interface WorkoutCsvInput {
  sessions: readonly WorkoutSession[];
  sets: readonly SetLog[];
  unit: Unit;
  /** عناوين الأعمدة بلغة المستخدم. */
  headers: Record<WorkoutCsvColumn, string>;
  exerciseName: (id: string) => string;
  kindLabel: (kind: SetLog["kind"]) => string;
  /** وقت ISO ← [تاريخ محلي، وقت محلي HH:MM]. */
  localParts: (at: string) => [string, string];
}

function round(value: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function workoutRows(input: WorkoutCsvInput): CsvCell[][] {
  const sessions = new Map(input.sessions.filter((s) => s.deletedAt === null).map((s) => [s.id, s]));
  const live = input.sets
    .filter((s) => s.deletedAt === null && sessions.has(s.sessionId))
    .sort((a, b) => a.performedAt.localeCompare(b.performedAt) || a.setIndex - b.setIndex);
  const rows: CsvCell[][] = [WORKOUT_CSV_COLUMNS.map((c) => input.headers[c])];
  for (const s of live) {
    const [date, time] = input.localParts(s.performedAt);
    rows.push([
      date,
      time,
      sessions.get(s.sessionId)?.title ?? "",
      input.exerciseName(s.exerciseId),
      s.exerciseId,
      s.setIndex + 1,
      input.kindLabel(s.kind),
      s.weightG === null ? null : round(fromGrams(s.weightG, input.unit), 2),
      s.weightG === null ? null : input.unit,
      s.reps,
      s.rir,
      s.durationSec,
      s.distanceM,
      s.weightG,
    ]);
  }
  return rows;
}

export function workoutsCsv(input: WorkoutCsvInput): string {
  return toCsv(workoutRows(input));
}
