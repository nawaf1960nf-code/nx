/**
 * خطة الجلسة: يوم محلول (من lib/programs) ← خطوات شاشة التمرين.
 * كل الدوال صافية. الخطة تُحفظ كلقطة مع الجلسة حتى لا تتغير وسط التمرين
 * (تبديل تمرين أو تعديل الجاهزية يخص هذه الجلسة فقط).
 */
import type {
  EquipmentId,
  Localized,
  LoadType,
  MuscleId,
  ProgramAlternative,
  ProgramBlock,
  ProgramDay,
  ProgramItem,
  ProgramItemKind,
  ProgramMobilityItem,
  ProgramVariant,
  Target,
} from "@/lib/domain/types";
import { adjustedSets, isWeighted, type ReadinessAdjustment } from "@/lib/engine";

/** ما نحتاجه من مدخل المكتبة لتسجيل التمرين. */
export interface ExerciseFacts {
  id: string;
  name: Localized;
  loadType: LoadType;
  equipment: readonly EquipmentId[];
  primary: readonly MuscleId[];
  secondary: readonly MuscleId[];
  unilateral?: boolean;
  images?: readonly string[];
}

export type ExerciseLookup = (id: string) => ExerciseFacts | undefined;

/** تبديل يخص هذه الجلسة فقط: البند ← تمرين آخر. */
export interface Swap {
  exerciseId: string;
  name: Localized;
  cue?: Localized;
  /** بديل = «الجهاز مشغول»، variant = خيار البار. */
  via: "alternative" | "variant" | "library";
}

export interface PlanAdjust {
  setsDelta: number;
  rirDelta: number;
  loadFactor: number;
}

export const NO_ADJUST: PlanAdjust = { setsDelta: 0, rirDelta: 0, loadFactor: 1 };

export function adjustFromReadiness(adj: Pick<ReadinessAdjustment, "setsDelta" | "rirDelta" | "loadFactor">): PlanAdjust {
  return { setsDelta: adj.setsDelta, rirDelta: adj.rirDelta, loadFactor: adj.loadFactor };
}

/** يوم محلول بأي من الشكلين (lib/programs أو يوم من اختيار المستخدم). الحقول الإضافية اختيارية. */
export interface PlanSourceItem extends ProgramItem {
  rirRange?: { min: number; max: number };
  noFailure?: boolean;
  lastSetNearFailure?: boolean;
  availableVariants?: ProgramVariant[];
  baseSets?: number;
}
export interface PlanSourceBlock extends Omit<ProgramBlock, "items"> {
  items: PlanSourceItem[];
  roundsAlternative?: number;
  effort?: { rpe?: number; light?: boolean };
  focusTime?: boolean;
}
export interface PlanSourceDay extends Omit<ProgramDay, "blocks"> {
  blocks: PlanSourceBlock[];
  week?: number;
}

export interface PlanItem {
  /** معرّف بند البرنامج (ثابت حتى بعد التبديل). */
  id: string;
  blockId: string;
  /** التمرين المنفَّذ فعلًا (بعد التبديل). */
  exerciseId: string;
  originalExerciseId: string;
  swapped: boolean;
  name: Localized;
  cue?: Localized;
  note?: Localized;
  kind?: ProgramItemKind;
  kindLabel?: Localized;
  sets: number;
  /** المجموعات قبل تعديل الجاهزية. */
  plannedSets: number;
  target: Target;
  restSec: number;
  restRangeSec?: { min: number; max: number };
  rir?: number;
  rirRange?: { min: number; max: number };
  noFailure: boolean;
  lastSetNearFailure: boolean;
  warmupSets: boolean;
  primaryMuscles: MuscleId[];
  secondaryMuscles: MuscleId[];
  alternatives: ProgramAlternative[];
  alternativeIds: string[];
  variants: ProgramVariant[];
  setUnit: "sets" | "rounds" | "times";
}

export type StepKind = "straight" | "superset" | "circuit" | "interval";

export interface PlanStep {
  id: string;
  kind: StepKind;
  blockId: string;
  sectionName?: Localized;
  sectionNote?: Localized;
  items: PlanItem[];
  /** جولات السوبر ست/الدائرة/الفترات. */
  rounds: number;
  roundsAlternative?: number;
  workSec?: number;
  /** راحة الفترات، أو الراحة بعد زوج السوبر ست. */
  restSec: number;
  restBetweenRoundsSec?: number;
  restBetweenRoundsRangeSec?: { min: number; max: number };
  recordTotalTime: boolean;
  effort?: { rpe?: number; light?: boolean };
  focusTime: boolean;
  note?: Localized;
}

function planItem(item: PlanSourceItem, blockId: string, swap: Swap | undefined, adjust: PlanAdjust, adjustable: boolean, lookup: ExerciseLookup): PlanItem {
  const exerciseId = swap?.exerciseId ?? item.exerciseId;
  const facts = lookup(exerciseId);
  const original = lookup(item.exerciseId);
  const sets = adjustable && (item.setUnit ?? "sets") === "sets" ? adjustedSets(item.sets, adjust) : item.sets;
  const rir = item.rir !== undefined ? item.rir + (adjustable ? adjust.rirDelta : 0) : undefined;
  const rirRange = item.rirRange && adjustable && adjust.rirDelta ? { min: item.rirRange.min + adjust.rirDelta, max: item.rirRange.max + adjust.rirDelta } : item.rirRange;
  const out: PlanItem = {
    id: item.id,
    blockId,
    exerciseId,
    originalExerciseId: item.exerciseId,
    swapped: swap !== undefined,
    name: swap?.name ?? item.name ?? original?.name ?? { ar: item.exerciseId, en: item.exerciseId },
    sets,
    plannedSets: item.sets,
    target: swap ? targetForSwap(item.target, facts) : item.target,
    restSec: item.restSec,
    noFailure: item.noFailure === true,
    lastSetNearFailure: item.lastSetNearFailure === true,
    warmupSets: item.warmupSets === true,
    primaryMuscles: swap ? [...(facts?.primary ?? item.primaryMuscles ?? [])] : [...(item.primaryMuscles ?? original?.primary ?? [])],
    secondaryMuscles: swap ? [...(facts?.secondary ?? item.secondaryMuscles ?? [])] : [...(item.secondaryMuscles ?? original?.secondary ?? [])],
    alternatives: item.alternatives ?? [],
    alternativeIds: item.alternativeIds ?? [],
    variants: item.availableVariants ?? [],
    setUnit: item.setUnit ?? "sets",
  };
  const cue = swap ? swap.cue : item.cue;
  if (cue) out.cue = cue;
  if (item.note) out.note = item.note;
  if (item.kind) out.kind = item.kind;
  if (item.kindLabel) out.kindLabel = item.kindLabel;
  if (item.restRangeSec) out.restRangeSec = item.restRangeSec;
  if (rir !== undefined) out.rir = rir;
  if (rirRange) out.rirRange = rirRange;
  return out;
}

/** هدف التمرين البديل: تمرين بالوقت/المسافة يحتاج هدفًا من نوعه، وغيره يحتفظ بهدف البند. */
export function targetForSwap(previous: Target, next: ExerciseFacts | undefined): Target {
  if (!next) return previous;
  if (next.loadType === "time" && previous.kind === "reps") return { kind: "time", seconds: 30 };
  if (next.loadType === "distance" && previous.kind === "reps") return { kind: "distance", meters: 20 };
  if (next.loadType !== "time" && next.loadType !== "distance" && previous.kind !== "reps" && previous.kind !== "amrap") {
    // من وقت/مسافة إلى تمرين بتكرارات: مدى عام آمن.
    return isWeighted(next.loadType) || next.loadType === "bodyweight" || next.loadType === "band" ? { kind: "reps", min: 10, max: 15 } : previous;
  }
  return previous;
}

/**
 * يبني خطوات الشاشة: كل تمرين عادي خطوة، والسوبر ست خطوة بتمرينين، والدائرة خطوة،
 * والفترات الموقوتة خطوة. فترات بلا زمن عمل (حمل 40 متر × 3) تُسجَّل كمجموعات عادية براحتها.
 */
export function buildSteps(day: PlanSourceDay, opts: { swaps?: Record<string, Swap>; adjust?: PlanAdjust; lookup: ExerciseLookup }): PlanStep[] {
  const swaps = opts.swaps ?? {};
  const adjust = opts.adjust ?? NO_ADJUST;
  const sectionOf = new Map<string, { name: Localized; note?: Localized }>();
  for (const section of day.sections ?? []) for (const id of section.blockIds) sectionOf.set(id, { name: section.name, note: section.note });

  const steps: PlanStep[] = [];
  for (const block of day.blocks) {
    const section = sectionOf.get(block.id);
    const common = {
      blockId: block.id,
      ...(section ? { sectionName: section.name } : {}),
      ...(section?.note ? { sectionNote: section.note } : {}),
      ...(block.note ? { note: block.note } : {}),
      ...(block.effort ? { effort: block.effort } : {}),
      ...(block.roundsAlternative !== undefined ? { roundsAlternative: block.roundsAlternative } : {}),
      focusTime: block.focusTime === true,
    };
    const timedInterval = block.type === "interval" && block.workSec !== undefined && block.workSec > 0;
    if (block.type === "circuit" || timedInterval || block.type === "superset") {
      const adjustable = block.type === "superset";
      const items = block.items.map((it) => planItem(it, block.id, swaps[it.id], adjust, adjustable, opts.lookup));
      if (items.length === 0) continue;
      const rounds = block.type === "superset" ? Math.max(...items.map((i) => i.sets)) : (block.rounds ?? Math.max(...items.map((i) => i.sets)));
      steps.push({
        ...common,
        id: block.id,
        kind: block.type === "interval" ? "interval" : block.type,
        items,
        rounds,
        ...(block.workSec !== undefined ? { workSec: block.workSec } : {}),
        restSec: block.restSec ?? Math.max(...items.map((i) => i.restSec)),
        ...(block.restBetweenRoundsSec !== undefined ? { restBetweenRoundsSec: block.restBetweenRoundsSec } : {}),
        ...(block.restBetweenRoundsRangeSec ? { restBetweenRoundsRangeSec: block.restBetweenRoundsRangeSec } : {}),
        recordTotalTime: block.recordTotalTime === true,
      });
      continue;
    }
    for (const it of block.items) {
      const item = planItem(it, block.id, swaps[it.id], adjust, block.type === "straight", opts.lookup);
      steps.push({ ...common, id: item.id, kind: "straight", items: [item], rounds: item.sets, restSec: item.restSec || block.restSec || 0, recordTotalTime: false });
    }
  }
  return steps;
}

export function stepItems(steps: readonly PlanStep[]): PlanItem[] {
  return steps.flatMap((s) => s.items);
}

/** عدد المجموعات/الجولات المطلوبة من بند داخل خطوته. */
export function requiredSets(step: PlanStep, item: PlanItem): number {
  return step.kind === "straight" ? item.sets : step.kind === "superset" ? item.sets : step.rounds;
}

export interface MinimalSet {
  itemId: string | null;
  blockId: string | null;
  exerciseId: string;
  kind: "warmup" | "work";
  deletedAt: string | null;
}

/** مجموعات العمل الحية المسجلة لبند. */
export function doneCount(sets: readonly MinimalSet[], itemId: string): number {
  return sets.filter((s) => s.itemId === itemId && s.kind === "work" && s.deletedAt === null).length;
}

/** معرّف التمرين الوهمي الذي يُسجَّل عليه زمن الدائرة الكامل لكل جولة. */
export function circuitExerciseId(blockId: string): string {
  return `block:${blockId}`;
}
export function isBlockExerciseId(exerciseId: string): boolean {
  return exerciseId.startsWith("block:");
}

export function circuitRoundsDone(sets: readonly MinimalSet[], blockId: string): number {
  const id = circuitExerciseId(blockId);
  return sets.filter((s) => s.exerciseId === id && s.deletedAt === null).length;
}

export function stepDone(step: PlanStep, sets: readonly MinimalSet[]): number {
  if (step.kind === "circuit") return circuitRoundsDone(sets, step.blockId);
  return Math.min(...step.items.map((it) => doneCount(sets, it.id)));
}

export function stepRequired(step: PlanStep): number {
  if (step.kind === "straight") return step.items[0].sets;
  if (step.kind === "superset") return Math.max(...step.items.map((i) => i.sets));
  return step.rounds;
}

export function isStepComplete(step: PlanStep, sets: readonly MinimalSet[]): boolean {
  if (step.kind === "superset") return step.items.every((it) => doneCount(sets, it.id) >= it.sets);
  return stepDone(step, sets) >= stepRequired(step);
}

/** أول خطوة لم تكتمل (للرجوع لنفس المكان إن لم يُحفظ موضع). */
export function firstIncompleteStep(steps: readonly PlanStep[], sets: readonly MinimalSet[]): number {
  const i = steps.findIndex((s) => !isStepComplete(s, sets));
  return i === -1 ? Math.max(0, steps.length - 1) : i;
}

/** في السوبر ست: البند الذي عليه الدور (الأول ثم الثاني ثم راحة). */
export function supersetTurn(step: PlanStep, sets: readonly MinimalSet[]): number {
  const counts = step.items.map((it) => doneCount(sets, it.id));
  for (let i = 1; i < counts.length; i++) {
    if (counts[i] < counts[i - 1] && counts[i] < step.items[i].sets) return i;
  }
  const first = step.items.findIndex((it, i) => counts[i] < it.sets);
  return first === -1 ? 0 : first;
}

/** هل اكتمل زوج السوبر ست بعد هذه المجموعة (فتبدأ الراحة)؟ */
export function supersetPairComplete(step: PlanStep, sets: readonly MinimalSet[]): boolean {
  const counts = step.items.map((it, i) => Math.min(doneCount(sets, it.id), step.items[i].sets));
  const top = Math.max(...counts);
  return step.items.every((it, i) => counts[i] === Math.min(top, it.sets));
}

export interface DaySummary {
  exercises: number;
  sets: number;
  primary: MuscleId[];
  secondary: MuscleId[];
}

/** أرقام بطاقة اليوم والعضلات المضاءة (الأساسية بترتيب ظهورها، والمساعدة ما ليس أساسيًا). */
export function summarizeSteps(steps: readonly PlanStep[]): DaySummary {
  const primary: MuscleId[] = [];
  const secondary: MuscleId[] = [];
  let sets = 0;
  let exercises = 0;
  for (const step of steps) {
    for (const it of step.items) {
      exercises += 1;
      sets += requiredSets(step, it);
      for (const m of it.primaryMuscles) if (!primary.includes(m)) primary.push(m);
    }
  }
  for (const step of steps) for (const it of step.items) for (const m of it.secondaryMuscles) if (!primary.includes(m) && !secondary.includes(m)) secondary.push(m);
  return { exercises, sets, primary, secondary };
}

export type { ProgramMobilityItem };
