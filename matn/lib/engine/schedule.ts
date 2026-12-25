/**
 * ترتيب الأسبوع: تحذيرات الجدول + إعادة الترتيب بعد يوم فائت.
 * الأسبوع 7 خانات من السبت (0) إلى الجمعة (6)، معرف يوم أو null للراحة.
 */
import type { MuscleId, ProgramDay } from "@/lib/domain/types";
import type { Reason } from "./types";

export type WeekOrder = (string | null)[];
type DayMeta = Pick<ProgramDay, "id" | "focus" | "heavy">;

export type ScheduleWarningKind = "heavy_legs" | "heavy_back" | "heavy_push" | "same_muscle" | "no_rest_day";

export interface ScheduleWarning {
  kind: ScheduleWarningKind;
  /** خانة اليوم الأول من الزوج (أو -1 لتحذير الأسبوع كله). */
  index: number;
  dayIds: string[];
  muscles: MuscleId[];
  reason: Reason;
}

const HEAVY_KIND: Record<"legs" | "back" | "push", ScheduleWarningKind> = {
  legs: "heavy_legs",
  back: "heavy_back",
  push: "heavy_push",
};

/**
 * يفحص كل يومين متتاليين (ومع wrap: الجمعة ثم سبت الأسبوع التالي):
 *  - يومان ثقيلان على نفس المنطقة (heavy).
 *  - نفس العضلة في focus يومين ورا بعض.
 * ويحذّر إذا الأسبوع كله بلا يوم راحة.
 */
export function scheduleWarnings(days: readonly DayMeta[], week: WeekOrder, opts: { wrap?: boolean } = {}): ScheduleWarning[] {
  const byId = new Map(days.map((d) => [d.id, d]));
  const out: ScheduleWarning[] = [];
  const last = opts.wrap === false ? week.length - 1 : week.length;
  for (let i = 0; i < last; i++) {
    const a = byId.get(week[i] ?? "");
    const b = byId.get(week[(i + 1) % week.length] ?? "");
    if (!a || !b) continue;
    for (const h of ["legs", "back", "push"] as const) {
      if (a.heavy?.includes(h) && b.heavy?.includes(h)) {
        out.push({ kind: HEAVY_KIND[h], index: i, dayIds: [a.id, b.id], muscles: [], reason: { key: `schedule.${HEAVY_KIND[h]}` as Reason["key"], vars: { index: i } } });
      }
    }
    const shared = a.focus.filter((m) => b.focus.includes(m));
    if (shared.length > 0) {
      out.push({ kind: "same_muscle", index: i, dayIds: [a.id, b.id], muscles: shared, reason: { key: "schedule.same_muscle", vars: { muscle: shared[0], count: shared.length, index: i } } });
    }
  }
  if (week.length === 7 && week.every((d) => d !== null)) {
    out.push({ kind: "no_rest_day", index: -1, dayIds: [], muscles: [], reason: { key: "schedule.no_rest_day" } });
  }
  return out;
}

export interface RescheduleInput {
  days: readonly DayMeta[];
  week: WeekOrder;
  /** خانة اليوم الفائت. */
  missedIndex: number;
  /** خانة اليوم الحالي (أول خانة يمكن التمرين فيها). */
  todayIndex: number;
  /** خانات أيام تمّت هذا الأسبوع. */
  doneIndices?: readonly number[];
}

export interface RescheduleResult {
  week: WeekOrder;
  moved: { dayId: string; from: number; to: number }[];
  /** أيام لم يبقَ لها مكان هذا الأسبوع. */
  dropped: string[];
  warnings: ScheduleWarning[];
  reason: Reason;
}

function combinations(slots: number[], k: number): number[][] {
  if (k === 0) return [[]];
  if (slots.length < k) return [];
  const [first, ...rest] = slots;
  return [...combinations(rest, k - 1).map((c) => [first, ...c]), ...combinations(rest, k)];
}

/**
 * يقترح أسبوعًا معاد الترتيب:
 *  - الأيام المتبقية (الفائت + القادمة) تبقى بنفس تسلسلها وتوزَّع على الخانات من اليوم إلى الجمعة.
 *  - نختار التوزيع الأقل تحذيرات، ثم الأقل تحريكًا، ثم الأبكر.
 *  - إذا ما بقي أيام كافية نُسقط اليوم الذي عضلاته مغطاة أكثر في بقية الأسبوع، ولا نحشر يومين في يوم.
 */
export function rescheduleAfterMissed(input: RescheduleInput): RescheduleResult {
  const { days, week, missedIndex, todayIndex } = input;
  const byId = new Map(days.map((d) => [d.id, d]));
  const done = new Set(input.doneIndices ?? []);
  const missedId = week[missedIndex];

  const fixed: WeekOrder = week.map((id, i) => (done.has(i) && i < todayIndex ? id : null));
  let pending: { id: string; from: number }[] = [];
  if (missedId && !done.has(missedIndex)) pending.push({ id: missedId, from: missedIndex });
  for (let i = todayIndex; i < week.length; i++) {
    const id = week[i];
    if (id && !done.has(i) && i !== missedIndex) pending.push({ id, from: i });
  }
  const slots: number[] = [];
  for (let i = todayIndex; i < week.length; i++) slots.push(i);

  const dropped: string[] = [];
  while (pending.length > slots.length) {
    const doneIds = week.filter((_, i) => done.has(i)).filter((id): id is string => id !== null);
    let dropAt = 0;
    let bestCover = -1;
    pending.forEach((p, idx) => {
      const focus = byId.get(p.id)?.focus ?? [];
      const others = [...doneIds, ...pending.filter((_, j) => j !== idx).map((x) => x.id)];
      const otherFocus = new Set(others.flatMap((id) => byId.get(id)?.focus ?? []));
      const cover = focus.length ? focus.filter((m) => otherFocus.has(m)).length / focus.length : 1;
      if (cover > bestCover) {
        bestCover = cover;
        dropAt = idx;
      }
    });
    dropped.push(pending[dropAt].id);
    pending = pending.filter((_, j) => j !== dropAt);
  }

  let best: { week: WeekOrder; warnings: ScheduleWarning[]; moves: number; pos: number } | null = null;
  for (const combo of combinations(slots, pending.length)) {
    const candidate = [...fixed];
    combo.forEach((slot, i) => (candidate[slot] = pending[i].id));
    const warnings = scheduleWarnings(days, candidate);
    const moves = combo.filter((slot, i) => slot !== pending[i].from).length;
    const pos = combo.reduce((a, b) => a + b, 0);
    if (
      !best ||
      warnings.length < best.warnings.length ||
      (warnings.length === best.warnings.length && (moves < best.moves || (moves === best.moves && pos < best.pos)))
    ) {
      best = { week: candidate, warnings, moves, pos };
    }
  }
  const result = best ?? { week: fixed, warnings: scheduleWarnings(days, fixed), moves: 0, pos: 0 };
  const moved = pending
    .map((p) => ({ dayId: p.id, from: p.from, to: result.week.indexOf(p.id) }))
    .filter((m) => m.from !== m.to);

  let reason: Reason;
  if (!missedId) reason = { key: "reschedule.nothing" };
  else if (dropped.length > 0) reason = { key: "reschedule.dropped", vars: { dayId: dropped[0], count: dropped.length } };
  else if (moved.length <= 1) reason = { key: "reschedule.use_rest_day", vars: { dayId: missedId, index: result.week.indexOf(missedId) } };
  else reason = { key: "reschedule.shifted", vars: { dayId: missedId, count: moved.length } };

  return { week: result.week, moved, dropped, warnings: result.warnings, reason };
}
