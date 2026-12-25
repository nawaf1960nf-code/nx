/**
 * حل مرحلة البرنامج: برنامج + رقم أسبوع → وصفة اليوم الفعلية.
 * الترتيب: المجموعات + setsDelta (حد أدنى 1) → إن كانت المرحلة تخفيفًا تُضرب في 0.5.
 * التكرارات: المدى كله يتحرك بـ repsShift (حد أدنى 1). الوقت والمسافة لا يتأثران.
 * RIR: rirTarget للمرحلة يتقدم على RIR البند؛ وفي التخفيف لا يقل عن 4.
 */
import type { Program, ProgramBlock, ProgramDay, ProgramItem, ProgramPhase, Target } from "@/lib/domain/types";
import { DELOAD_LOAD_FACTOR, DELOAD_MIN_RIR, deloadSets } from "./deload";

export interface EffectiveDay extends ProgramDay {
  week: number;
  phaseId: string | null;
  isDeload: boolean;
  /** يُضرب في أوزان اليوم (1 خارج التخفيف). */
  loadFactor: number;
}

/** الأسبوع 1-based. بعد نهاية البرنامج يُعاد من الأسبوع الأول (دورة جديدة). */
export function normalizeWeek(program: Pick<Program, "weeks">, week: number): number {
  const total = Math.max(1, Math.floor(program.weeks));
  const w = Math.max(1, Math.floor(week));
  return ((w - 1) % total) + 1;
}

export function resolvePhase(program: Pick<Program, "weeks" | "phases">, week: number): ProgramPhase | null {
  const w = normalizeWeek(program, week);
  return program.phases.find((p) => w >= p.weekFrom && w <= p.weekTo) ?? null;
}

function shiftTarget(target: Target, shift: number): Target {
  if (target.kind !== "reps" || shift === 0) return target;
  const min = Math.max(1, target.min + shift);
  return { kind: "reps", min, max: Math.max(min, target.max + shift) };
}

function resolveItem(item: ProgramItem, phase: ProgramPhase | null): ProgramItem {
  if (!phase) return item;
  let sets = Math.max(1, item.sets + (phase.setsDelta ?? 0));
  let rir = phase.rirTarget ?? item.rir;
  if (phase.deload) {
    sets = deloadSets(sets);
    rir = Math.max(rir ?? DELOAD_MIN_RIR, DELOAD_MIN_RIR);
  }
  const out: ProgramItem = { ...item, sets, target: shiftTarget(item.target, phase.repsShift ?? 0) };
  if (rir !== undefined) out.rir = rir;
  return out;
}

function resolveBlock(block: ProgramBlock, phase: ProgramPhase | null): ProgramBlock {
  const out: ProgramBlock = { ...block, items: block.items.map((it) => resolveItem(it, phase)) };
  if (phase && block.rounds !== undefined && (block.type === "circuit" || block.type === "interval")) {
    let rounds = Math.max(1, block.rounds + (phase.setsDelta ?? 0));
    if (phase.deload) rounds = deloadSets(rounds);
    out.rounds = rounds;
  }
  return out;
}

export function resolveDay(program: Program, dayId: string, week: number): EffectiveDay | null {
  const day = program.days.find((d) => d.id === dayId);
  if (!day) return null;
  const phase = resolvePhase(program, week);
  return {
    ...day,
    blocks: day.blocks.map((b) => resolveBlock(b, phase)),
    week: normalizeWeek(program, week),
    phaseId: phase?.id ?? null,
    isDeload: phase?.deload === true,
    loadFactor: phase?.deload ? DELOAD_LOAD_FACTOR : 1,
  };
}

/** أسبوع كامل: 7 خانات من السبت، يوم فعلي أو null للراحة. */
export function resolveWeek(program: Program, week: number, order?: (string | null)[]): (EffectiveDay | null)[] {
  return (order ?? program.defaultWeek).map((id) => (id ? resolveDay(program, id, week) : null));
}
