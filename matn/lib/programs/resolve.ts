/**
 * وصفة الأسبوع الفعلية: برنامج + يوم + رقم أسبوع ← ما يُنفَّذ فعلًا (مجموعات، جولات، أهداف، RIR).
 *
 * البرامج التي تحمل phase.rules (برنامج المالك) تُحَل هنا، لأن قواعد lib/engine/phases
 * (setsDelta / rirTarget / deload) لا تعبّر عن جولات مختلفة لكل بلوك، ولا عن RIR يتغيّر داخل المرحلة،
 * ولا عن جدول اليوم الهوائي. البرامج الأخرى (المبنية بالمحرك) تمر على resolveDay في المحرك كما هي.
 * كل الدوال صافية: لا تقرأ الساعة ولا تعدّل البرنامج.
 */
import type {
  AerobicPrescription,
  ISODate,
  PhaseRules,
  Program,
  ProgramBlock,
  ProgramDay,
  ProgramItem,
  ProgramItemKind,
  ProgramPhase,
  ProgramVariant,
  PhaseTestRule,
  Target,
} from "@/lib/domain/types";
import { addDays, diffDays } from "@/lib/engine/dates";
import { resolveDay as engineResolveDay } from "@/lib/engine/phases";
import { OWNER_RIR_KINDS } from "./owner-rules";

export interface ResolvedItem extends ProgramItem {
  /** المجموعات/الجولات كما في البرنامج قبل قواعد المرحلة. */
  baseSets: number;
  /** مدى RIR لهذا الأسبوع (rir = حده الأدنى). غير موجود إذا لم يذكر النص رقمًا. */
  rirRange?: { min: number; max: number };
  /** «بدون فشل» (أسبوع التخفيف). */
  noFailure?: boolean;
  /** آخر مجموعة قريبة من الفشل (تمارين العزل في مرحلة التصعيد). */
  lastSetNearFailure?: boolean;
  /** وصفة اليوم الهوائي لهذا الأسبوع؛ target محسوب منها. */
  aerobic?: AerobicPrescription;
  /** نسخ اختيارية متاحة هذا الأسبوع (خيار البار). فارغة قبل أسبوعها. */
  availableVariants: ProgramVariant[];
}

export interface ResolvedBlock extends ProgramBlock {
  items: ResolvedItem[];
  /** الجولات كما في البرنامج قبل قواعد المرحلة. */
  baseRounds?: number;
  /** عدد جولات بديل يسمح به نص المرحلة. */
  roundsAlternative?: number;
  effort?: { rpe?: number; light?: boolean };
  /** الهدف هذا الأسبوع تنزيل الزمن لا زيادة الجولات. */
  focusTime?: boolean;
}

export interface ResolvedDay extends Omit<ProgramDay, "blocks"> {
  blocks: ResolvedBlock[];
  week: number;
  phaseId: string | null;
  phase: ProgramPhase | null;
  isDeload: boolean;
  /** يُضرب في أوزان اليوم. 1 في برنامج المالك دائمًا («نفس الأوزان تقريبًا»). */
  loadFactor: number;
  /** بنود موجودة في اليوم لكنها لم تبدأ بعد في هذا الأسبوع. */
  inactiveItems: { itemId: string; exerciseId: string; fromWeek: number }[];
  stepsPerDay?: { min: number; max: number };
  /** اختبارات هذا الأسبوع. */
  tests: PhaseTestRule[];
}

export function clampWeek(program: Pick<Program, "weeks">, week: number): number {
  const total = Math.max(1, Math.floor(program.weeks));
  if (!Number.isFinite(week)) return 1;
  return Math.min(total, Math.max(1, Math.floor(week)));
}

/** المرحلة التي يقع فيها الأسبوع (بعد حصره بين 1 وآخر أسبوع). */
export function phaseForWeek(program: Pick<Program, "weeks" | "phases">, week: number): ProgramPhase | null {
  const w = clampWeek(program, week);
  return program.phases.find((p) => w >= p.weekFrom && w <= p.weekTo) ?? null;
}

/** نصف العدد مقرّبًا لأعلى، حد أدنى 1. */
export function halfUp(n: number): number {
  return Math.max(1, Math.ceil(n / 2));
}

/** هدف البند الهوائي من وصفته. الجري/المشي: المدة الكلية = المرات × (جري + مشي). */
export function aerobicTarget(p: AerobicPrescription): Target {
  if (p.mode === "run_walk") {
    const one = p.runSec + p.walkSec;
    const seconds = p.repeats.min * one;
    const max = p.repeats.max * one;
    return { kind: "time", seconds, ...(max > seconds ? { maxSeconds: max } : {}) };
  }
  const seconds = p.minutes.min * 60;
  const max = p.minutes.max * 60;
  return { kind: "time", seconds, ...(max > seconds ? { maxSeconds: max } : {}) };
}

const RIR_KINDS: readonly ProgramItemKind[] = OWNER_RIR_KINDS;

function resolveItemWithRules(item: ProgramItem, block: ProgramBlock, rounds: number | undefined, rules: PhaseRules, week: number): ResolvedItem {
  const out: ResolvedItem = {
    ...item,
    baseSets: item.sets,
    availableVariants: (item.variants ?? []).filter((v) => week >= v.fromWeek),
  };
  delete out.rir;

  if ((block.type === "circuit" || block.type === "interval") && rounds !== undefined) out.sets = rounds;
  else if (rules.halveSets && (item.setUnit ?? "sets") === "sets") out.sets = halfUp(item.sets);

  const lifts = item.kind !== undefined && RIR_KINDS.includes(item.kind) && item.target.kind === "reps";
  if (lifts) {
    const r = rules.rir?.find((x) => week >= x.weekFrom && week <= x.weekTo);
    if (r) {
      out.rir = r.min;
      out.rirRange = { min: r.min, max: r.max };
    }
    if (rules.noFailure) out.noFailure = true;
    if (rules.lastIsolationSetNearFailure && item.kind === "isolation") out.lastSetNearFailure = true;
  }

  const aero = rules.aerobic?.find((x) => x.itemId === item.id && week >= x.weekFrom && week <= x.weekTo);
  if (aero) {
    out.aerobic = aero.prescription;
    out.target = aerobicTarget(aero.prescription);
  }
  return out;
}

function resolveWithRules(program: Program, day: ProgramDay, phase: ProgramPhase, rules: PhaseRules, week: number): ResolvedDay {
  const inactiveItems: ResolvedDay["inactiveItems"] = [];
  const blocks: ResolvedBlock[] = [];
  for (const block of day.blocks) {
    const active = block.items.filter((it) => {
      if (it.fromWeek !== undefined && week < it.fromWeek) {
        inactiveItems.push({ itemId: it.id, exerciseId: it.exerciseId, fromWeek: it.fromWeek });
        return false;
      }
      return true;
    });
    if (active.length === 0) continue;

    let rounds = block.rounds;
    if (block.type === "circuit" || block.type === "interval") rounds = rules.rounds?.[block.id] ?? block.rounds;
    const items = active.map((it) => resolveItemWithRules(it, block, rounds, rules, week));
    if (block.type === "superset") rounds = Math.max(...items.map((i) => i.sets));

    const out: ResolvedBlock = { ...block, items };
    if (rounds !== undefined) out.rounds = rounds;
    if (block.rounds !== undefined) out.baseRounds = block.rounds;
    const alt = rules.roundsAlternative?.[block.id];
    if (alt !== undefined) out.roundsAlternative = alt;
    const effort = rules.effort?.[block.id];
    if (effort) out.effort = effort;
    if (rules.focusTimeBlockIds?.includes(block.id)) out.focusTime = true;
    blocks.push(out);
  }

  const blockIds = new Set(blocks.map((b) => b.id));
  const resolved: ResolvedDay = {
    ...day,
    blocks,
    week,
    phaseId: phase.id,
    phase,
    isDeload: phase.deload === true,
    loadFactor: 1,
    inactiveItems,
    tests: (rules.tests ?? []).filter((t) => t.week === week),
  };
  if (day.sections) {
    resolved.sections = day.sections
      .map((s) => ({ ...s, blockIds: s.blockIds.filter((id) => blockIds.has(id)) }))
      .filter((s) => s.blockIds.length > 0);
  }
  if (rules.stepsPerDay) resolved.stepsPerDay = rules.stepsPerDay;
  return resolved;
}

/**
 * الوصفة الفعلية ليوم في أسبوع معيّن. الأسبوع يُحصر بين 1 وآخر أسبوع في البرنامج.
 * يرجع null إذا لم يوجد اليوم. الأصل لا يتغير.
 */
export function resolveDay(program: Program, dayId: string, weekNumber: number): ResolvedDay | null {
  const day = program.days.find((d) => d.id === dayId);
  if (!day) return null;
  const week = clampWeek(program, weekNumber);
  const phase = phaseForWeek(program, week);
  if (phase?.rules) return resolveWithRules(program, day, phase, phase.rules, week);

  const eff = engineResolveDay(program, dayId, week);
  if (!eff) return null;
  return {
    ...eff,
    blocks: eff.blocks.map((b, bi) => ({
      ...b,
      ...(day.blocks[bi].rounds !== undefined ? { baseRounds: day.blocks[bi].rounds } : {}),
      items: b.items.map((it, ii) => ({
        ...it,
        baseSets: day.blocks[bi].items[ii].sets,
        availableVariants: (it.variants ?? []).filter((v) => week >= v.fromWeek),
      })),
    })),
    phase,
    inactiveItems: [],
    tests: [],
  };
}

/* ---------- الأسبوع والتقويم ---------- */

export interface CurrentWeek {
  /** not_started = اليوم قبل تاريخ البداية؛ finished = انتهت كل أسابيع البرنامج. */
  status: "not_started" | "active" | "finished";
  /** 1..عدد الأسابيع دائمًا (محصور). */
  week: number;
  /** ترتيب اليوم داخل أسبوعه 0..6 (0 = نفس يوم البداية من الأسبوع). */
  dayIndex: number;
  daysSinceStart: number;
  totalWeeks: number;
}

/**
 * الأسبوع الحالي من تاريخ البداية. الأسبوع 1 يبدأ يوم startDate ويمتد 7 أيام.
 * التاريخان محليان (YYYY-MM-DD). بعد آخر أسبوع: status = finished والأسبوع يبقى الأخير.
 */
export function currentWeek(startDate: ISODate, today: ISODate, totalWeeks = 16): CurrentWeek {
  const total = Math.max(1, Math.floor(totalWeeks));
  const days = diffDays(startDate, today);
  if (days < 0) return { status: "not_started", week: 1, dayIndex: 0, daysSinceStart: days, totalWeeks: total };
  const rawWeek = Math.floor(days / 7) + 1;
  if (rawWeek > total) return { status: "finished", week: total, dayIndex: 6, daysSinceStart: days, totalWeeks: total };
  return { status: "active", week: rawWeek, dayIndex: days % 7, daysSinceStart: days, totalWeeks: total };
}

/** 0 = الأحد .. 6 = السبت. */
export function weekdayOf(date: ISODate): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** يحوّل ترتيبًا يبدأ من السبت إلى ترتيب يبدأ من يوم startDate. */
export function saturdayOrderToStart(order: readonly (string | null)[], startDate: ISODate): (string | null)[] {
  const first = (weekdayOf(startDate) + 1) % 7; // موضع يوم البداية في ترتيب السبت
  return Array.from({ length: 7 }, (_, k) => order[(first + k) % 7] ?? null);
}

/**
 * الترتيب الافتراضي للأسبوع بدءًا من يوم البداية.
 * برنامج المالك (defaultWeekBase = start): أيامه الستة بترتيب الملف ثم يوم راحة، أيًّا كان يوم البداية.
 * البرامج الأخرى: defaultWeek يبدأ من السبت فيُدار ليبدأ من يوم البداية.
 */
export function defaultOrder(program: Pick<Program, "defaultWeek" | "defaultWeekBase">, startDate: ISODate): (string | null)[] {
  if (program.defaultWeekBase === "start") return Array.from({ length: 7 }, (_, k) => program.defaultWeek[k] ?? null);
  return saturdayOrderToStart(program.defaultWeek, startDate);
}

export interface WeekPlanDay {
  date: ISODate;
  /** 0 = الأحد .. 6 = السبت. */
  weekday: number;
  /** 0..6 من أول يوم في أسبوع البرنامج. */
  index: number;
  dayId: string | null;
  /** null = راحة. */
  day: ResolvedDay | null;
}

export interface WeekPlan {
  week: number;
  /** الأسبوع المطلوب تجاوز آخر أسبوع في البرنامج (المعروض هو الأخير). */
  finished: boolean;
  startDate: ISODate;
  endDate: ISODate;
  phase: ProgramPhase | null;
  isDeload: boolean;
  order: (string | null)[];
  days: WeekPlanDay[];
  stepsPerDay?: { min: number; max: number };
  tests: PhaseTestRule[];
}

/**
 * خطة أسبوع: 7 خانات بتواريخها. أسبوع البرنامج يبدأ يوم startDate (لا يوم ثابت من الأسبوع).
 * customOrder: 7 خانات (معرّف يوم أو null للراحة) **بدءًا من يوم البداية**؛ بدونه يُستخدم defaultOrder.
 * خانة بمعرّف يوم غير موجود تُعامل راحة.
 */
export function weekPlan(
  program: Program,
  weekNumber: number,
  startDate: ISODate,
  customOrder?: readonly (string | null)[] | null,
): WeekPlan {
  const week = clampWeek(program, weekNumber);
  const order = customOrder ? Array.from({ length: 7 }, (_, k) => customOrder[k] ?? null) : defaultOrder(program, startDate);
  const weekStart = addDays(startDate, (week - 1) * 7);
  const phase = phaseForWeek(program, week);
  const days: WeekPlanDay[] = order.map((dayId, index) => {
    const date = addDays(weekStart, index);
    const day = dayId ? resolveDay(program, dayId, week) : null;
    return { date, weekday: weekdayOf(date), index, dayId: day ? dayId : null, day };
  });
  const plan: WeekPlan = {
    week,
    finished: Number.isFinite(weekNumber) && Math.floor(weekNumber) > program.weeks,
    startDate: weekStart,
    endDate: addDays(weekStart, 6),
    phase,
    isDeload: phase?.deload === true,
    order: days.map((d) => d.dayId),
    days,
    tests: (phase?.rules?.tests ?? []).filter((t) => t.week === week),
  };
  if (phase?.rules?.stepsPerDay) plan.stepsPerDay = phase.rules.stepsPerDay;
  return plan;
}
